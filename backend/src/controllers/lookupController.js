'use strict'

const service = require('../services/lookupService')
const { asyncHandler } = require('../utils/errors')

exports.lookup = asyncHandler(async (req, res) => {
  res.json(await service.search(req.query.provider, req.query.q))
})
