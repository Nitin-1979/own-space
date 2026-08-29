# own space

My personal life dashboard — one place for everything about me. Instead of
fixed modules, **you build your own structure**: a tree of categories, each with
its own custom fields, holding entries.

**Stack:** FastAPI + SQLAlchemy (Python) · React + Vite + TypeScript · PostgreSQL

## Core concepts

- **Categories (a tree)** — create any category ("Spending", "Journal", "Gym",
  "Movies"…) and nest sub-categories as deep as you like (e.g.
  `Spending › Food › Groceries`). Each category can have a **symbol/icon** and a
  color.
- **Custom fields per category** — every category defines what its entries
  record: fields of type `text`, `textarea`, `number`, `date`, `select`,
  `checkbox`, `rating` (click-to-set ★ stars) or `color` (a color swatch).
  Marked `required` where you want.
- **"Act like" behavior templates** — set a category to *act like* one of many
  ready-made templates. Picking one seeds a starter set of fields (still fully
  editable) and changes how entries render and behave. Behaviors detect fields
  by type, so renaming fields won't break them. Templates:
  - **Todo** / **Goals** — checklist with tick-to-complete (done items sink).
  - **Tracker** / **Gym progress** — a number over time with a trend chart + stats.
  - **Money tracking** — income/expense ledger with Net/Income/Expense/This-month
    totals, a by-month bar chart (green income, red expense), and a **running
    balance** column.
  - **Habit** — daily check-ins with a current 🔥 streak, days-done count, and a
    GitHub-style **year heatmap**.
  - **Books** / **Movies / Watchlist** / **Music** — a collection of cards with a
    status filter and a click-to-set ★ **star rating**.
  - **Journal** / **Daily input** / **Right & Wrong** — a timeline of dated,
    free-text cards.
  - **Plain** — a simple table (you define everything).
- **Entries** — rows inside a category. Values are stored as JSON keyed by your
  field keys, so each category can look completely different.
- **Tags** — attach free-form tags to any entry (regardless of its category's
  template). Each category page shows a **tag filter bar**; click a tag to show
  only entries with it. Tags appear as chips in every view.
- **Symbols via the free Iconify API** — search thousands of icons
  (`https://api.iconify.design`) when picking a category's symbol, or just type
  an emoji. No API key required.
- **Password-protected categories** — tick "password-protect" when creating a
  category (or "Protect" an existing one) and set a password. The password is
  **never stored or sent to the server**: the browser derives an AES-GCM key
  from it (PBKDF2), encrypts the `textarea` (free-text) values of that
  category's entries, and stores only a random `kdf_salt` and a `key_check`
  verifier. Locked entries show 🔒 until you **Unlock** with the password (held
  in memory for the session only); **Lock** re-hides them. Numeric/date/select
  fields stay clear so analytics keep working. **If you forget the password,
  those entries are unrecoverable — by design.**
- **Analytics** — pick a category, optionally include its sub-categories, then
  group its entries by a field (select/text, or a date bucketed by month) or by
  sub-category; choose a metric (count / sum / average of a numeric field) and a
  chart type (bar / line / pie).

## API

| Endpoint | What |
| --- | --- |
| `GET/POST /api/categories` | list / create categories (name, parent_id, icon, color, fields, encryption meta) |
| `GET /api/categories/tree` | nested category tree |
| `GET/PATCH/DELETE /api/categories/{id}` | read / update / delete (cascades to children + entries) |
| `GET /api/entries?category_id=&descendants=` | list entries (optionally include sub-categories) |
| `POST/PATCH/DELETE /api/entries[/{id}]` | create / update / delete an entry |

## Project layout

```
own-space/
├── docker-compose.yml     # Postgres (port 5433) — optional
├── backend/               # FastAPI app
│   └── app/
│       ├── config.py      # env-driven settings
│       ├── database.py    # engine, Base, get_db
│       ├── models.py      # Category (tree + fields JSON) + Entry (data JSON)
│       ├── schemas.py     # Pydantic schemas
│       ├── categories.py  # categories CRUD + tree
│       ├── entries.py     # entries CRUD (+ descendants)
│       └── main.py        # app entrypoint
└── frontend/              # React + Vite + TS
    └── src/
        ├── api.ts             # typed API client (categories + entries)
        ├── crypto.ts          # PBKDF2 + AES-GCM (client-side locking)
        ├── lock.ts            # (re)encrypt/decrypt a category's entries
        ├── components/        # Layout, CategoryForm, IconPicker, Icon, KeyVault
        └── pages/             # Dashboard, CategoryPage, Analytics
```

## Running locally

### 1. Database

```bash
# Option A: Docker (Postgres on port 5433) — set backend/.env to use 5433
docker compose up -d

# Option B: local Postgres on port 5432 (role/db own_space / own_space)
```

### 2. Backend

```bash
cd backend
uv sync
uv run uvicorn app.main:app --reload --port 8000
# API docs: http://localhost:8000/docs
```

Tables are created on startup. Legacy tables from the old "fixed modules"
design are dropped automatically.

### 3. Frontend

```bash
cd frontend
npm install
npm run dev
# open http://localhost:5173  (/api is proxied to :8000)
```

## Notes

- Single-user, local-first. **No auth yet** — do not expose the API to the
  network as-is. Add authentication before deploying anywhere shared.
- Schema is created via `create_all` on startup; switch to Alembic if you need
  to evolve existing tables without dropping them.
- Password-protection encrypts only free-text (`textarea`) fields; it protects
  data at rest in Postgres, but the app itself has no login.
