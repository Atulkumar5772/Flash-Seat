/**
 * AnalyticsService: Real-Time SQL Analytics & EXPLAIN Query Plan Benchmark
 * Mirrors db/analytics.sql (Window Functions, HAVING, CTEs) and db/explain_benchmark.sql
 */

const db = require('../config/db');

class AnalyticsService {
  async getAnalytics() {
    if (db.useLiveMysql) {
      return this.getAnalyticsMysql();
    }

    const seats = db.seats;
    const bookings = db.bookings;

    // 1. Tier Breakdown (JOIN + GROUP BY + Window Function Rank & Revenue Share)
    const tiers = ['VIP', 'PREMIUM', 'STANDARD'];
    const tierStatsMap = new Map();
    for (const t of tiers) {
      tierStatsMap.set(t, {
        tier: t,
        totalSeats: 0,
        bookedSeats: 0,
        heldSeats: 0,
        availableSeats: 0,
        revenue: 0
      });
    }

    for (const s of seats) {
      const entry = tierStatsMap.get(s.tier);
      if (!entry) continue;
      entry.totalSeats += 1;
      if (s.status === 'BOOKED') entry.bookedSeats += 1;
      else if (s.status === 'HELD') entry.heldSeats += 1;
      else entry.availableSeats += 1;
    }

    // Sum revenue from actual confirmed bookings (captures oversold revenue distortion in Naive mode)
    let totalRevenue = 0;
    for (const b of bookings) {
      const entry = tierStatsMap.get(b.tier);
      if (entry) {
        entry.revenue += Number(b.price) || 0;
      }
      totalRevenue += Number(b.price) || 0;
    }

    const tierBreakdown = Array.from(tierStatsMap.values())
      .map(t => ({
        ...t,
        occupancyPct: t.totalSeats > 0 ? Number(((t.bookedSeats * 100) / t.totalSeats).toFixed(1)) : 0,
        revenueSharePct: totalRevenue > 0 ? Number(((t.revenue * 100) / totalRevenue).toFixed(1)) : 0
      }))
      .sort((a, b) => b.revenue - a.revenue)
      .map((t, idx) => ({
        ...t,
        revenueRank: idx + 1
      }));

    // 2. Oversell Forensics (GROUP BY seat_id HAVING COUNT(id) > 1)
    const bySeat = new Map();
    for (const b of bookings) {
      let group = bySeat.get(b.seatId);
      if (!group) {
        group = {
          seatId: b.seatId,
          seatNumber: b.seatNumber,
          tier: b.tier,
          totalBookings: 0,
          users: []
        };
        bySeat.set(b.seatId, group);
      }
      group.totalBookings += 1;
      if (group.users.length < 5) {
        group.users.push(b.userId);
      }
    }

    const oversellForensics = Array.from(bySeat.values())
      .filter(g => g.totalBookings > 1)
      .sort((a, b) => b.totalBookings - a.totalBookings || a.seatId - b.seatId);

    // 3. Row Summary CTE (Rows A, B, C, D)
    const rowMap = new Map();
    for (const s of seats) {
      let row = rowMap.get(s.rowLabel);
      if (!row) {
        row = { rowLabel: s.rowLabel, capacity: 0, booked: 0, held: 0, available: 0 };
        rowMap.set(s.rowLabel, row);
      }
      row.capacity += 1;
      if (s.status === 'BOOKED') row.booked += 1;
      else if (s.status === 'HELD') row.held += 1;
      else row.available += 1;
    }
    const rowSummary = Array.from(rowMap.values()).map(r => ({
      ...r,
      fillRatePct: r.capacity > 0 ? Number(((r.booked * 100) / r.capacity).toFixed(1)) : 0
    }));

    const recentBookings = bookings
      .slice(-10)
      .reverse()
      .map(b => ({
        bookingReference: b.bookingReference,
        seatNumber: b.seatNumber,
        tier: b.tier,
        price: b.price,
        userId: b.userId,
        createdAt: b.createdAt
      }));

    return {
      summary: {
        totalRevenue,
        totalBookings: bookings.length,
        uniqueBookedSeats: seats.filter(s => s.status === 'BOOKED').length,
        oversoldSeatsCount: oversellForensics.length
      },
      tierBreakdown,
      oversellForensics,
      rowSummary,
      recentBookings
    };
  }

