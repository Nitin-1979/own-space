'use strict'

const service = require('../services/categoryService')
const { asyncHandler } = require('../utils/errors')

exports.list = asyncHandler(async (req, res) => {
  res.json(await service.list())
})

exports.tree = asyncHandler(async (req, res) => {
  res.json(await service.tree())
})

exports.get = asyncHandler(async (req, res) => {
  res.json(await service.getOr404(Number(req.params.id)))
})

exports.create = asyncHandler(async (req, res) => {
  res.status(201).json(await service.create(req.body))
})

exports.update = asyncHandler(async (req, res) => {
  res.json(await service.update(Number(req.params.id), req.body))
})

exports.remove = asyncHandler(async (req, res) => {
  await service.remove(Number(req.params.id))
  res.status(204).end()
})
