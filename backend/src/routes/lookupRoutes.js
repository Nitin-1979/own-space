'use strict'

const express = require('express')
const controller = require('../controllers/lookupController')

const router = express.Router()

router.get('/', controller.lookup)

module.exports = router
