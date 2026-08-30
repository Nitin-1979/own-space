'use strict'

const express = require('express')
const cors = require('cors')

const config = require('./config')
const { initDb } = require('./db')
const apiRouter = require('./routes')
const { errorHandler } = require('./utils/errors')

const app = express()

// Larger limit so encrypted free-text blobs / bulk field defs fit comfortably.
app.use(express.json({ limit: '5mb' }))

// Permissive CORS for trusted local-network use. Wildcard origins cannot be
// combined with credentials, so credentials are disabled (the API has no
// cookie/session auth).
const wildcard = config.corsOriginList.includes('*')
app.use(
  cors({
    origin: wildcard ? '*' : config.corsOriginList,
    methods: '*',
    allowedHeaders: '*',
    credentials: false,
  }),
)

app.use('/api', apiRouter)

// 404 for unknown API paths.
app.use('/api', (req, res) => res.status(404).json({ detail: 'not found' }))

app.use(errorHandler)

async function start() {
  try {
    await initDb() // create tables, drop legacy, ensure columns
  } catch (err) {
    console.error('Failed to initialize the database:', err)
    process.exit(1)
  }
  app.listen(config.port, '0.0.0.0', () => {
    console.log(`own-space API listening on http://0.0.0.0:${config.port}`)
  })
}

start()

module.exports = app
