"""FastAPI application entrypoint for own-space."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.categories import router as categories_router
from app.config import settings
from app.database import Base, engine
from app.entries import router as entries_router

# Tables from the previous "fixed modules" design, now removed. Dropped on
# startup so the schema reflects the category-tree model. (Kept idempotent.)
_LEGACY_TABLES = [
    "thoughts", "spending", "todos", "plans", "gym_workouts", "gym_lifts",
    "food_logs", "rights_wrongs", "movies", "songs",
]


def _drop_legacy_tables() -> None:
    with engine.begin() as conn:
        for t in _LEGACY_TABLES:
            conn.execute(text(f'DROP TABLE IF EXISTS "{t}" CASCADE'))


def _ensure_category_columns() -> None:
    # For pre-existing `categories` tables: add the new icon/fields columns.
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE categories ADD COLUMN IF NOT EXISTS icon VARCHAR(100)"))
        conn.execute(text("ALTER TABLE categories ADD COLUMN IF NOT EXISTS act_like VARCHAR(30)"))
        conn.execute(
            text("ALTER TABLE categories ADD COLUMN IF NOT EXISTS fields JSONB NOT NULL DEFAULT '[]'")
        )
        conn.execute(
            text("ALTER TABLE entries ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'")
        )


_drop_legacy_tables()
Base.metadata.create_all(bind=engine)
_ensure_category_columns()

app = FastAPI(title="own-space", version="0.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(categories_router, prefix="/api")
app.include_router(entries_router, prefix="/api")


@app.get("/api/health")
def health():
    return {"status": "ok"}
