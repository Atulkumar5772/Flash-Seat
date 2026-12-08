/**
 * BookingController: Seats inspection, manual hold/release, confirm booking, and reset
 * Includes strict integer validation and Express 4 async error forwarding.
 */

const db = require('../config/db');
const productionBookingService = require('../services/productionBookingService');

function parseStrictSeatId(rawId) {
  if (typeof rawId !== 'string' || !/^\d+$/.test(rawId)) {
    return null;
  }
  const num = Number(rawId);
  if (!Number.isSafeInteger(num) || num < 1 || num > 48) {
    return null;
  }
  return num;
}

exports.getSeats = async (req, res, next) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    const [seats, metrics] = await Promise.all([
      db.getSeatsAsync(),
      db.getMetricsAsync()
    ]);
    return res.json({
      success: true,
      data: {
        event: db.event,
        seats,
        metrics
      },
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    next(err);
  }
};

exports.holdSeatManual = async (req, res, next) => {
  try {
    const seatId = parseStrictSeatId(req.params.id);
    if (seatId === null) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_SEAT_ID", message: "Seat ID must be an integer between 1 and 48." }
      });
    }

    const userId = typeof req.body?.userId === 'string' && req.body.userId.trim()
      ? req.body.userId.trim().slice(0, 64)
      : `user_web_${Date.now()}`;

    const result = await productionBookingService.holdSeatManual(seatId, userId);
    if (!result.success) {
      return res.status(409).json({
        success: false,
        error: { code: result.reason, message: `Seat cannot be held: ${result.reason}` }
      });
    }

    return res.json({
      success: true,
      data: result,
      message: `Seat ${result.seatNumber} reserved for 8 minutes.`
    });
  } catch (err) {
    next(err);
  }
};

exports.releaseSeatManual = async (req, res, next) => {
  try {
    const seatId = parseStrictSeatId(req.params.id);
    if (seatId === null) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_SEAT_ID", message: "Seat ID must be an integer between 1 and 48." }
      });
    }

    const userId = typeof req.body?.userId === 'string' && req.body.userId.trim()
      ? req.body.userId.trim().slice(0, 64)
      : null;

    const result = await productionBookingService.releaseSeatManual(seatId, userId);
    if (!result.success) {
      const status = result.reason === 'NOT_OWNER' ? 403 : 409;
      return res.status(status).json({
        success: false,
        error: { code: result.reason, message: `Seat cannot be released: ${result.reason}` }
      });
    }

    return res.json({
      success: true,
      data: result,
      message: `Seat ${result.seatNumber} released back to available.`
    });
  } catch (err) {
    next(err);
  }
};

exports.confirmBooking = async (req, res, next) => {
  try {
    const seatIds = req.body?.seatIds;
    const userId = typeof req.body?.userId === 'string' && req.body.userId.trim()
      ? req.body.userId.trim().slice(0, 64)
      : `user_web_${Date.now()}`;

    if (!Array.isArray(seatIds) || seatIds.length === 0 || seatIds.length > 48) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_SEAT_IDS", message: "Provide between 1 and 48 seat IDs to confirm." }
      });
    }

    const allValidIds = seatIds.every(id => Number.isInteger(Number(id)) && Number(id) >= 1 && Number(id) <= 48);
    if (!allValidIds) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_SEAT_ID", message: "All seat IDs must be integers between 1 and 48." }
      });
    }

    const result = await productionBookingService.confirmHeldSeats(seatIds, userId);
    if (!result.success) {
      return res.status(409).json({
        success: false,
        error: { code: result.reason, message: `Booking confirmation failed: ${result.reason}` }
      });
    }

    return res.status(201).json({
      success: true,
      data: result,
      message: `Confirmed booking ${result.bookingReference} for ${result.seats.join(', ')}.`
    });
  } catch (err) {
    next(err);
  }
};

exports.resetAll = async (req, res, next) => {
  try {
    await db.resetAllSeatsAsync();
    const metrics = await db.getMetricsAsync();
    return res.json({
      success: true,
      message: "All 48 stadium seats reset to AVAILABLE. Bookings cleared.",
      metrics
    });
  } catch (err) {
    next(err);
  }
};
