"""Entries: rows that live inside a category, storing values as JSON.

Listing supports an optional `descendants` flag to include entries from all
sub-categories of the given category (useful for analytics / roll-ups).
"""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db

router = APIRouter(prefix="/entries", tags=["entries"])


def _descendant_ids(db: Session, root_id: int) -> list[int]:
    """All category ids in the subtree rooted at root_id (inclusive)."""
    ids = [root_id]
    frontier = [root_id]
    while frontier:
        rows = db.execute(
            select(models.Category.id).where(models.Category.parent_id.in_(frontier))
        ).scalars().all()
        rows = [r for r in rows if r not in ids]
        ids.extend(rows)
        frontier = rows
    return ids


@router.get("", response_model=list[schemas.EntryRead])
def list_entries(
    category_id: int | None = None,
    descendants: bool = Query(False),
    db: Session = Depends(get_db),
):
    stmt = select(models.Entry)
    if category_id is not None:
        if descendants:
            stmt = stmt.where(models.Entry.category_id.in_(_descendant_ids(db, category_id)))
        else:
            stmt = stmt.where(models.Entry.category_id == category_id)
    stmt = stmt.order_by(models.Entry.created_at.desc())
    return db.execute(stmt).scalars().all()


@router.get("/{entry_id}", response_model=schemas.EntryRead)
def get_entry(entry_id: int, db: Session = Depends(get_db)):
    obj = db.get(models.Entry, entry_id)
    if obj is None:
        raise HTTPException(status_code=404, detail="entry not found")
    return obj


@router.post("", response_model=schemas.EntryRead, status_code=201)
def create_entry(payload: schemas.EntryCreate, db: Session = Depends(get_db)):
    if db.get(models.Category, payload.category_id) is None:
        raise HTTPException(status_code=400, detail="category not found")
    obj = models.Entry(category_id=payload.category_id, data=payload.data, tags=payload.tags)
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.patch("/{entry_id}", response_model=schemas.EntryRead)
def update_entry(
    entry_id: int, payload: schemas.EntryUpdate, db: Session = Depends(get_db)
):
    obj = db.get(models.Entry, entry_id)
    if obj is None:
        raise HTTPException(status_code=404, detail="entry not found")
    data = payload.model_dump(exclude_unset=True)
    if "category_id" in data and db.get(models.Category, data["category_id"]) is None:
        raise HTTPException(status_code=400, detail="category not found")
    for key, value in data.items():
        setattr(obj, key, value)
    db.commit()
    db.refresh(obj)
    return obj


@router.delete("/{entry_id}", status_code=204)
def delete_entry(entry_id: int, db: Session = Depends(get_db)):
    obj = db.get(models.Entry, entry_id)
    if obj is None:
        raise HTTPException(status_code=404, detail="entry not found")
    db.delete(obj)
    db.commit()
