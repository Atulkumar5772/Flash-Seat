-- Flash-Seat: Seed Data (MySQL Workbench 8.0 Safe-Update Compatible)
USE flash_seat_db;

SET @OLD_SAFE_UPDATES = @@SQL_SAFE_UPDATES;
SET SQL_SAFE_UPDATES = 0;

-- Insert Event
INSERT INTO events (id, name, venue, total_seats)
VALUES (1, 'Coldplay India Tour 2026', 'Narendra Modi Stadium, Ahmedabad', 48)
ON DUPLICATE KEY UPDATE name = VALUES(name), venue = VALUES(venue), total_seats = VALUES(total_seats);

-- Reset bookings & seats cleanly
DELETE FROM bookings WHERE event_id = 1;
DELETE FROM seats WHERE event_id = 1;

-- Reset AUTO_INCREMENT so seat IDs are deterministically 1..48
ALTER TABLE seats AUTO_INCREMENT = 1;

-- Row A (VIP)
INSERT INTO seats (event_id, seat_number, row_label, col_number, tier, price, status) VALUES
(1, 'A1', 'A', 1, 'VIP', 5000.00, 'AVAILABLE'),
(1, 'A2', 'A', 2, 'VIP', 5000.00, 'AVAILABLE'),
(1, 'A3', 'A', 3, 'VIP', 5000.00, 'AVAILABLE'),
(1, 'A4', 'A', 4, 'VIP', 5000.00, 'AVAILABLE'),
(1, 'A5', 'A', 5, 'VIP', 5000.00, 'AVAILABLE'),
(1, 'A6', 'A', 6, 'VIP', 5000.00, 'AVAILABLE'),
(1, 'A7', 'A', 7, 'VIP', 5000.00, 'AVAILABLE'),
(1, 'A8', 'A', 8, 'VIP', 5000.00, 'AVAILABLE'),
(1, 'A9', 'A', 9, 'VIP', 5000.00, 'AVAILABLE'),
(1, 'A10', 'A', 10, 'VIP', 5000.00, 'AVAILABLE'),
(1, 'A11', 'A', 11, 'VIP', 5000.00, 'AVAILABLE'),
(1, 'A12', 'A', 12, 'VIP', 5000.00, 'AVAILABLE'),

-- Row B (PREMIUM)
(1, 'B1', 'B', 1, 'PREMIUM', 3500.00, 'AVAILABLE'),
(1, 'B2', 'B', 2, 'PREMIUM', 3500.00, 'AVAILABLE'),
(1, 'B3', 'B', 3, 'PREMIUM', 3500.00, 'AVAILABLE'),
(1, 'B4', 'B', 4, 'PREMIUM', 3500.00, 'AVAILABLE'),
(1, 'B5', 'B', 5, 'PREMIUM', 3500.00, 'AVAILABLE'),
(1, 'B6', 'B', 6, 'PREMIUM', 3500.00, 'AVAILABLE'),
(1, 'B7', 'B', 7, 'PREMIUM', 3500.00, 'AVAILABLE'),
(1, 'B8', 'B', 8, 'PREMIUM', 3500.00, 'AVAILABLE'),
(1, 'B9', 'B', 9, 'PREMIUM', 3500.00, 'AVAILABLE'),
(1, 'B10', 'B', 10, 'PREMIUM', 3500.00, 'AVAILABLE'),
(1, 'B11', 'B', 11, 'PREMIUM', 3500.00, 'AVAILABLE'),
(1, 'B12', 'B', 12, 'PREMIUM', 3500.00, 'AVAILABLE'),

-- Row C (STANDARD)
(1, 'C1', 'C', 1, 'STANDARD', 1800.00, 'AVAILABLE'),
(1, 'C2', 'C', 2, 'STANDARD', 1800.00, 'AVAILABLE'),
(1, 'C3', 'C', 3, 'STANDARD', 1800.00, 'AVAILABLE'),
(1, 'C4', 'C', 4, 'STANDARD', 1800.00, 'AVAILABLE'),
(1, 'C5', 'C', 5, 'STANDARD', 1800.00, 'AVAILABLE'),
(1, 'C6', 'C', 6, 'STANDARD', 1800.00, 'AVAILABLE'),
(1, 'C7', 'C', 7, 'STANDARD', 1800.00, 'AVAILABLE'),
(1, 'C8', 'C', 8, 'STANDARD', 1800.00, 'AVAILABLE'),
(1, 'C9', 'C', 9, 'STANDARD', 1800.00, 'AVAILABLE'),
(1, 'C10', 'C', 10, 'STANDARD', 1800.00, 'AVAILABLE'),
(1, 'C11', 'C', 11, 'STANDARD', 1800.00, 'AVAILABLE'),
(1, 'C12', 'C', 12, 'STANDARD', 1800.00, 'AVAILABLE'),

-- Row D (STANDARD)
(1, 'D1', 'D', 1, 'STANDARD', 1500.00, 'AVAILABLE'),
(1, 'D2', 'D', 2, 'STANDARD', 1500.00, 'AVAILABLE'),
(1, 'D3', 'D', 3, 'STANDARD', 1500.00, 'AVAILABLE'),
(1, 'D4', 'D', 4, 'STANDARD', 1500.00, 'AVAILABLE'),
(1, 'D5', 'D', 5, 'STANDARD', 1500.00, 'AVAILABLE'),
(1, 'D6', 'D', 6, 'STANDARD', 1500.00, 'AVAILABLE'),
(1, 'D7', 'D', 7, 'STANDARD', 1500.00, 'AVAILABLE'),
(1, 'D8', 'D', 8, 'STANDARD', 1500.00, 'AVAILABLE'),
(1, 'D9', 'D', 9, 'STANDARD', 1500.00, 'AVAILABLE'),
(1, 'D10', 'D', 10, 'STANDARD', 1500.00, 'AVAILABLE'),
(1, 'D11', 'D', 11, 'STANDARD', 1500.00, 'AVAILABLE'),
(1, 'D12', 'D', 12, 'STANDARD', 1500.00, 'AVAILABLE');

SET SQL_SAFE_UPDATES = @OLD_SAFE_UPDATES;
