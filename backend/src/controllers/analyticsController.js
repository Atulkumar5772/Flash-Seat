/**
 * AnalyticsController: Serves SQL Analytics & EXPLAIN ANALYZE Benchmarks
 */

const analyticsService = require('../services/analyticsService');

exports.getAnalytics = (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  return res.json({
    success: true,
    data: analyticsService.getAnalytics(),
    timestamp: new Date().toISOString()
  });
};

exports.getExplainBenchmark = (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  return res.json({
    success: true,
    data: analyticsService.runExplainBenchmark(),
    timestamp: new Date().toISOString()
  });
};
