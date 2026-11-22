/**
 * SSEController: Real-Time SQL Telemetry Stream
 * Pushes live InnoDB query logs, thread IDs, execution latencies to the frontend terminal.
 */

const db = require('../config/db');

class SSEController {
  constructor() {
    this.clients = new Set();
    this.history = []; // Keep last 50 queries for instant terminal hydration
    this.maxHistory = 50;

    db.on('telemetry', (log) => this.broadcast(log));

    // 15-second heartbeat to keep SSE stream open across proxies
    setInterval(() => this.heartbeat(), 15000).unref();
  }

  handleStream(req, res) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no'); // Prevent Nginx/reverse proxy buffering
    res.flushHeaders();

    const client = { id: Date.now(), res };
    this.clients.add(client);

    // Send connection greeting & recent history
    res.write(`data: ${JSON.stringify({ type: 'CONNECTED', message: 'SQL Telemetry SSE Pipe Online' })}\n\n`);
    for (const item of this.history) {
      res.write(`data: ${JSON.stringify({ type: 'SQL_LOG', ...item })}\n\n`);
    }

    req.on('close', () => {
      this.clients.delete(client);
    });
  }

  broadcast(log) {
    const entry = {
      timestamp: new Date().toISOString().split('T')[1].replace('Z', ''),
      ...log
    };

    this.history.push(entry);
    if (this.history.length > this.maxHistory) {
      this.history.shift();
    }

    const payload = `data: ${JSON.stringify({ type: 'SQL_LOG', ...entry })}\n\n`;
    for (const client of this.clients) {
      try {
        client.res.write(payload);
      } catch (_) {
        this.clients.delete(client);
      }
    }
  }

  heartbeat() {
    for (const client of this.clients) {
      try {
        client.res.write(`: heartbeat\n\n`);
      } catch (_) {
        this.clients.delete(client);
      }
    }
  }
}

module.exports = new SSEController();
