/**
 * BookingController: Seats inspection, manual hold, and matrix reset
 */

const db = require('../config/db');
const productionBookingService = require('../services/productionBookingService');

exports.getSeats = (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  return res.json({
    success: true,
    data: {
      event: db.event,
      seats: db.getSeats(),
      metrics: db.getMetrics()
    },
    timestamp: new Date().toISOString()
  });
};

exports.holdSeatManual = async (req, res) => {
  const { id } = req.params;
  const userId = req.body?.userId || `user_web_${Date.now()}`;

  if (!id || isNaN(id)) {
    return res.status(400).json({
      success: false,
      error: { code: "INVALID_SEAT_ID", message: "Seat ID must be a valid integer." }
    });
  }

  const result = await productionBookingService.holdSeatManual(id, userId);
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
};

exports.releaseSeatManual = async (req, res) => {
  const { id } = req.params;
  if (!id || isNaN(id)) {
    return res.status(400).json({
      success: false,
      error: { code: "INVALID_SEAT_ID", message: "Seat ID must be a valid integer." }
    });
  }

  const result = await productionBookingService.releaseSeatManual(id);
  if (!result.success) {
    return res.status(409).json({
      success: false,
      error: { code: result.reason, message: `Seat cannot be released: ${result.reason}` }
    });
  }

  return res.json({
    success: true,
    data: result,
    message: `Seat ${result.seatNumber} released back to available.`
  });
};

exports.confirmBooking = async (req, res) => {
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
};

exports.resetAll = (req, res) => {
  db.resetAllSeats();
  return res.json({
    success: true,
    message: "All 48 stadium seats reset to AVAILABLE. Bookings cleared.",
    metrics: db.getMetrics()
  });
};