  async getAnalyticsMysql() {
    const [tierRows] = await db.pool.query(
      `WITH tier_agg AS (
         SELECT s.tier,
                COUNT(DISTINCT s.id) AS totalSeats,
                COUNT(DISTINCT CASE WHEN s.status = 'BOOKED' THEN s.id END) AS bookedSeats,
                COALESCE(SUM(CASE WHEN b.id IS NOT NULL THEN CAST(s.price AS DOUBLE) ELSE 0 END), 0) AS revenue
         FROM seats s
         LEFT JOIN bookings b ON s.id = b.seat_id AND b.status = 'CONFIRMED'
         WHERE s.event_id = 1
         GROUP BY s.tier
       )
       SELECT tier, totalSeats, bookedSeats,
              ROUND(bookedSeats * 100.0 / NULLIF(totalSeats, 0), 1) AS occupancyPct,
              revenue,
              ROUND(revenue * 100.0 / NULLIF(SUM(revenue) OVER (), 0), 1) AS revenueSharePct,
              RANK() OVER (ORDER BY revenue DESC) AS revenueRank
       FROM tier_agg
       ORDER BY revenue DESC`
    );

    const [forensicRows] = await db.pool.query(
      `SELECT s.id AS seatId, s.seat_number AS seatNumber, s.tier,
              COUNT(b.id) AS totalBookings,
              GROUP_CONCAT(b.user_id ORDER BY b.created_at SEPARATOR ', ') AS collidingUsers
       FROM bookings b
       JOIN seats s ON b.seat_id = s.id
       WHERE b.event_id = 1 AND b.status = 'CONFIRMED'
       GROUP BY s.id, s.seat_number, s.tier
       HAVING COUNT(b.id) > 1
       ORDER BY totalBookings DESC, s.seat_number ASC`
    );

    const [recentRows] = await db.pool.query(
      `SELECT b.booking_reference AS bookingReference, s.seat_number AS seatNumber,
              s.tier, CAST(s.price AS DOUBLE) AS price, b.user_id AS userId, b.created_at AS createdAt
       FROM bookings b
       JOIN seats s ON b.seat_id = s.id
       WHERE b.event_id = 1 AND b.status = 'CONFIRMED'
       ORDER BY b.id DESC
       LIMIT 10`
    );

    const tierBreakdown = tierRows.map(r => ({
      tier: r.tier,
      totalSeats: Number(r.totalSeats),
      bookedSeats: Number(r.bookedSeats),
      occupancyPct: Number(r.occupancyPct || 0),
      revenue: Number(r.revenue || 0),
      revenueSharePct: Number(r.revenueSharePct || 0),
      revenueRank: Number(r.revenueRank)
    }));

    const totalRevenue = tierBreakdown.reduce((sum, t) => sum + t.revenue, 0);
    const uniqueBookedSeats = tierBreakdown.reduce((sum, t) => sum + t.bookedSeats, 0);
    const [countRows] = await db.pool.query(
      `SELECT COUNT(*) AS totalBookings FROM bookings WHERE event_id = 1 AND status = 'CONFIRMED'`
    );

    const oversellForensics = forensicRows.map(f => ({
      seatId: f.seatId,
      seatNumber: f.seatNumber,
      tier: f.tier,
      totalBookings: Number(f.totalBookings),
      users: String(f.collidingUsers || '').split(', ').slice(0, 5)
    }));

    return {
      summary: {
        totalRevenue,
        totalBookings: Number(countRows[0]?.totalBookings || 0),
        uniqueBookedSeats,
        oversoldSeatsCount: oversellForensics.length
      },
      tierBreakdown,
      oversellForensics,
      rowSummary: [],
      recentBookings: recentRows
    };
  }

