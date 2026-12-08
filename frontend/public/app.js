/**
 * Flash-Seat: Clean Interactive Seat Matrix, SQL Stream & Report Controller
 */

document.addEventListener("DOMContentLoaded", () => {
  let activeMode = 'SKIP_LOCKED';

  const headerModePill = document.getElementById("header-mode-pill");
  const valAvailable = document.getElementById("val-available");
  const valOversell = document.getElementById("val-oversell");
  const valDeadlocks = document.getElementById("val-deadlocks");
  const valLatency = document.getElementById("val-latency");

  const btnProdMode = document.getElementById("btn-prod-mode");
  const btnNaiveMode = document.getElementById("btn-naive-mode");
  const modeHint = document.getElementById("mode-hint");
  const btnLaunchSim = document.getElementById("btn-launch-sim");
  const btnResetSeats = document.getElementById("btn-reset-seats");

  const tabSeats = document.getElementById("tab-seats");
  const tabReport = document.getElementById("tab-report");
  const seatsLegend = document.getElementById("seats-legend");
  const panelSeats = document.getElementById("panel-seats");
  const panelReport = document.getElementById("panel-report");

  const stadiumRows = document.getElementById("stadium-rows");
  const sqlStream = document.getElementById("sql-stream");

  // Report elements
  const rRevenue = document.getElementById("r-revenue");
  const rBookings = document.getElementById("r-bookings");
  const rDuplicates = document.getElementById("r-duplicates");
  const reportTierBody = document.getElementById("report-tier-body");
  const forensicList = document.getElementById("forensic-list");
  const speedBadge = document.getElementById("speed-badge");
  const btnRunExplain = document.getElementById("btn-run-explain");
  const exBadType = document.getElementById("ex-bad-type");
  const exBadRows = document.getElementById("ex-bad-rows");
  const exBadMs = document.getElementById("ex-bad-ms");
  const exGoodType = document.getElementById("ex-good-type");
  const exGoodRows = document.getElementById("ex-good-rows");
  const exGoodMs = document.getElementById("ex-good-ms");

  const ROW_LABELS = {
    A: { title: "ROW A", sub: "VIP · ₹5,000" },
    B: { title: "ROW B", sub: "PREM · ₹3,500" },
    C: { title: "ROW C", sub: "STD · ₹1,800" },
    D: { title: "ROW D", sub: "STD · ₹1,500" }
  };

  function createSpan(cls, text) {
    const el = document.createElement("span");
    el.className = cls;
    el.textContent = text;
    return el;
  }

  function switchTab(target) {
    if (target === 'report') {
      tabSeats.classList.remove("active");
      tabReport.classList.add("active");
      panelSeats.classList.add("hidden");
      seatsLegend.classList.add("hidden");
      panelReport.classList.remove("hidden");
      loadReport();
      loadExplain();
    } else {
      tabReport.classList.remove("active");
      tabSeats.classList.add("active");
      panelReport.classList.add("hidden");
      panelSeats.classList.remove("hidden");
      seatsLegend.classList.remove("hidden");
    }
  }

  tabSeats.onclick = () => switchTab('seats');
  tabReport.onclick = () => switchTab('report');
  btnRunExplain.onclick = () => loadExplain();

  function setMode(mode) {
    activeMode = mode;
    if (mode === 'SKIP_LOCKED') {
      btnProdMode.className = "mode-btn active-safe";
      btnNaiveMode.className = "mode-btn";
      headerModePill.textContent = "MODE: SAFE BOOKING (SKIP LOCKED)";
      headerModePill.className = "status-pill";
      modeHint.textContent = "Safe Mode: Uses FOR UPDATE SKIP LOCKED. 500 users booking at once will never get the same seat.";
    } else {
      btnNaiveMode.className = "mode-btn active-unsafe";
      btnProdMode.className = "mode-btn";
      headerModePill.textContent = "MODE: NORMAL BOOKING (NO LOCK)";
      headerModePill.className = "status-pill is-unsafe";
      modeHint.textContent = "Normal Mode (Buggy): Reads without row locks. Multiple users grab the same seat causing double bookings and SQL deadlocks!";
    }
    renderDefaultSql(mode);
  }

  btnProdMode.onclick = () => setMode('SKIP_LOCKED');
  btnNaiveMode.onclick = () => setMode('NAIVE');

  function renderDefaultSql(mode) {
    sqlStream.textContent = '';
    const lines = mode === 'SKIP_LOCKED'
      ? [
          [['c-kw', 'START TRANSACTION;']],
          [['c-kw', 'SELECT '], ['c-str', 'id, seat_number, price '], ['c-kw', 'FROM '], ['c-str', "seats WHERE status = 'AVAILABLE' "], ['c-kw', 'LIMIT 1 FOR UPDATE SKIP LOCKED;']],
          [['c-kw', 'UPDATE '], ['c-str', "seats SET status = 'BOOKED' WHERE id = ?; "], ['c-kw', 'COMMIT; '], ['c-cmt', '-- 0% double booking']]
        ]
      : [
          [['c-kw', 'START TRANSACTION;']],
          [['c-kw', 'SELECT '], ['c-str', 'id, seat_number '], ['c-kw', 'FROM '], ['c-str', "seats WHERE status = 'AVAILABLE' LIMIT 1; "], ['c-err', '-- NO ROW LOCK!']],
          [['c-kw', 'UPDATE '], ['c-str', "seats SET status = 'BOOKED' WHERE id = ?; "], ['c-err', '-- Multiple users overwrite the same seat!']]
        ];

    for (const parts of lines) {
      const div = document.createElement("div");
      div.className = "sql-line";
      for (const [cls, txt] of parts) {
        div.appendChild(createSpan(cls, txt));
      }
      sqlStream.appendChild(div);
    }
  }

  async function loadSeats() {
    try {
      const res = await fetch('/api/v1/seats');
      const json = await res.json();
      if (!json.success) return;

      renderRows(json.data.seats);
      updateStats(json.data.metrics);

      if (!panelReport.classList.contains("hidden")) {
        loadReport();
      }
    } catch (err) {
      console.error("Failed to load seats:", err);
    }
  }

  function renderRows(seats) {
    stadiumRows.textContent = '';

    // Group seats by rowLabel (A, B, C, D) and sort by colNumber (1..12)
    const grouped = new Map();
    for (const rowKey of ['A', 'B', 'C', 'D']) {
      grouped.set(rowKey, []);
    }
    for (const seat of seats) {
      if (grouped.has(seat.rowLabel)) {
        grouped.get(seat.rowLabel).push(seat);
      }
    }

    for (const [rowKey, rowSeats] of grouped.entries()) {
      rowSeats.sort((a, b) => a.colNumber - b.colNumber);

      const rowEl = document.createElement("div");
      rowEl.className = "seat-row";

      const tagEl = document.createElement("div");
      tagEl.className = "row-tag";
      tagEl.textContent = ROW_LABELS[rowKey].title;
      const subEl = document.createElement("span");
      subEl.className = "row-tag-sub";
      subEl.textContent = ROW_LABELS[rowKey].sub;
      tagEl.appendChild(subEl);
      rowEl.appendChild(tagEl);

      for (const seat of rowSeats) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "seat-btn";
        btn.textContent = seat.seatNumber;

        if (seat.status === 'AVAILABLE') {
          btn.classList.add("seat-avail");
          btn.title = `${seat.seatNumber} (${seat.tier} ₹${seat.price}) — Click to Hold for 8 mins`;
          btn.onclick = () => holdSeat(seat.id);
        } else if (seat.status === 'HELD') {
          btn.classList.add("seat-held");
          btn.title = `${seat.seatNumber} — Temporarily Held (8 min TTL)`;
        } else if (seat.bookingCount > 1) {
          btn.classList.add("seat-oversold");
          btn.title = `${seat.seatNumber} — DOUBLE BOOKED ${seat.bookingCount} TIMES!`;
          const badge = document.createElement("span");
          badge.className = "dup-badge";
          badge.textContent = `${seat.bookingCount}x`;
          btn.appendChild(badge);
        } else {
          btn.classList.add("seat-booked");
          btn.title = `${seat.seatNumber} — Booked`;
        }

        rowEl.appendChild(btn);
      }

      stadiumRows.appendChild(rowEl);
    }
  }

  function updateStats(metrics) {
    if (!metrics) return;

    valAvailable.textContent = `${metrics.available} / ${metrics.totalSeats}`;

    valOversell.textContent = `${metrics.duplicateBookings} (${metrics.oversellRate})`;
    valOversell.className = metrics.duplicateBookings > 0 ? "stat-val is-bad" : "stat-val";

    valDeadlocks.textContent = String(metrics.deadlocks);
    valDeadlocks.className = metrics.deadlocks > 0 ? "stat-val is-bad" : "stat-val is-amber";
  }

  async function holdSeat(seatId) {
    try {
      const res = await fetch(`/api/v1/seats/${seatId}/hold`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: `user_${Date.now()}` })
      });
      const json = await res.json();
      if (json.success) loadSeats();
    } catch (err) {
      console.error("Hold error:", err);
    }
  }

  btnLaunchSim.onclick = async () => {
    btnLaunchSim.disabled = true;
    btnLaunchSim.textContent = "⏳ Simulating 500 Users...";
    try {
      const res = await fetch('/api/v1/attack/launch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: activeMode, botCount: 500 })
      });
      const json = await res.json();
      if (json.success) {
        valLatency.textContent = `${json.data.avgLatencyMs} ms`;
        updateStats(json.data.metrics);
        loadSeats();
      }
    } catch (err) {
      console.error("Simulation error:", err);
    } finally {
      btnLaunchSim.disabled = false;
      btnLaunchSim.textContent = "👥 Simulate 500 Users Booking";
    }
  };

  btnResetSeats.onclick = async () => {
    try {
      await fetch('/api/v1/seats/reset', { method: 'POST' });
      valLatency.textContent = "< 1.2 ms";
      renderDefaultSql(activeMode);
      loadSeats();
    } catch (err) {
      console.error("Reset error:", err);
    }
  };

  async function loadReport() {
    try {
      const res = await fetch('/api/v1/analytics');
      const json = await res.json();
      if (!json.success) return;

      const { summary, tierBreakdown, oversellForensics } = json.data;
      rRevenue.textContent = `₹${summary.totalRevenue.toLocaleString('en-IN')}`;
      rBookings.textContent = String(summary.totalBookings);
      rDuplicates.textContent = String(summary.oversoldSeatsCount);
      rDuplicates.className = summary.oversoldSeatsCount > 0 ? "r-val is-bad" : "r-val";

      reportTierBody.textContent = '';
      for (const row of tierBreakdown) {
        const tr = document.createElement("tr");
        const cells = [
          `#${row.revenueRank}`,
          row.tier,
          `${row.bookedSeats} / ${row.totalSeats}`,
          `${row.occupancyPct}%`,
          `₹${row.revenue.toLocaleString('en-IN')}`,
          `${row.revenueSharePct}%`
        ];
        for (const val of cells) {
          const td = document.createElement("td");
          td.textContent = val;
          tr.appendChild(td);
        }
        reportTierBody.appendChild(tr);
      }

      forensicList.textContent = '';
      if (oversellForensics.length === 0) {
        const ok = document.createElement("div");
        ok.className = "forensic-ok";
        ok.textContent = "✅ No double-booked seats found (HAVING COUNT(*) > 1 is empty).";
        forensicList.appendChild(ok);
      } else {
        for (const item of oversellForensics) {
          const bad = document.createElement("div");
          bad.className = "forensic-bad";
          bad.textContent = `🚨 Seat ${item.seatNumber} (${item.tier}) booked ${item.totalBookings}x by: ${item.users.join(', ')}`;
          forensicList.appendChild(bad);
        }
      }
    } catch (err) {
      console.error("Report error:", err);
    }
  }

  async function loadExplain() {
    btnRunExplain.disabled = true;
    btnRunExplain.textContent = "⏳ Testing...";
    try {
      const res = await fetch('/api/v1/analytics/explain');
      const json = await res.json();
      if (!json.success) return;

      const { speedupFactor, unindexed, indexed } = json.data;
      speedBadge.textContent = `Index Speedup: ${speedupFactor} Faster`;
      exBadType.textContent = unindexed.accessType;
      exBadRows.textContent = String(unindexed.rowsExaminedPerQuery);
      exBadMs.textContent = `${unindexed.avgLatencyMs} ms`;
      exGoodType.textContent = indexed.accessType;
      exGoodRows.textContent = String(indexed.rowsExaminedPerQuery);
      exGoodMs.textContent = `${indexed.avgLatencyMs} ms`;
    } catch (err) {
      console.error("Explain error:", err);
    } finally {
      btnRunExplain.disabled = false;
      btnRunExplain.textContent = "⚡ Run Index Speed Test (10k Rows)";
    }
  }

  function listenSSE() {
    const sse = new EventSource('/api/v1/telemetry/stream');
    sse.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.type === 'SQL_LOG') {
          const line = document.createElement("div");
          line.className = "sql-line";
          const isErr = payload.status === 'DEADLOCK_1213' || (payload.queryText && payload.queryText.includes('ERROR'));
          const isLock = payload.lockMode && (payload.lockMode.includes('EXCLUSIVE') || payload.lockMode.includes('SKIP'));
          const cls = isErr ? "c-err" : (isLock ? "c-kw" : "c-str");

          line.appendChild(createSpan("c-cmt", `[${payload.timestamp || 'NOW'}] [${payload.threadId}] `));
          line.appendChild(createSpan(cls, payload.queryText || ''));
          sqlStream.appendChild(line);

          while (sqlStream.children.length > 40) {
            sqlStream.removeChild(sqlStream.firstChild);
          }
          sqlStream.scrollTop = sqlStream.scrollHeight;
        }
      } catch (_) {}
    };
    sse.onerror = () => setTimeout(listenSSE, 3000);
  }

  renderDefaultSql('SKIP_LOCKED');
  loadSeats();
  listenSSE();
});
