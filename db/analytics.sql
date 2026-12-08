-- Flash-Seat: Advanced SQL Analytics & Forensic Queries (MySQL 8.0)
USE flash_seat_db;

-- ============================================================================
-- 1. Tier Revenue, Occupancy & Share % (JOIN + GROUP BY + Window Functions)
-- ============================================================================
SELECT
    s.tier,
    COUNT(DISTINCT s.id) AS total_seats,
    COUNT(DISTINCT CASE WHEN s.status = 'BOOKED' THEN s.id END) AS booked_seats,
    ROUND(
        COUNT(DISTINCT CASE WHEN s.status = 'BOOKED' THEN s.id END) * 100.0 / COUNT(DISTINCT s.id),
        2
    ) AS occupancy_pct,
    COALESCE(SUM(CASE WHEN b.id IS NOT NULL THEN s.price ELSE 0 END), 0) AS tier_revenue,
    ROUND(
        COALESCE(SUM(CASE WHEN b.id IS NOT NULL THEN s.price ELSE 0 END), 0) * 100.0
        / NULLIF(SUM(COALESCE(SUM(CASE WHEN b.id IS NOT NULL THEN s.price ELSE 0 END), 0)) OVER (), 0),
        2
    ) AS revenue_share_pct,
    RANK() OVER (ORDER BY COALESCE(SUM(CASE WHEN b.id IS NOT NULL THEN s.price ELSE 0 END), 0) DESC) AS revenue_rank
FROM seats s
LEFT JOIN bookings b ON s.id = b.seat_id AND b.status = 'CONFIRMED'
WHERE s.event_id = 1
GROUP BY s.tier
ORDER BY tier_revenue DESC;

-- ============================================================================
-- 2. Oversell / Double-Booking Forensic Audit (GROUP BY + HAVING COUNT > 1)
--    Detects seats illegally sold to multiple users under Naive SQL mode
-- ============================================================================
SELECT
    s.seat_number,
    s.tier,
    COUNT(b.id) AS total_bookings,
    GROUP_CONCAT(b.user_id ORDER BY b.created_at SEPARATOR ', ') AS colliding_users
FROM bookings b
JOIN seats s ON b.seat_id = s.id
WHERE b.status = 'CONFIRMED'
GROUP BY b.seat_id, s.seat_number, s.tier
HAVING COUNT(b.id) > 1
ORDER BY total_bookings DESC, s.seat_number ASC;

-- ============================================================================
-- 3. CTE: Seat Allocation Velocity & Peak Contention Summary
-- ============================================================================
WITH seat_summary AS (
    SELECT
        s.row_label,
        COUNT(*) AS row_capacity,
        SUM(CASE WHEN s.status = 'BOOKED' THEN 1 ELSE 0 END) AS booked_count,
        SUM(CASE WHEN s.status = 'HELD' THEN 1 ELSE 0 END) AS held_count,
        SUM(CASE WHEN s.status = 'AVAILABLE' THEN 1 ELSE 0 END) AS available_count
    FROM seats s
    WHERE s.event_id = 1
    GROUP BY s.row_label
)
SELECT
    row_label,
    row_capacity,
    booked_count,
    held_count,
    available_count,
    ROUND(booked_count * 100.0 / row_capacity, 1) AS fill_rate_pct
FROM seat_summary
ORDER BY row_label ASC;