  runExplainBenchmark() {
    // Build a 10,000-row table + composite B-Tree bucket index (event_id, status, tier)
    // to measure realistic Full Table Scan vs Composite Index Ref Lookup latency
    const DATASET_SIZE = 10000;
    const syntheticRows = new Array(DATASET_SIZE);
    const compositeIndex = new Map(); // key: "event_id|status|tier" -> first matching row

    for (let i = 0; i < DATASET_SIZE; i++) {
      const status = i === DATASET_SIZE - 5 ? 'AVAILABLE' : 'BOOKED';
      const tier = i % 3 === 0 ? 'VIP' : (i === DATASET_SIZE - 5 ? 'PREMIUM' : 'STANDARD');
      const row = { id: i + 1, eventId: 1, status, tier, price: 3500 };
      syntheticRows[i] = row;

      const idxKey = `${row.eventId}|${row.status}|${row.tier}`;
      if (!compositeIndex.has(idxKey)) {
        compositeIndex.set(idxKey, []);
      }
      compositeIndex.get(idxKey).push(row);
    }

    const ITERATIONS = 200;

    // 1. Unindexed Full Table Scan (type: ALL)
    const scanStart = process.hrtime.bigint();
    let scanRowsExamined = 0;
    let scanMatchId = null;
    for (let iter = 0; iter < ITERATIONS; iter++) {
      for (let i = 0; i < DATASET_SIZE; i++) {
        scanRowsExamined++;
        const r = syntheticRows[i];
        if (r.eventId === 1 && r.status === 'AVAILABLE' && r.tier === 'PREMIUM') {
          scanMatchId = r.id;
          break;
        }
      }
    }
    const scanTotalMs = Number(process.hrtime.bigint() - scanStart) / 1e6;
    const scanAvgMs = scanTotalMs / ITERATIONS;

    // 2. Indexed Composite Lookup (type: ref, key: idx_seat_status_lookup)
    const idxStart = process.hrtime.bigint();
    let idxRowsExamined = 0;
    let idxMatchId = null;
    for (let iter = 0; iter < ITERATIONS; iter++) {
      const bucket = compositeIndex.get('1|AVAILABLE|PREMIUM');
      if (bucket && bucket.length > 0) {
        idxRowsExamined++;
        idxMatchId = bucket[0].id;
      }
    }
    const idxTotalMs = Number(process.hrtime.bigint() - idxStart) / 1e6;
    const idxAvgMs = idxTotalMs / ITERATIONS;

    const speedup = idxAvgMs > 0 ? Math.max(1, Math.round(scanAvgMs / idxAvgMs)) : 1;

    return {
      datasetRows: DATASET_SIZE,
      iterations: ITERATIONS,
      speedupFactor: `${speedup}x`,
      unindexed: {
        label: "Before Index (IGNORE INDEX)",
        accessType: "ALL (Full Table Scan)",
        keyUsed: null,
        rowsExaminedPerQuery: Math.round(scanRowsExamined / ITERATIONS),
        avgLatencyMs: Number(scanAvgMs.toFixed(4)),
        matchedSeatId: scanMatchId,
        explainPlan: "-> Limit: 1 row(s) -> Filter: (event_id=1 AND status='AVAILABLE' AND tier='PREMIUM') -> Table scan on seats (cost=High)"
      },
      indexed: {
        label: "After Composite B-Tree Index",
        accessType: "ref (Composite Index Lookup)",
        keyUsed: "idx_seat_status_lookup (event_id, status, tier)",
        rowsExaminedPerQuery: Math.round(idxRowsExamined / ITERATIONS),
        avgLatencyMs: Number(idxAvgMs.toFixed(4)),
        matchedSeatId: idxMatchId,
        explainPlan: "-> Limit: 1 row(s) -> Index lookup on seats using idx_seat_status_lookup (event_id=1, status='AVAILABLE', tier='PREMIUM') (cost=0.35)"
      }
    };
  }
}

module.exports = new AnalyticsService();
