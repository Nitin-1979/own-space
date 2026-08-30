'use strict'

const express = require('express')
const controller = require('../controllers/categoryController')

const router = express.Router()

router.get('/', controller.list)
router.get('/tree', controller.tree) // must precede "/:id"
router.get('/:id', controller.get)
router.post('/', controller.create)
router.patch('/:id', controller.update)
router.delete('/:id', controller.remove)

module.exports = router
