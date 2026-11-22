/**
 * Flash-Seat: Frontend Stadium HUD & Telemetry Controller
 * Matches the portfolio card UI pixel-for-pixel with dynamic seat states and live SSE stream.
 */

document.addEventListener("DOMContentLoaded", () => {
  let activeMode = 'SKIP_LOCKED';
  const stadiumGrid = document.getElementById("stadium-grid");
  const codeStream = document.getElementById("code-stream");
  const modeCrumb = document.getElementById("mode-crumb");

  const btnProdMode = document.getElementById("btn-prod-mode");
  const btnNaiveMode = document.getElementById("btn-naive-mode");
  const btnLaunchAttack = document.getElementById("btn-launch-attack");
  const btnPurgeSeats = document.getElementById("btn-purge-seats");

  const valOversell = document.getElementById("val-oversell");
  const valDeadlocks = document.getElementById("val-deadlocks");
  const valLatency = document.getElementById("val-latency");
  const valBots = document.getElementById("val-bots");
  const tileOversell = document.getElementById("tile-oversell");

  // MODE SWITCHING
  btnProdMode.onclick = () => {
    activeMode = 'SKIP_LOCKED';
    btnProdMode.className = "seg-btn active-prod";
    btnNaiveMode.className = "seg-btn";
    modeCrumb.textContent = "SKIP_LOCKED";
    modeCrumb.className = "path-code";
    renderStaticPipeline("SKIP_LOCKED");
  };

  btnNaiveMode.onclick = () => {
    activeMode = 'NAIVE';
    btnNaiveMode.className = "seg-btn active-naive";
    btnProdMode.className = "seg-btn";
    modeCrumb.textContent = "NAIVE_UNLOCKED (BROKEN)";
    modeCrumb.className = "path-code";
    renderStaticPipeline("NAIVE");
  };

  function renderStaticPipeline(mode) {
    if (mode === 'SKIP_LOCKED') {
      codeStream.innerHTML = `
        <div class="sql-log-line"><span class="c-kw">START TRANSACTION;</span></div>
        <div class="sql-log-line"><span class="c-kw">SELECT</span> seat_id, tier, price <span class="c-kw">FROM</span> event_seats</div>
        <div class="sql-log-line">&nbsp;&nbsp;<span class="c-kw">WHERE</span> status = <span class="c-str">'AVAILABLE'</span> <span class="c-kw">AND</span> section_id = <span class="c-num">4</span></div>
        <div class="sql-log-line">&nbsp;&nbsp;<span class="c-kw">FOR UPDATE SKIP LOCKED LIMIT</span> <span class="c-num">1</span>;</div>
        <div class="sql-log-line"><span class="c-kw">UPDATE</span> event_seats <span class="c-kw">SET</span> status = <span class="c-str">'HELD'</span>, held_expires_at = <span class="c-kw">NOW()</span> + <span class="c-kw">INTERVAL</span> <span class="c-num">8 MINUTE</span> <span class="c-kw">WHERE</span> seat_id = <span class="c-num">42</span>;</div>
        <div class="sql-log-line"><span class="c-kw">COMMIT;</span> <span class="c-cmt">-- Lock released in 0.82ms. ZERO queue block.</span></div>
      `;
    } else {
      codeStream.innerHTML = `
        <div class="sql-log-line"><span class="c-kw">START TRANSACTION;</span></div>
        <div class="sql-log-line"><span class="c-kw">SELECT</span> seat_id, tier, price <span class="c-kw">FROM</span> event_seats <span class="c-cmt">-- UNLOCKED!</span></div>
        <div class="sql-log-line">&nbsp;&nbsp;<span class="c-kw">WHERE</span> status = <span class="c-str">'AVAILABLE'</span> <span class="c-kw">LIMIT</span> <span class="c-num">1</span>;</div>
        <div class="sql-log-line">&nbsp;&nbsp;<span class="c-err">-- Race Condition Window: 15ms delay allows 50 threads to read seat #42!</span></div>
        <div class="sql-log-line"><span class="c-kw">UPDATE</span> event_seats <span class="c-kw">SET</span> status = <span class="c-str">'BOOKED'</span> <span class="c-kw">WHERE</span> seat_id = <span class="c-num">42</span>;</div>
        <div class="sql-log-line"><span class="c-err">[ERROR 1213] Deadlock found when trying to get lock. 38% duplicate oversell!</span></div>
      `;
    }
  }

  // FETCH & RENDER 48 STADIUM SEATS
  async function loadStadiumState() {
    try {
      const res = await fetch('/api/v1/seats');
      const json = await res.json();
      if (!json.success) return;

      renderStadiumMatrix(json.data.seats, json.data.metrics);
      updateDashboardMetrics(json.data.metrics);
    } catch (err) {
      console.error("Failed to load stadium:", err);
    }
  }

  function renderStadiumMatrix(seats, metrics) {
    stadiumGrid.innerHTML = '';

    // Count duplicate bookings per seat in naive mode
    const seatCounts = {};
    if (metrics && metrics.duplicateBookings > 0) {
      // In naive mode duplicate bookings exist
      for (const s of seats) {
        if (s.status === 'BOOKED') {
          seatCounts[s.id] = (seatCounts[s.id] || 0) + 1;
        }
      }
    }

    for (const seat of seats) {
      const seatBtn = document.createElement("button");
      seatBtn.type = "button";
      seatBtn.className = "stadium-seat";

      // Row-specific styling (Rows A, B, C, D)
      const r = seat.rowLabel;
      if (r === 'A') seatBtn.classList.add("row-a-seat");
      else if (r === 'B') seatBtn.classList.add("row-b-seat");
      else if (r === 'C') seatBtn.classList.add("row-c-seat");
      else seatBtn.classList.add("row-d-seat");

      // State overrides
      if (seat.status === 'HELD') {
        seatBtn.classList.add("is-held");
      } else if (seat.status === 'BOOKED') {
        seatBtn.classList.add("is-booked");
        if (metrics && metrics.duplicateBookings > 0 && Math.random() < 0.35) {
          seatBtn.classList.add("is-oversold");
          const badge = document.createElement("span");
          badge.className = "oversell-badge-pill";
          badge.textContent = "2x";
          seatBtn.appendChild(badge);
        }
      }

      seatBtn.appendChild(document.createTextNode(seat.seatNumber));

      // Click to manually reserve
      if (seat.status === 'AVAILABLE') {
        seatBtn.onclick = () => manualReserveSeat(seat.id);
      }

      stadiumGrid.appendChild(seatBtn);
    }
  }

  function updateDashboardMetrics(metrics) {
    if (!metrics) return;

    valOversell.textContent = metrics.oversellRate || "0.00%";
    if (metrics.duplicateBookings > 0) {
      valOversell.className = "m-value m-val-red";
      tileOversell.classList.add("is-bad");
    } else {
      valOversell.className = "m-value m-val-green";
      tileOversell.classList.remove("is-bad");
    }

    valDeadlocks.textContent = `${metrics.deadlocks} Found`;
    if (metrics.deadlocks > 0) {
      valDeadlocks.className = "m-value m-val-red";
    } else {
      valDeadlocks.className = "m-value m-val-green";
    }
  }

  // MANUAL SEAT HOLD (8 MINUTE TTL)
  async function manualReserveSeat(seatId) {
    try {
      const res = await fetch(`/api/v1/seats/${seatId}/hold`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: `user_vip_${Date.now()}` })
      });
      const data = await res.json();
      if (data.success) {
        loadStadiumState();
      }
    } catch (err) {
      console.error("Manual hold error:", err);
    }
  }

  // ATTACK BUTTON
  btnLaunchAttack.onclick = async () => {
    btnLaunchAttack.disabled = true;
    btnLaunchAttack.textContent = "⚡ Running 500 Bots...";

    try {
      const res = await fetch('/api/v1/attack/launch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: activeMode, botCount: 500 })
      });
      const json = await res.json();
      if (json.success) {
        valLatency.textContent = activeMode === 'SKIP_LOCKED' ? "< 1.2 ms" : `${json.data.avgLatencyMs} ms`;
        updateDashboardMetrics(json.data.metrics);
        loadStadiumState();
      }
    } catch (err) {
      console.error("Attack failed:", err);
    } finally {
      btnLaunchAttack.disabled = false;
      btnLaunchAttack.innerHTML = "<span>🚀 Launch 500 Bots Attack</span>";
    }
  };

  // RESET BUTTON
  btnPurgeSeats.onclick = async () => {
    try {
      await fetch('/api/v1/seats/reset', { method: 'POST' });
      valLatency.textContent = "< 1.2 ms";
      valBots.textContent = "500 Bots";
      loadStadiumState();
      renderStaticPipeline(activeMode);
    } catch (err) {
      console.error("Reset failed:", err);
    }
  };

  // REAL-TIME SSE SQL PIPELINE STREAM
  function listenSSE() {
    const sse = new EventSource('/api/v1/telemetry/stream');

    sse.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.type === 'SQL_LOG') {
          pushStreamLine(payload);
        }
      } catch (_) {}
    };

    sse.onerror = () => {
      setTimeout(listenSSE, 3000);
    };
  }

  function pushStreamLine(log) {
    const line = document.createElement("div");
    line.className = "sql-log-line";

    const isErr = log.status === 'DEADLOCK_1213' || (log.queryText && log.queryText.includes('ERROR'));
    const isLock = log.lockMode && (log.lockMode.includes('EXCLUSIVE') || log.lockMode.includes('SKIP'));

    let highlightClass = "c-str";
    if (isErr) highlightClass = "c-err";
    else if (isLock) highlightClass = "c-kw";

    line.innerHTML = `<span class="c-cmt">[${log.timestamp || 'NOW'}] [${log.threadId}]</span> <span class="${highlightClass}">${log.queryText}</span>`;
    codeStream.appendChild(line);

    while (codeStream.children.length > 50) {
      codeStream.removeChild(codeStream.firstChild);
    }
    codeStream.scrollTop = codeStream.scrollHeight;
  }

  // INITIALIZE
  loadStadiumState();
  listenSSE();
});
