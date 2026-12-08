const assert = require('assert');
const http = require('http');
const { createApp } = require('../backend/src/server');
const db = require('../backend/src/config/db');

function request(port, method, path, data = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const postData = data ? JSON.stringify(data) : null;
    const reqHeaders = { ...headers };
    if (postData) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(postData);
    }

    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path,
      method,
      headers: reqHeaders
    }, (res) => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(body) });
        } catch (_) {
          resolve({ status: res.statusCode, headers: res.headers, body: null, raw: body });
        }
      });
    });
    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function runTests() {
  console.log("============================================================");
  console.log("🧪 RUNNING FLASH-SEAT CONCURRENCY & REPRODUCIBILITY TEST SUITE");
  console.log("============================================================\n");

  const app = createApp({ trustProxy: false, forceHttps: false });
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;

  let passed = 0;
  let total = 0;

  async function test(name, fn) {
    total++;
    try {
      await fn();
      console.log(`✅ TEST ${total} PASSED: ${name}`);
      passed++;
    } catch (err) {
      console.error(`❌ TEST ${total} FAILED: ${name}`);
      console.error(`   Reason: ${err.message}`);
    }
  }

  try {
    // 1. Healthcheck
    await test("Healthcheck endpoint responds with 200 HEALTHY", async () => {
      const res = await request(port, 'GET', '/api/v1/health');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.status, "HEALTHY");
    });

    // 2. Initial Matrix contains 48 seats
    await test("Seats endpoint returns exactly 48 stadium seats", async () => {
      const res = await request(port, 'GET', '/api/v1/seats');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.seats.length, 48);
      assert.strictEqual(res.body.data.metrics.available, 48);
    });

    // 3. Strict CORS rejects untrusted origins
    await test("CORS rejects untrusted cross-origin requests", async () => {
      const res = await request(port, 'GET', '/api/v1/health', null, {
        Origin: 'https://evil-hacker.com'
      });
      assert.strictEqual(res.headers['access-control-allow-origin'], undefined);
    });

    // 4. Production Mode Attack (FOR UPDATE SKIP LOCKED) -> 0% Oversell Guarantee
    await test("Production SKIP_LOCKED mode guarantees 0.00% oversell under 500 bots", async () => {
      const res = await request(port, 'POST', '/api/v1/attack/launch', {
        mode: 'SKIP_LOCKED',
        botCount: 500
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.metrics.duplicateBookings, 0);
      assert.strictEqual(res.body.data.metrics.oversellRate, "0.00%");
      assert.strictEqual(res.body.data.metrics.deadlocks, 0);
      assert.strictEqual(res.body.data.metrics.booked, 48); // All 48 seats booked cleanly
    });

    // 5. Reset Seats
    await test("Reset endpoint cleanly restores all 48 seats to AVAILABLE", async () => {
      const res = await request(port, 'POST', '/api/v1/seats/reset');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.metrics.available, 48);
      assert.strictEqual(res.body.metrics.booked, 0);
    });

    // 6. Naive Mode Attack -> Demonstrates Race Condition Overselling (bounded <= 100%)
    await test("Naive Mode demonstrates race-condition oversell under concurrent load (<= 100%)", async () => {
      const res = await request(port, 'POST', '/api/v1/attack/launch', {
        mode: 'NAIVE',
        botCount: 100
      });
      assert.strictEqual(res.status, 200);
      // Under naive concurrency, multiple bots book the same seats resulting in duplicate bookings
      assert.ok(res.body.data.metrics.duplicateBookings > 0, "Expected duplicate bookings in naive mode");
      const rate = parseFloat(res.body.data.metrics.oversellRate);
      assert.ok(rate > 0 && rate <= 100, `Expected 0 < oversellRate <= 100, got ${rate}%`);
    });

    // 7. SQL Analytics & Oversell Forensics (Window Functions + HAVING COUNT > 1)
    await test("SQL Analytics endpoint returns tier breakdown and HAVING > 1 oversell forensics", async () => {
      const res = await request(port, 'GET', '/api/v1/analytics');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.tierBreakdown.length, 3);
      assert.ok(res.body.data.summary.totalRevenue > 0);
      assert.ok(res.body.data.oversellForensics.length > 0, "Expected oversell forensic entries after Naive attack");
    });

    // 8. EXPLAIN ANALYZE Composite Index Benchmark
    await test("EXPLAIN benchmark compares Full Table Scan (ALL) vs Composite B-Tree Index (ref)", async () => {
      const res = await request(port, 'GET', '/api/v1/analytics/explain');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.unindexed.accessType, "ALL (Full Table Scan)");
      assert.strictEqual(res.body.data.indexed.keyUsed, "idx_seat_status_lookup (event_id, status, tier)");
      assert.ok(res.body.data.unindexed.rowsExaminedPerQuery > res.body.data.indexed.rowsExaminedPerQuery);
    });

    // 9. Manual Select -> Ownership Check -> Unselect -> Confirm & Book Lifecycle
    await test("Manual seat select, strict ID validation, ownership check, and confirm booking", async () => {
      await request(port, 'POST', '/api/v1/seats/reset');

      // Invalid seat IDs rejected with 400
      const badFloat = await request(port, 'POST', '/api/v1/seats/1.5/hold', { userId: 'tester' });
      assert.strictEqual(badFloat.status, 400);
      const outOfRange = await request(port, 'POST', '/api/v1/seats/99/hold', { userId: 'tester' });
      assert.strictEqual(outOfRange.status, 400);

      // Hold seat 1 (A1) and seat 2 (A2)
      const h1 = await request(port, 'POST', '/api/v1/seats/1/hold', { userId: 'tester' });
      const h2 = await request(port, 'POST', '/api/v1/seats/2/hold', { userId: 'tester' });
      assert.strictEqual(h1.status, 200);
      assert.strictEqual(h2.status, 200);

      // Another user cannot release tester's held seat -> 403
      const forbiddenRel = await request(port, 'POST', '/api/v1/seats/2/release', { userId: 'attacker' });
      assert.strictEqual(forbiddenRel.status, 403);

      // Owner unselects seat 2 (A2) -> 200
      const rel = await request(port, 'POST', '/api/v1/seats/2/release', { userId: 'tester' });
      assert.strictEqual(rel.status, 200);

      // Confirm booking for seat 1 (A1)
      const conf = await request(port, 'POST', '/api/v1/seats/confirm', {
        seatIds: [1],
        userId: 'tester'
      });
      assert.strictEqual(conf.status, 201);
      assert.strictEqual(conf.body.data.seats[0], 'A1');
      assert.strictEqual(conf.body.data.totalAmount, 5000);

      // Trying to release a BOOKED seat must fail (409)
      const relBooked = await request(port, 'POST', '/api/v1/seats/1/release', { userId: 'tester' });
      assert.strictEqual(relBooked.status, 409);
    });
  } finally {
    if (app.locals.rateLimiter) app.locals.rateLimiter.stop();
    await new Promise(resolve => server.close(resolve));
  }

  console.log("\n============================================================");
  const summary = passed === total ? "100% SUCCESS" : `${total - passed} FAILED`;
  console.log(`🏁 TEST SUITE COMPLETED: ${passed}/${total} PASSED (${summary})`);
  console.log("============================================================\n");

  if (passed !== total) process.exit(1);
}

runTests().catch(err => {
  console.error("Test runner crashed:", err);
  process.exit(1);
});
