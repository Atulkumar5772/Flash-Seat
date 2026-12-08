/**
 * StressTestService: High-Concurrency Attack Simulator
 * 
 * Fires 500 parallel bot requests against either:
 * - Mode 1: NAIVE (Unlocked Reads -> Massive Oversell & Deadlocks)
 * - Mode 2: PRODUCTION (FOR UPDATE SKIP LOCKED -> 0% Oversell, 0 Deadlocks)
 */

const naiveBookingService = require('./naiveBookingService');
const productionBookingService = require('./productionBookingService');
const db = require('../config/db');

class StressTestService {
  constructor() {
    this.isRunning = false;
  }

  async runAttack(mode = 'SKIP_LOCKED', botCount = 500) {
    if (this.isRunning) {
      throw new Error("A stress test is already actively executing.");
    }

    this.isRunning = true;
    const isProduction = mode === 'SKIP_LOCKED';
    const startTime = Date.now();

    db.emit('telemetry', {
      threadId: 'COORDINATOR',
      txId: 'TX-ATTACK-LAUNCH',
      queryText: `LAUNCHING ${botCount} CONCURRENT BOTS IN [${mode}] MODE ACROSS 48 STADIUM SEATS...`,
      executionTimeMs: 0.05,
      lockMode: isProduction ? 'FOR UPDATE SKIP LOCKED' : 'UNLOCKED CONCURRENT READ',
      status: 'STRESS_TEST_START'
    });

    const botPromises = [];
    const latencies = [];
    let successCount = 0;
    let soldOutCount = 0;
    let deadlockCount = 0;

    for (let i = 1; i <= botCount; i++) {
      const userId = `bot_${mode.toLowerCase()}_${i}`;
      const service = isProduction ? productionBookingService : naiveBookingService;

      botPromises.push(
        service.bookSeat(userId).then(result => {
          if (result.latencyMs) latencies.push(result.latencyMs);

          if (result.success) {
            successCount++;
          } else if (result.reason === 'DEADLOCK_1213') {
            deadlockCount++;
          } else if (result.reason === 'SOLD_OUT') {
            soldOutCount++;
          }
        })
      );
    }

    // Execute all 500 concurrent bots simultaneously
    await Promise.all(botPromises);

    const totalDurationMs = Date.now() - startTime;
    const avgLatency = latencies.length > 0 
      ? (latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(2)
      : "0.00";

    const metrics = await db.getMetricsAsync();
    this.isRunning = false;

    db.emit('telemetry', {
      threadId: 'COORDINATOR',
      txId: 'TX-ATTACK-COMPLETE',
      queryText: `STRESS TEST COMPLETE: ${botCount} bots processed in ${totalDurationMs}ms. Oversold: ${metrics.duplicateBookings} (${metrics.oversellRate}), Deadlocks: ${metrics.deadlocks}`,
      executionTimeMs: Number(avgLatency),
      lockMode: isProduction ? 'ROW_LOCK_COMPLETED' : 'RACE_COMPLETED',
      status: 'STRESS_TEST_FINISH'
    });

    return {
      mode,
      botCount,
      totalDurationMs,
      avgLatencyMs: Number(avgLatency),
      successCount,
      soldOutCount,
      deadlockCount,
      metrics
    };
  }
}

module.exports = new StressTestService();
