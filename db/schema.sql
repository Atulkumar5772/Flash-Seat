-- Flash-Seat: Database Schema (MySQL 8.0 / InnoDB)
CREATE DATABASE IF NOT EXISTS flash_seat_db;
USE flash_seat_db;

-- 1. Events Table
CREATE TABLE IF NOT EXISTS events (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    venue VARCHAR(255) NOT NULL,
    total_seats INT NOT NULL DEFAULT 48,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Seats Table (The High-Concurrency Engine Core)
CREATE TABLE IF NOT EXISTS seats (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    event_id BIGINT NOT NULL,
    seat_number VARCHAR(10) NOT NULL,
    row_label VARCHAR(5) NOT NULL,
    col_number INT NOT NULL,
    tier ENUM('VIP', 'PREMIUM', 'STANDARD') NOT NULL DEFAULT 'STANDARD',
    price DECIMAL(10, 2) NOT NULL DEFAULT 1500.00,
    status ENUM('AVAILABLE', 'HELD', 'BOOKED') NOT NULL DEFAULT 'AVAILABLE',
    held_by_user_id VARCHAR(100) NULL,
    held_at TIMESTAMP NULL,
    held_expires_at TIMESTAMP NULL,
    version INT NOT NULL DEFAULT 0,
    
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    CONSTRAINT uq_event_seat UNIQUE (event_id, seat_number)
) ENGINE=InnoDB;

-- Composite Performance Indexes for Sub-millisecond Execution
CREATE INDEX idx_seat_status_lookup ON seats (event_id, status, tier);
CREATE INDEX idx_held_expiry ON seats (status, held_expires_at);

-- 3. Bookings Audit Table (Detects Oversell Duplicates)
CREATE TABLE IF NOT EXISTS bookings (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    booking_reference VARCHAR(64) UNIQUE NOT NULL,
    user_id VARCHAR(100) NOT NULL,
    event_id BIGINT NOT NULL,
    seat_id BIGINT NOT NULL,
    status ENUM('CONFIRMED', 'CANCELLED') DEFAULT 'CONFIRMED',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (event_id) REFERENCES events(id),
    FOREIGN KEY (seat_id) REFERENCES seats(id)
) ENGINE=InnoDB;

-- 4. SQL Query Audit & Execution Telemetry Log
CREATE TABLE IF NOT EXISTS query_telemetry_logs (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    thread_id VARCHAR(64) NOT NULL,
    transaction_id VARCHAR(64) NOT NULL,
    query_text TEXT NOT NULL,
    execution_time_ms DECIMAL(8, 3) NOT NULL,
    rows_affected INT NOT NULL,
    lock_mode VARCHAR(50) NOT NULL,
    status VARCHAR(50) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
