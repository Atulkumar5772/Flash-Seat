/**
 * SweeperService: Ephemeral 8-Minute TTL Hold Cleanup
 * 
 * Periodically sweeps through HELD seats and reclaims those whose
 * hold duration has passed 8 minutes, returning them to 'AVAILABLE'.
 */

const db = require('../config/db');

class SweeperService {
  constructor(intervalMs = 5000) {
    this.intervalMs = intervalMs;
    this.timer = null;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.sweep(), this.intervalMs);
    if (this.timer.unref) this.timer.unref();
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async sweep() {
    if (db.useLiveMysql) {
      try {
        const [result] = await db.pool.query(
          `UPDATE seats SET status = 'AVAILABLE', held_by_user_id = NULL, held_at = NULL, held_expires_at = NULL, version = version + 1
           WHERE event_id = 1 AND status = 'HELD' AND held_expires_at IS NOT NULL AND held_expires_at <= NOW()`
        );
        if (result.affectedRows > 0) {
          db.emit('telemetry', {
            threadId: 'BACKGROUND-SWEEPER',
            txId: 'TX-TTL-SWEEP',
            queryText: `UPDATE seats SET status = 'AVAILABLE' WHERE status = 'HELD' AND held_expires_at <= NOW(); -- Reclaimed ${result.affectedRows} seats`,
            executionTimeMs: 1.1,
            lockMode: 'BULK_AUTO_RECLAIM',
            status: `RECLAIMED_${result.affectedRows}`
          });
        }
      } catch (err) {
        console.error("MySQL sweeper error:", err.message);
      }
      return;
    }
    const now = Date.now();
    let releasedCount = 0;

    for (const seat of db.seats) {
      if (seat.status === 'HELD' && seat.heldExpiresAt) {
        if (now >= new Date(seat.heldExpiresAt).getTime()) {
          seat.status = 'AVAILABLE';
          seat.heldByUserId = null;
          seat.heldAt = null;
          seat.heldExpiresAt = null;
          seat.version += 1;
          releasedCount++;
        }
      }
    }

    if (releasedCount > 0) {
      db.emit('telemetry', {
        threadId: 'BACKGROUND-SWEEPER',
        txId: 'TX-TTL-SWEEP',
        queryText: `UPDATE seats SET status = 'AVAILABLE', held_by_user_id = NULL WHERE status = 'HELD' AND held_expires_at <= NOW(); -- Reclaimed ${releasedCount} seats`,
        executionTimeMs: 1.12,
        lockMode: 'BULK_AUTO_RECLAIM',
        status: `RECLAIMED_${releasedCount}`
      });
    }
  }
}

module.exports = new SweeperService();
