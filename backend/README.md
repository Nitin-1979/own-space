# own-space backend (Node.js / Express)

The own-space backend: Node.js + Express with a PostgreSQL store, serving the
JSON API consumed by the React frontend.

## Architecture

Strict **routes → controllers → services** layering. **All business logic and
database access live in the service files**; controllers are thin (parse the
request, call a service, send the response); routes only wire paths to
controllers.

```
backend-node/
├── src/
│   ├── server.js               # app entrypoint: express, CORS, mount /api, init DB, listen
│   ├── config.js               # env-driven settings
│   ├── db.js                   # pg Pool + initDb() (create tables, drop legacy, ensure columns)
│   ├── routes/
│   │   ├── index.js            # mounts /categories, /entries, /lookup + GET /health
│   │   ├── categoryRoutes.js
│   │   ├── entryRoutes.js
│   │   └── lookupRoutes.js
│   ├── controllers/            # thin request/response handlers
│   │   ├── categoryController.js
│   │   ├── entryController.js
│   │   └── lookupController.js
│   ├── services/               # ALL logic lives here
│   │   ├── categoryService.js  # CRUD + nested tree + validation
│   │   ├── entryService.js     # CRUD + descendants subtree
│   │   └── lookupService.js    # Open Library / TVmaze / OMDb, normalized
│   └── utils/
│       └── errors.js           # HttpError + asyncHandler + error middleware
├── .env.example
└── package.json
```

## API

All endpoints are under `/api`:

| Endpoint | What |
| --- | --- |
| `GET/POST /api/categories` | list / create categories |
| `GET /api/categories/tree` | nested category tree |
| `GET/PATCH/DELETE /api/categories/:id` | read / update / delete (cascades) |
| `GET /api/entries?category_id=&descendants=` | list entries (optionally include sub-categories) |
| `POST/PATCH/DELETE /api/entries[/:id]` | create / update / delete an entry |
| `GET /api/lookup?provider=books\|tv\|movies&q=` | external metadata search |
| `GET /api/health` | health check |

Errors are returned as `{ "detail": "..." }` with an appropriate status code,
matching what the frontend expects.

## Running

Requires Node.js ≥ 18 (for the built-in `fetch`) and a reachable PostgreSQL.

```bash
cd backend-node
cp .env.example .env      # then edit DATABASE_URL / OMDB_API_KEY
npm install
npm run dev               # or: npm start
# → http://localhost:8000  (Vite proxies /api here)
```

### Environment

| Var | Default | Notes |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://own_space:own_space@localhost:5433/own_space` | Any `+driver` suffix (e.g. `postgresql+psycopg://…`) is stripped automatically. |
| `CORS_ORIGINS` | `*` | Comma-separated list, or `*`. |
| `PORT` | `8000` | |
| `OMDB_API_KEY` | _(empty)_ | Free key from omdbapi.com for movie look-up. |

Tables are created on startup; legacy tables from the old "fixed modules"
design are dropped automatically.

> **Security warning:** the API has no authentication and the default CORS is
> wildcard. Use only on a trusted local network.
