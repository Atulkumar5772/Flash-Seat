-- Flash-Seat: Query Execution Plan & Composite Index Benchmark (MySQL 8.0)
USE flash_seat_db;

-- ============================================================================
-- 1. BEFORE INDEX (Full Table Scan - O(N))
--    Without idx_seat_status_lookup, InnoDB scans every row in `seats`
-- ============================================================================
EXPLAIN ANALYZE
SELECT id, seat_number, price
FROM seats IGNORE INDEX (idx_seat_status_lookup)
WHERE event_id = 1
  AND status = 'AVAILABLE'
  AND tier = 'PREMIUM'
LIMIT 1;

-- Expected Plan (Unindexed):
-- -> Limit: 1 row(s)
--   -> Filter: ((seats.tier = 'PREMIUM') and (seats.status = 'AVAILABLE') and (seats.event_id = 1))
--     -> Table scan on seats (type: ALL, rows_examined: 48..N, cost: High)

-- ============================================================================
-- 2. AFTER COMPOSITE B-TREE INDEX (idx_seat_status_lookup)
--    Composite index on (event_id, status, tier) jumps directly to matching leaf nodes
-- ============================================================================
EXPLAIN ANALYZE
SELECT id, seat_number, price
FROM seats
WHERE event_id = 1
  AND status = 'AVAILABLE'
  AND tier = 'PREMIUM'
LIMIT 1
FOR UPDATE SKIP LOCKED;

-- Expected Plan (Indexed):
-- -> Limit: 1 row(s)
--   -> Index lookup on seats using idx_seat_status_lookup (event_id=1, status='AVAILABLE', tier='PREMIUM')
--      (type: ref, key: idx_seat_status_lookup, rows_examined: 1, cost: Sub-millisecond)
