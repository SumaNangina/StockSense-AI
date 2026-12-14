"""User preferences endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models.db_models import UserSettings
from backend.models.schemas import UserSettingsSchema, UserSettingsUpdate

router = APIRouter(prefix="/api/settings", tags=["Settings"])


def _get_or_create_settings(db: Session) -> UserSettings:
    row = db.get(UserSettings, 1)
    if row is None:
        row = UserSettings(id=1)
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


@router.get("", response_model=UserSettingsSchema)
def get_settings(db: Session = Depends(get_db)) -> UserSettingsSchema:
    row = _get_or_create_settings(db)
    return UserSettingsSchema.model_validate(row, from_attributes=True)


@router.put("", response_model=UserSettingsSchema)
def update_settings(
    payload: UserSettingsUpdate, db: Session = Depends(get_db)
) -> UserSettingsSchema:
    row = _get_or_create_settings(db)
    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(row, field, value)
    db.commit()
    db.refresh(row)
    return UserSettingsSchema.model_validate(row, from_attributes=True)
