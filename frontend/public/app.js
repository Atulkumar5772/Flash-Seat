/**
 * Flash-Seat: Frontend HUD Controller
 * Manages 48-seat stadium matrix, SSE live query stream, and stress attack execution.
 */

document.addEventListener("DOMContentLoaded", () => {
  let currentMode = 'SKIP_LOCKED';
  const seatMatrix = document.getElementById("seat-matrix");
  const terminalContent = document.getElementById("terminal-content");
  const modeCrumb = document.getElementById("mode-crumb");

  const btnModeProd = document.getElementById("btn-mode-prod");
  const btnModeNaive = document.getElementById("btn-mode-naive");
  const btnLaunch = document.getElementById("btn-launch");
  const btnReset = document.getElementById("btn-reset");

  const metricOversell = document.getElementById("metric-oversell");
  const metricDeadlocks = document.getElementById("metric-deadlocks");
  const metricLatency = document.getElementById("metric-latency");
  const metricBots = document.getElementById("metric-bots");

  // MODE SWITCHING
  btnModeProd.onclick = () => {
    currentMode = 'SKIP_LOCKED';
    btnModeProd.className = "mode-btn active-prod";
    btnModeNaive.className = "mode-btn";
    modeCrumb.textContent = "SKIP_LOCKED";
    modeCrumb.className = "crumb-highlight";
  };

  btnModeNaive.onclick = () => {
    currentMode = 'NAIVE';
    btnModeNaive.className = "mode-btn active-naive";
    btnModeProd.className = "mode-btn";
    modeCrumb.textContent = "NAIVE_UNLOCKED (BROKEN)";
    modeCrumb.className = "crumb-highlight";
  };

  // FETCH & RENDER 48 SEATS
  async function fetchSeats() {
    try {
      const res = await fetch('/api/v1/seats');
      const json = await res.json();
      if (!json.success) return;

      renderMatrix(json.data.seats);
      updateMetrics(json.data.metrics);
    } catch (err) {
      console.error("Failed to fetch seats:", err);
    }
  }

  function renderMatrix(seats) {
    seatMatrix.innerHTML = '';

    // Group bookings count per seat to detect duplicate oversell
    const seatCounts = {};
    for (const s of seats) {
      if (s.status === 'BOOKED') {
        seatCounts[s.id] = (seatCounts[s.id] || 0) + 1;
      }
    }

    for (const seat of seats) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = `seat-${seat.id}`;
      btn.className = "seat-btn";

      let statusClass = "seat-avail";
      if (seat.status === 'HELD') statusClass = "seat-held";
      if (seat.status === 'BOOKED') statusClass = "seat-booked";

      btn.classList.add(statusClass);
      btn.textContent = seat.seatNumber;

      // Click to manually hold available seat
      if (seat.status === 'AVAILABLE') {
        btn.onclick = () => holdSeatManual(seat.id);
      }

      seatMatrix.appendChild(btn);
    }
  }

  function updateMetrics(metrics) {
    if (!metrics) return;

    metricOversell.textContent = metrics.oversellRate || "0.00%";
    if (metrics.duplicateBookings > 0) {
      metricOversell.classList.add("metric-val-alert");
    } else {
      metricOversell.classList.remove("metric-val-alert");
    }

    metricDeadlocks.textContent = `${metrics.deadlocks} Found`;
    if (metrics.deadlocks > 0) {
      metricDeadlocks.classList.add("metric-val-alert");
    } else {
      metricDeadlocks.classList.remove("metric-val-alert");
    }
  }

  // MANUAL HOLD (8 MINUTE TTL)
  async function holdSeatManual(seatId) {
    try {
      const res = await fetch(`/api/v1/seats/${seatId}/hold`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: `user_click_${Date.now()}` })
      });
      const data = await res.json();
      if (data.success) {
        fetchSeats();
      } else {
        alert(data.error?.message || "Seat could not be held.");
      }
    } catch (err) {
      console.error("Hold failed:", err);
    }
  }

  // LAUNCH 500 BOTS ATTACK
  btnLaunch.onclick = async () => {
    btnLaunch.disabled = true;
    btnLaunch.textContent = "⚡ Attacking (500 Bots)...";

    try {
      const res = await fetch('/api/v1/attack/launch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: currentMode, botCount: 500 })
      });
      const json = await res.json();
      if (json.success) {
        metricLatency.textContent = `${json.data.avgLatencyMs} ms`;
        updateMetrics(json.data.metrics);
        fetchSeats();
      }
    } catch (err) {
      console.error("Attack failed:", err);
    } finally {
      btnLaunch.disabled = false;
      btnLaunch.innerHTML = "<span>🚀 Launch 500 Bots Attack</span>";
    }
  };

  // RESET SEATS
  btnReset.onclick = async () => {
    try {
      await fetch('/api/v1/seats/reset', { method: 'POST' });
      metricLatency.textContent = "< 1.2 ms";
      fetchSeats();
    } catch (err) {
      console.error("Reset failed:", err);
    }
  };

  // REAL-TIME SSE SQL STREAM
  function connectSSE() {
    const sse = new EventSource('/api/v1/telemetry/stream');

    sse.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.type === 'SQL_LOG') {
          appendTerminalLine(payload);
        }
      } catch (_) {}
    };

    sse.onerror = () => {
      setTimeout(connectSSE, 3000);
    };
  }

  function appendTerminalLine(log) {
    const line = document.createElement("div");
    line.className = "sql-line";

    const isErr = log.status === 'DEADLOCK_1213' || (log.queryText && log.queryText.includes('ERROR'));
    const isLock = log.lockMode && (log.lockMode.includes('EXCLUSIVE') || log.lockMode.includes('SKIP'));

    let lockClass = "sql-query";
    if (isErr) lockClass = "sql-err";
    else if (isLock) lockClass = "sql-lock";

    line.innerHTML = `<span class="sql-time">[${log.timestamp || 'NOW'}]</span> <span class="sql-thread">[${log.threadId}]</span> <span class="${lockClass}">${log.queryText}</span>`;

    terminalContent.appendChild(line);

    // Keep terminal bounded to max 80 lines
    while (terminalContent.children.length > 80) {
      terminalContent.removeChild(terminalContent.firstChild);
    }

    terminalContent.scrollTop = terminalContent.scrollHeight;
  }

  // INIT
  fetchSeats();
  connectSSE();
});
