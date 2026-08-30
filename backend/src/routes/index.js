'use strict'

const express = require('express')

const router = express.Router()

router.use('/categories', require('./categoryRoutes'))
router.use('/entries', require('./entryRoutes'))
router.use('/lookup', require('./lookupRoutes'))

router.get('/health', (req, res) => res.json({ status: 'ok' }))

module.exports = router
