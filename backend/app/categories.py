"""Categories: full CRUD plus a nested tree endpoint.

Categories form a self-referential tree. The tree endpoint returns root
categories with their children nested (Pydantic serializes the `children`
relationship recursively).
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db

router = APIRouter(prefix="/categories", tags=["categories"])


def _get_or_404(db: Session, category_id: int) -> models.Category:
    obj = db.get(models.Category, category_id)
    if obj is None:
        raise HTTPException(status_code=404, detail="category not found")
    return obj


@router.get("", response_model=list[schemas.CategoryRead])
def list_categories(db: Session = Depends(get_db)):
    stmt = select(models.Category).order_by(models.Category.name)
    return db.execute(stmt).scalars().all()


@router.get("/tree", response_model=list[schemas.CategoryTreeNode])
def category_tree(db: Session = Depends(get_db)):
    stmt = (
        select(models.Category)
        .where(models.Category.parent_id.is_(None))
        .order_by(models.Category.name)
    )
    return db.execute(stmt).scalars().all()


@router.get("/{category_id}", response_model=schemas.CategoryRead)
def get_category(category_id: int, db: Session = Depends(get_db)):
    return _get_or_404(db, category_id)


@router.post("", response_model=schemas.CategoryRead, status_code=201)
def create_category(payload: schemas.CategoryCreate, db: Session = Depends(get_db)):
    if payload.parent_id is not None and db.get(models.Category, payload.parent_id) is None:
        raise HTTPException(status_code=400, detail="parent category not found")
    data = payload.model_dump()
    data["fields"] = [f for f in data.get("fields", [])]
    obj = models.Category(**data)
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.patch("/{category_id}", response_model=schemas.CategoryRead)
def update_category(
    category_id: int, payload: schemas.CategoryUpdate, db: Session = Depends(get_db)
):
    obj = _get_or_404(db, category_id)
    data = payload.model_dump(exclude_unset=True)
    if data.get("parent_id") == category_id:
        raise HTTPException(status_code=400, detail="category cannot be its own parent")
    for key, value in data.items():
        setattr(obj, key, value)
    db.commit()
    db.refresh(obj)
    return obj


@router.delete("/{category_id}", status_code=204)
def delete_category(category_id: int, db: Session = Depends(get_db)):
    obj = _get_or_404(db, category_id)
    db.delete(obj)  # children + entries cascade
    db.commit()
