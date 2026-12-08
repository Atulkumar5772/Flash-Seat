-- Flash-Seat: Advanced SQL Analytics & Forensic Queries (MySQL 8.0)
USE flash_seat_db;

-- ============================================================================
-- 1. Tier Revenue, Occupancy & Share % (CTE + JOIN + GROUP BY + Window Functions)
-- ============================================================================
WITH tier_agg AS (
    SELECT
        s.tier,
        COUNT(DISTINCT s.id) AS total_seats,
        COUNT(DISTINCT CASE WHEN s.status = 'BOOKED' THEN s.id END) AS booked_seats,
        COALESCE(SUM(CASE WHEN b.id IS NOT NULL THEN s.price ELSE 0 END), 0) AS tier_revenue
    FROM seats s
    LEFT JOIN bookings b ON s.id = b.seat_id AND b.status = 'CONFIRMED'
    WHERE s.event_id = 1
    GROUP BY s.tier
)
SELECT
    tier,
    total_seats,
    booked_seats,
    ROUND(booked_seats * 100.0 / NULLIF(total_seats, 0), 2) AS occupancy_pct,
    tier_revenue,
    ROUND(tier_revenue * 100.0 / NULLIF(SUM(tier_revenue) OVER (), 0), 2) AS revenue_share_pct,
    RANK() OVER (ORDER BY tier_revenue DESC) AS revenue_rank
FROM tier_agg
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
-- 3. CTE: Seat Allocation Velocity & Row Fill Rate Summary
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
    ROUND(booked_count * 100.0 / NULLIF(row_capacity, 0), 1) AS fill_rate_pct
FROM seat_summary
ORDER BY row_label ASC;
