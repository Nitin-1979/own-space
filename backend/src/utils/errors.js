'use strict'

// An HTTP error carrying a status code and a message. The message is returned
// to the client as `{ detail }` to match what the frontend expects.
class HttpError extends Error {
  constructor(status, detail) {
    super(detail)
    this.name = 'HttpError'
    this.status = status
    this.detail = detail
  }
}

// Wrap an async route handler so rejected promises reach the error middleware.
const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next)

// Central error handler: shapes every error as { detail } with a status code.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  // Malformed JSON body from express.json().
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ detail: 'invalid JSON body' })
  }
  const status = err.status || 500
  const detail = err.detail || err.message || 'Internal Server Error'
  if (status >= 500) console.error(err)
  res.status(status).json({ detail })
}

module.exports = { HttpError, asyncHandler, errorHandler }
