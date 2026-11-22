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

exports.resetAll = (req, res) => {
  db.resetAllSeats();
  return res.json({
    success: true,
    message: "All 48 stadium seats reset to AVAILABLE. Bookings cleared.",
    metrics: db.getMetrics()
  });
};
