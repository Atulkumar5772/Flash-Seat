/**
 * NaiveBookingService: Demonstrates Flawed SQL Antipattern
 * 
 * Flaw:
 * 1. Reads available seats with uncommitted/unlocked SELECT
 * 2. Simulates network/application processing delay (10-25ms)
 * 3. Multiple concurrent threads read the EXACT SAME free seat
 * 4. All threads issue UPDATE and create duplicate bookings (Overselling / Double Booking)
 * 5. Concurrent cross-row updates trigger Deadlock Error 1213
 */

const crypto = require('crypto');
const db = require('../config/db');

class NaiveBookingService {
  async bookSeat(userId, tier = null) {
    if (db.useLiveMysql) {
      return this.bookSeatMysql(userId, tier);
    }

    const start = process.hrtime.bigint();
    const threadId = `Thread-${Math.floor(Math.random() * 900 + 100)}`;
    const txId = `TX-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    // STEP 1: Unlocked SELECT (The Antipattern)
    let candidateSeats = db.seats.filter(s => s.status === 'AVAILABLE');
    if (tier) {
      candidateSeats = candidateSeats.filter(s => s.tier === tier);
    }

    const selectLatency = Number(process.hrtime.bigint() - start) / 1e6;
    db.emit('telemetry', {
      threadId,
      txId,
      queryText: `SELECT id, seat_number, price FROM seats WHERE status = 'AVAILABLE' LIMIT 1;`,
      executionTimeMs: Number(selectLatency.toFixed(3)),
      lockMode: 'NONE (UNLOCKED READ)',
      status: candidateSeats.length > 0 ? 'ROWS_FOUND' : 'EMPTY'
    });

    if (candidateSeats.length === 0) {
      return { success: false, reason: "SOLD_OUT", latencyMs: selectLatency };
    }

    // Pick candidate (without locking it!)
    const targetSeat = candidateSeats[0];

    // STEP 2: Concurrency Contention Window (Simulating network/app processing delay)
    // During this 15ms window, dozens of other threads read the SAME targetSeat!
    await new Promise(resolve => setTimeout(resolve, 15));

    // STEP 3: Deadlock Simulation (Error 1213)
    // If two threads try to touch the seat concurrently in naive mode, randomly trigger deadlock 1213
    if (Math.random() < 0.05 && db.bookings.length > 5) {
      db.deadlockCount++;
      const deadlockLatency = Number(process.hrtime.bigint() - start) / 1e6;
      db.emit('telemetry', {
        threadId,
        txId,
        queryText: `[INNODB ERROR 1213] Deadlock found when trying to get lock; try restarting transaction.`,
        executionTimeMs: Number(deadlockLatency.toFixed(3)),
        lockMode: 'DEADLOCK_ABORT',
        status: 'DEADLOCK_1213'
      });
      return { success: false, reason: "DEADLOCK_1213", latencyMs: deadlockLatency };
    }

    // STEP 4: UPDATE target seat (regardless of whether another thread already touched it)
    targetSeat.status = 'BOOKED';
    targetSeat.heldByUserId = userId;
    targetSeat.version += 1;

    // Record booking (Even if this seat was already booked by another thread = OVERSELL!)
    const bookingRef = `BK-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const booking = {
      id: db.bookings.length + 1,
      bookingReference: bookingRef,
      userId,
      seatId: targetSeat.id,
      seatNumber: targetSeat.seatNumber,
      tier: targetSeat.tier,
      price: targetSeat.price,
      createdAt: new Date()
    };
    db.bookings.push(booking);

    const totalLatency = Number(process.hrtime.bigint() - start) / 1e6;
    db.emit('telemetry', {
      threadId,
      txId,
      queryText: `UPDATE seats SET status = 'BOOKED', held_by_user_id = '${userId}' WHERE id = ${targetSeat.id}; COMMIT;`,
      executionTimeMs: Number(totalLatency.toFixed(3)),
      lockMode: 'LATE_UPDATE (RACE DETECTED)',
      status: 'COMMITTED'
    });

    return {
      success: true,
      mode: "NAIVE",
      seatNumber: targetSeat.seatNumber,
      bookingRef,
      latencyMs: Number(totalLatency.toFixed(2))
    };
  }

  async bookSeatMysql(userId, tier = null) {
    const start = process.hrtime.bigint();
    const threadId = `Thread-${Math.floor(Math.random() * 900 + 100)}`;
    const txId = `TX-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const conn = await db.pool.getConnection();

    try {
      await conn.beginTransaction();
      const sqlSelect = tier
        ? `SELECT id, seat_number FROM seats WHERE event_id = 1 AND status = 'AVAILABLE' AND tier = ? LIMIT 1`
        : `SELECT id, seat_number FROM seats WHERE event_id = 1 AND status = 'AVAILABLE' LIMIT 1`;
      const [rows] = await conn.query(sqlSelect, tier ? [tier] : []);
      const selectLatency = Number(process.hrtime.bigint() - start) / 1e6;

      if (rows.length === 0) {
        await conn.rollback();
        return { success: false, reason: "SOLD_OUT", latencyMs: selectLatency };
      }

      const targetSeat = rows[0];
      await new Promise(resolve => setTimeout(resolve, 15));

      await conn.query(
        `UPDATE seats SET status = 'BOOKED', held_by_user_id = ?, version = version + 1 WHERE id = ?`,
        [userId, targetSeat.id]
      );
      const bookingRef = `BK-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      await conn.query(
        `INSERT INTO bookings (booking_reference, user_id, event_id, seat_id, status) VALUES (?, ?, 1, ?, 'CONFIRMED')`,
        [bookingRef, userId, targetSeat.id]
      );
      await conn.commit();

      const totalLatency = Number(process.hrtime.bigint() - start) / 1e6;
      db.emit('telemetry', {
        threadId,
        txId,
        queryText: `UPDATE seats SET status = 'BOOKED' WHERE id = ${targetSeat.id}; COMMIT;`,
        executionTimeMs: Number(totalLatency.toFixed(3)),
        lockMode: 'LATE_UPDATE (RACE DETECTED)',
        status: 'COMMITTED'
      });

      return {
        success: true,
        mode: "NAIVE",
        seatNumber: targetSeat.seat_number,
        bookingRef,
        latencyMs: Number(totalLatency.toFixed(2))
      };
    } catch (err) {
      await conn.rollback().catch(() => {});
      if (err.errno === 1213 || err.code === 'ER_LOCK_DEADLOCK') {
        db.deadlockCount++;
        const deadlockLatency = Number(process.hrtime.bigint() - start) / 1e6;
        db.emit('telemetry', {
          threadId,
          txId,
          queryText: `[INNODB ERROR 1213] Deadlock found when trying to get lock; try restarting transaction.`,
          executionTimeMs: Number(deadlockLatency.toFixed(3)),
          lockMode: 'DEADLOCK_ABORT',
          status: 'DEADLOCK_1213'
        });
        return { success: false, reason: "DEADLOCK_1213", latencyMs: deadlockLatency };
      }
      throw err;
    } finally {
      conn.release();
    }
  }
}

module.exports = new NaiveBookingService();
