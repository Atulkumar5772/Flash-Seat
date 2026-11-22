/**
 * Global Error Handler: Preserves HTTP status codes and prevents sensitive data leaks
 */

module.exports = (err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: {
        code: "INVALID_JSON",
        message: "Malformed JSON payload in request."
      },
      timestamp: new Date().toISOString()
    });
  }

  if (err.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "Request payload exceeds allowable limit."
      },
      timestamp: new Date().toISOString()
    });
  }

  const status = err.status || err.statusCode || 500;
  if (status >= 500) {
    console.error("Internal Server Error:", err.message);
  }

  return res.status(status).json({
    success: false,
    error: {
      code: status >= 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR",
      message: status >= 500 ? "An unexpected server error occurred." : err.message
    },
    timestamp: new Date().toISOString()
  });
};
