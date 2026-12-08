const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const fs = require('fs');
const path = require('path');

const db = require('./config/db');
const bookingController = require('./controllers/bookingController');
const attackController = require('./controllers/attackController');
const analyticsController = require('./controllers/analyticsController');
const sseController = require('./controllers/sseController');
const sweeperService = require('./services/sweeperService');
const RateLimiter = require('./middleware/rateLimiter');
const errorHandler = require('./middleware/errorHandler');

function createApp(options = {}) {
  const app = express();
  const isTrustProxy = options.trustProxy ?? (process.env.TRUST_PROXY === 'true' || process.env.RENDER === 'true');
  const useHttpsHeaders = options.forceHttps ?? (process.env.FORCE_HTTPS === 'true' || process.env.RENDER === 'true');
  const allowedOriginsEnv = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

  if (isTrustProxy) {
    app.set('trust proxy', 1);
  }

  // Strict CSP: Styles and scripts strictly from 'self'
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        ...(useHttpsHeaders ? { upgradeInsecureRequests: [] } : { upgradeInsecureRequests: null })
      }
    },
    crossOriginEmbedderPolicy: false,
    xContentTypeOptions: true,
    xFrameOptions: { action: 'deny' },
    hsts: useHttpsHeaders ? { maxAge: 31536000, includeSubDomains: true } : false
  }));

  // Strict CORS: never reflects arbitrary origins
  app.use(cors((req, callback) => {
    const origin = req.header('Origin');
    if (!origin) return callback(null, { origin: false });

    let isAllowed = false;
    if (allowedOriginsEnv.length > 0) {
      isAllowed = allowedOriginsEnv.includes(origin);
    } else {
      try {
        const originUrl = new URL(origin);
        const reqHost = req.get('host');
        isAllowed = Boolean(reqHost && originUrl.host === reqHost);
      } catch (_) {
        isAllowed = false;
      }
    }

    return callback(null, {
      origin: isAllowed,
      methods: ['GET', 'POST'],
      allowedHeaders: ['Content-Type']
    });
  }));

  app.use(express.json({ limit: '256kb' }));

  // Rate Limiting on critical / CPU-intensive endpoints
  const rateLimiter = options.rateLimiter || new RateLimiter(120, 60 * 1000);
  const benchmarkLimiter = options.benchmarkLimiter || new RateLimiter(20, 60 * 1000);
  app.locals.rateLimiter = rateLimiter;
  app.locals.benchmarkLimiter = benchmarkLimiter;
  app.use('/api/v1/attack', rateLimiter.middleware());
  app.use('/api/v1/analytics/explain', benchmarkLimiter.middleware());
  app.post('/api/v1/seats*', rateLimiter.middleware());

  // API Routes
  app.get('/api/v1/seats', bookingController.getSeats);
  app.post('/api/v1/seats/:id/hold', bookingController.holdSeatManual);
  app.post('/api/v1/seats/:id/release', bookingController.releaseSeatManual);
  app.post('/api/v1/seats/confirm', bookingController.confirmBooking);
  app.post('/api/v1/seats/reset', bookingController.resetAll);
  app.post('/api/v1/attack/launch', attackController.launchAttack);
  app.get('/api/v1/analytics', analyticsController.getAnalytics);
  app.get('/api/v1/analytics/explain', analyticsController.getExplainBenchmark);
  app.get('/api/v1/telemetry/stream', (req, res) => sseController.handleStream(req, res));

  // Healthcheck
  app.get('/api/v1/health', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.json({
      success: true,
      data: {
        service: "Flash-Seat Concurrency Engine",
        status: "HEALTHY",
        uptimeSeconds: Math.floor(process.uptime())
      }
    });
  });

  // Serve Frontend Static UI
  const frontendPath = path.join(__dirname, '../../frontend/public');
  app.use(express.static(frontendPath, {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      }
    }
  }));

  // API 404 handler
  app.use('/api', (req, res) => {
    res.status(404).json({
      success: false,
      error: { code: "ENDPOINT_NOT_FOUND", message: "API endpoint not found." }
    });
  });

  // Favicon 204
  app.get('/favicon.ico', (req, res) => res.status(204).end());

  // SPA fallback
  app.get('*', (req, res) => {
    res.sendFile(path.join(frontendPath, 'index.html'));
  });

  // Global Error Handler
  app.use(errorHandler);

  return app;
}

function loadDotEnv() {
  const envPath = path.join(__dirname, '../.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

if (require.main === module) {
  loadDotEnv();
  const PORT = process.env.PORT || 4000;
  const app = createApp();

  (async () => {
    const isMysql = await db.initLivePool();
    sweeperService.start();

    const server = app.listen(PORT, () => {
      console.log(`====================================================`);
      console.log(`🎟️  Flash-Seat Concurrency Engine running on port ${PORT}`);
      console.log(`🗄️  Storage Mode: ${isMysql ? `Live MySQL 8.0 (${process.env.MYSQL_DATABASE || 'flash_seat_db'})` : 'In-Memory InnoDB Simulator'}`);
      console.log(`⚡ Dual-Mode: NAIVE vs SELECT ... FOR UPDATE SKIP LOCKED`);
      console.log(`🏟️  48-Seat Stadium Matrix HUD: ACTIVE`);
      console.log(`🌐 Live Dashboard: http://localhost:${PORT}`);
      console.log(`====================================================`);
    });

    server.on('error', (err) => {
      console.error(`❌ Server error: ${err.message}`);
      sweeperService.stop();
      process.exit(1);
    });

    let isClosing = false;
    function shutdown(signal) {
      if (isClosing) return;
      isClosing = true;
      console.log(`\nReceived ${signal}. Shutting down cleanly...`);
      sweeperService.stop();
      if (app.locals.rateLimiter) app.locals.rateLimiter.stop();
      if (app.locals.benchmarkLimiter) app.locals.benchmarkLimiter.stop();
      if (db.pool) db.pool.end().catch(() => {});
      server.close(() => {
        console.log("Flash-Seat engine stopped.");
        process.exit(0);
      });
    }

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  })();
}

module.exports = { createApp };
