'use strict'

const service = require('../services/entryService')
const { asyncHandler } = require('../utils/errors')

exports.list = asyncHandler(async (req, res) => {
  const { category_id, descendants } = req.query
  const categoryId =
    category_id !== undefined && category_id !== '' ? Number(category_id) : null
  res.json(
    await service.list({
      categoryId: Number.isNaN(categoryId) ? null : categoryId,
      descendants: descendants === 'true' || descendants === '1',
    }),
  )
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
