<div align="center">

# 🎟️ Flash-Seat — High-Concurrency Zero-Overselling Inventory Engine

[![MySQL 8.0 InnoDB](https://img.shields.io/badge/MySQL_8.0-InnoDB_Locking-00758F?style=for-the-badge&logo=mysql&logoColor=white)](https://dev.mysql.com/doc/refman/8.0/en/innodb-locking-reads.html)
[![SKIP LOCKED](https://img.shields.io/badge/Concurrency-SKIP_LOCKED-10b981?style=for-the-badge)](db/schema.sql)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org/)
[![SSE Telemetry](https://img.shields.io/badge/Telemetry-Live_SSE-f59e0b?style=for-the-badge)](backend/src/controllers/sseController.js)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)](LICENSE)

<br>

<img src="assets/flashseat-preview.svg" alt="Flash-Seat Stadium Matrix & SQL Concurrency Preview" width="100%"/>

<br>

*An ACID-compliant ticket reservation simulator and SQL transaction visualizer demonstrating how **MySQL 8.0 `SELECT ... FOR UPDATE SKIP LOCKED`** eliminates double-booking race conditions and **InnoDB Deadlock Error 1213** under 500 concurrent users.*

</div>

---

## 📌 Why Flash-Seat Exists

During mega-events (like **BookMyShow Coldplay / Diljit Dosanjh** or **IRCTC Tatkal**), thousands of users hit the server at the exact same millisecond for a handful of seats. Standard CRUD code breaks immediately:

```sql
-- ❌ NAIVE SQL ANTIPATTERN: Unlocked read followed by late write
SELECT id FROM seats WHERE status = 'AVAILABLE' LIMIT 1;
-- 50 threads read the SAME seat -> all 50 run UPDATE -> Double-Booking + Deadlocks!
UPDATE seats SET status = 'BOOKED' WHERE id = 42;
```

**Flash-Seat** fixes this using pessimistic row-level locking (`FOR UPDATE SKIP LOCKED`), skipping rows already locked by active transactions without blocking the thread queue:

```sql
-- ✅ PRODUCTION ENGINE: Atomic X-Lock + Non-Blocking Row Skip
START TRANSACTION;
SELECT id, seat_number, price FROM seats
WHERE event_id = 1 AND status = 'AVAILABLE'
LIMIT 1 FOR UPDATE SKIP LOCKED;

UPDATE seats SET status = 'BOOKED', held_by_user_id = ? WHERE id = ?;
COMMIT;
```

| Metric | ⚠️ Normal Mode (No Lock) | ✅ Safe Mode (`SKIP LOCKED`) |
| :--- | :--- | :--- |
| **Double Bookings** | High (Multiple users per seat) | **0 (0.00% Oversell)** |
| **InnoDB Deadlocks (`ERR 1213`)** | Frequent under contention | **0 Found** |
| **Queue Blocking** | High lock contention | **Zero queue block** |

---

## ✨ Key Features

* **🏟️ Interactive 48-Seat Theater Matrix (`A1`–`D12`):** Color-coded seats (**Green** Available, **Yellow** Selected/Held, **Red** Booked, **Crimson + `Nx` badge** Double-Booked) across VIP (`₹5,000`), Premium (`₹3,500`), and Standard (`₹1,500–₹1,800`) tiers.
* **🛒 Full Select / Unselect / Confirm Flow:** Click green seats to hold (`8-minute TTL` with live `MM:SS` countdown), click yellow seats or cart chips to release, and confirm bookings with `BK-XXXX` receipt generation.
* **👥 500-User Concurrency Simulator:** Side-by-side toggle between **Safe (`SKIP LOCKED`)** and **Normal (`No Lock`)** modes.
* **📡 Live SQL Transaction Stream (SSE):** Real-time Server-Sent Events console streaming transactions, lock modes, and deadlock alerts without connection leaks.
* **📊 SQL Analytics & Forensics (`db/analytics.sql`):** Tier revenue & occupancy breakdown using **Window Functions (`SUM() OVER()`, `RANK() OVER()`)**, CTEs, and `HAVING COUNT(*) > 1` double-booking forensics.
* **⚡ `EXPLAIN ANALYZE` Index Benchmark (`db/explain_benchmark.sql`):** Live 10,000-row comparison between Full Table Scan (`type: ALL`) and Composite B-Tree Index (`idx_seat_status_lookup`, `type: ref`).
* **🛡️ Production Hardening:** Strict Same-Origin CORS, Helmet CSP (zero `unsafe-inline`), sliding-window rate limiting, strict integer ID validation, hold-ownership checks, and 8-minute background TTL sweeping.

---

## 📂 Project Structure

```text
Flash-Seat/
├── assets/
│   └── flashseat-preview.svg          # Architecture & HUD preview banner
├── backend/
│   ├── package.json
│   └── src/
│       ├── config/db.js               # MySQL2 pool adapter + In-Memory InnoDB simulator
│       ├── controllers/               # Booking, Attack, Analytics & SSE controllers
│       ├── middleware/                # Sliding-window rate limiter & error handler
│       ├── services/                  # Naive, Production SKIP LOCKED, Sweeper, Stress & Analytics
│       └── server.js                  # Hardened Express server
├── db/
│   ├── schema.sql                     # MySQL 8.0 DDL & composite indexes
│   ├── seed.sql                       # 48 stadium seats (A1–D12)
│   ├── analytics.sql                  # Window functions, CTEs & HAVING > 1 forensics
│   └── explain_benchmark.sql          # Full scan vs composite index EXPLAIN queries
├── frontend/public/
│   ├── index.html                     # Accessible 2-tab dashboard
│   ├── style.css                      # Dark theater-seat UI & KPI strip
│   └── app.js                         # Cart, 8m countdown, SSE stream & reports
├── tests/
│   └── concurrency_test.js            # 9-test automated concurrency & security suite
├── Dockerfile & docker-compose.yml    # Non-root containerized deployment
└── README.md
```

---

## 💻 Quick Start

### 1. Run Locally
```bash
cd backend
npm install
npm start
```
Open **`http://localhost:4000`** in your browser.

*(Runs out-of-the-box using the built-in In-Memory InnoDB Simulator; set `MYSQL_HOST`, `MYSQL_USER`, `MYSQL_PASSWORD`, and `MYSQL_DATABASE` and load `db/schema.sql` + `db/seed.sql` when connecting a live MySQL 8.0 instance.)*

### 2. Run Automated Tests
```bash
cd backend
npm test
```
Verifies **9/9 tests**: Healthcheck, 48-seat matrix, strict CORS, 500-bot `SKIP_LOCKED` (`0.00%` oversell, `0` deadlocks), reset, Naive oversell detection, SQL Analytics (`HAVING > 1`), `EXPLAIN` index benchmark, and Select → Ownership Check → Release → Confirm booking lifecycle.

### 3. Run with Docker
```bash
docker compose up --build
```

---

## 👨‍💻 Author

<div align="center">

### Atul Kumar
**Computer Science Student @ PIET Jaipur (2024–2028) • Red Hat Intern • Salesforce Developer**

[![GitHub](https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/Atulkumar5772)
&nbsp;
[![LinkedIn](https://img.shields.io/badge/LinkedIn-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/atul-kumar-454b34380/)

</div>
