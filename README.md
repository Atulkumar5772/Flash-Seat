<div align="center">

# 🎟️ Flash-Seat
### High-Concurrency Zero-Overselling Inventory Engine & Live SQL Visualizer

[![MySQL 8.0 InnoDB](https://img.shields.io/badge/MySQL_8.0-InnoDB_Locking-00758F?style=for-the-badge&logo=mysql&logoColor=white)](https://dev.mysql.com/doc/refman/8.0/en/innodb-locking-reads.html)
[![SKIP LOCKED](https://img.shields.io/badge/Concurrency-SKIP_LOCKED-10b981?style=for-the-badge)](db/schema.sql)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org/)
[![SSE Telemetry](https://img.shields.io/badge/Telemetry-Live_SSE-f59e0b?style=for-the-badge)](backend/src/controllers/sseController.js)
[![Tests](https://img.shields.io/badge/Tests-9%2F9_Passing-10b981?style=for-the-badge)](tests/concurrency_test.js)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)](LICENSE)

<br>

<img src="assets/flashseat-preview.svg" alt="Flash-Seat Stadium Matrix & SQL Concurrency Preview" width="100%"/>

<br>

*An ACID-compliant ticket reservation engine and real-time SQL transaction visualizer proving how **MySQL 8.0 `SELECT ... FOR UPDATE SKIP LOCKED`** eliminates double-booking race conditions and **InnoDB Deadlock Error 1213** under 500 concurrent users.*

</div>

---

## 📌 The Problem & The Fix

During mega-events like **BookMyShow Coldplay / Diljit Dosanjh** or **IRCTC Tatkal**, hundreds of concurrent requests hit the database at the exact same millisecond for a handful of seats.

<table>
<tr>
<th width="50%">⚠️ Normal Mode (No Row Lock)</th>
<th width="50%">✅ Safe Mode (<code>SKIP LOCKED</code>)</th>
</tr>
<tr>
<td>

```sql
SELECT id FROM seats
WHERE status = 'AVAILABLE'
LIMIT 1;

UPDATE seats SET status = 'BOOKED'
WHERE id = 42;
```

Multiple threads read the same available seat simultaneously, causing **duplicate bookings** and **Deadlock Error 1213**.

</td>
<td>

```sql
START TRANSACTION;

SELECT id, seat_number, price FROM seats
WHERE event_id = 1 AND status = 'AVAILABLE'
LIMIT 1 FOR UPDATE SKIP LOCKED;

UPDATE seats SET status = 'BOOKED'
WHERE id = ?;

COMMIT;
```

InnoDB places an atomic **Exclusive Lock (X-Lock)** and skips already-locked rows with **zero queue blocking**.

</td>
</tr>
</table>

| Benchmark Metric | ⚠️ Normal Mode (No Lock) | ✅ Safe Mode (`SKIP LOCKED`) |
| :--- | :--- | :--- |
| **Double Bookings** | High (Multiple users per seat) | **0 (0.00% Oversell)** |
| **InnoDB Deadlocks (`ERR 1213`)** | Frequent under contention | **0 Found** |
| **Queue Blocking** | High lock contention | **Zero queue block** |
| **Lock Contention Latency** | Degrades under load | **Sub-millisecond** |

---

## ✨ Key Capabilities

* **🏟️ 48-Seat Theater Matrix (`A1`–`D12`):** Interactive row-labeled seating across **VIP (`₹5,000`)**, **Premium (`₹3,500`)**, and **Standard (`₹1,500–₹1,800`)** tiers with unified color states (**Green** Available, **Yellow** Selected, **Red** Booked, **Crimson + `Nx`** Double-Booked).
* **🛒 Select, Unselect & Confirm Flow:** Click green seats to hold (`8-minute TTL` with live `MM:SS` countdown), click yellow seats or cart chips to release, and confirm bookings with `BK-XXXX` receipt generation.
* **👥 500-User Concurrency Simulator:** Compare **Safe (`SKIP LOCKED`)** and **Normal (`No Lock`)** modes live under 500 parallel requests.
* **📡 Live SQL Telemetry Stream (SSE):** Server-Sent Events console streaming real-time transactions, lock modes, deadlock alerts, and automatic UI sync when expired holds are reclaimed.
* **📊 SQL Analytics & Forensics (`db/analytics.sql`):** Tier revenue & occupancy breakdown using **Window Functions (`SUM() OVER()`, `RANK() OVER()`)**, CTEs, and `HAVING COUNT(*) > 1` double-booking detection.
* **⚡ `EXPLAIN ANALYZE` Index Benchmark (`db/explain_benchmark.sql`):** 10,000-row comparison between Full Table Scan (`type: ALL`) and Composite B-Tree Index (`idx_seat_status_lookup`, `type: ref`).
* **🛡️ Production Hardening:** Strict Same-Origin CORS, Helmet CSP, sliding-window rate limiting, strict integer ID validation, hold-ownership verification, and automated 8-minute TTL sweeping.

---

## 📂 Architecture & Modules

| Path | Role |
| :--- | :--- |
| `backend/src/config/db.js` | MySQL 8.0 `mysql2/promise` pool adapter with automatic In-Memory InnoDB fallback |
| `backend/src/services/` | `productionBookingService`, `naiveBookingService`, `stressTestService`, `sweeperService`, `analyticsService` |
| `backend/src/controllers/` | REST & SSE controllers for seats, concurrency simulation, analytics, and live telemetry |
| `backend/src/middleware/` | Sliding-window rate limiter and HTTP status-preserving error handler |
| `db/` | `schema.sql`, `seed.sql`, `analytics.sql`, and `explain_benchmark.sql` for MySQL Workbench 8.0 |
| `frontend/public/` | Accessible 2-tab theater seat HUD, booking cart, live SQL log, and analytics dashboard |
| `tests/concurrency_test.js` | 9-test automated concurrency, security, and booking lifecycle suite |

---

## 💻 Quick Start

### 1. Connect MySQL 8.0 (Optional)
Run `db/schema.sql` and `db/seed.sql` in **MySQL Workbench 8.0**, then copy `backend/.env.example` to `backend/.env` with your MySQL credentials. Without `backend/.env`, the server runs out-of-the-box using the built-in In-Memory InnoDB Simulator.

### 2. Start the Server
```bash
cd backend
npm install
npm start
```
Open **`http://localhost:4000`** in your browser.

### 3. Run Automated Tests
```bash
cd backend
npm test
```

### 4. Run with Docker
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
