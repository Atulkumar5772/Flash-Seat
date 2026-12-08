/**
 * AnalyticsController: Serves SQL Analytics & EXPLAIN ANALYZE Benchmarks
 */

const analyticsService = require('../services/analyticsService');

exports.getAnalytics = async (req, res, next) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    const data = await analyticsService.getAnalytics();
    return res.json({
      success: true,
      data,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    next(err);
  }
};

exports.getExplainBenchmark = (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  return res.json({
    success: true,
    data: analyticsService.runExplainBenchmark(),
    timestamp: new Date().toISOString()
  });
};
