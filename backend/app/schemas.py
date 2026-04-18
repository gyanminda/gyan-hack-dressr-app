from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


Gender = Literal["male", "female", "non_binary", "unknown"]
AgeBracket = Literal["child", "teen", "young_adult", "adult", "mature"]
SkinTone = Literal["fair", "medium", "tan", "dark"]
BodyType = Literal["slim", "average", "athletic", "plus"]
HairStyle = Literal["short", "medium", "long", "bald"]

Event = Literal[
    "wedding", "reception", "office", "traditional", "festival", "party", "date", "casual"
]
Style = Literal["traditional", "modern", "fusion"]
FeedFilter = Literal[
    "trending", "wedding", "reception", "office", "traditional", "festival", "party", "date", "casual"
]


class HealthResponse(BaseModel):
    status: str = "ok"
    version: str = "1.0.0"


class UploadURLRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=128)
    content_type: str = Field(pattern=r"^image/(jpeg|png|webp)$")

    @field_validator("filename")
    @classmethod
    def _sanitize_filename(cls, v: str) -> str:
        # Reject path traversal, null bytes, or anything that doesn't look
        # like a simple image filename. Backend generates the actual object
        # path — this is defence in depth.
        if "/" in v or "\\" in v or "\0" in v or v.startswith("."):
            raise ValueError("invalid filename")
        return v


class UploadURLResponse(BaseModel):
    upload_url: str
    public_url: str
    expires_in: int


class UserAttributes(BaseModel):
    gender: Gender
    age_bracket: AgeBracket
    skin_tone: SkinTone
    body_type: BodyType | None = None
    hair_style: HairStyle | None = None
    confidence: float | None = None


def _validate_our_gcs_url(url: str) -> str:
    # Reject any photo_url that isn't under our GCS bucket. Prevents
    # callers from pointing Gemini at an arbitrary URL (SSRF / abuse).
    from app.config import get_settings

    bucket = get_settings().gcs_bucket
    if not bucket:
        # In dev without a bucket configured we don't enforce; in prod the
        # startup guard already requires GCS_BUCKET.
        return url

    prefix = f"https://storage.googleapis.com/{bucket}/"
    if not url.startswith(prefix):
        raise ValueError(
            "photo_url must be a signed/public URL in the Dressr bucket"
        )
    return url


class AnalyzeUserRequest(BaseModel):
    photo_url: str

    @field_validator("photo_url")
    @classmethod
    def _in_bucket(cls, v: str) -> str:
        return _validate_our_gcs_url(v)


class AnalyzeUserResponse(UserAttributes):
    pass


class GenerateOutfitsRequest(BaseModel):
    photo_url: str
    user_attributes: UserAttributes
    event: Event
    style: Style
    count: int = Field(default=3, ge=1, le=3)

    @field_validator("photo_url")
    @classmethod
    def _in_bucket(cls, v: str) -> str:
        return _validate_our_gcs_url(v)


class OutfitDetails(BaseModel):
    apparel: str
    jewelry: str
    footwear: str
    accessories: str
    setting: str | None = None


class OutfitSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    image_url: str
    title: str
    description: str | None = None
    tags: list[str] = []
    outfit_details: dict = {}


class GenerateOutfitsResponse(BaseModel):
    request_id: str
    outfits: list[OutfitSummary]


class OutfitFull(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    image_url: str
    title: str
    description: str | None = None
    tags: list[str] = []
    outfit_details: dict = {}
    event: str
    style: str
    created_at: datetime
    is_saved: bool = False
    is_curated: bool = False
    creator_handle: str | None = None


class OutfitListResponse(BaseModel):
    outfits: list[OutfitFull]
    next_cursor: str | None = None


class SaveOutfitRequest(BaseModel):
    outfit_id: str


class SaveOutfitResponse(BaseModel):
    success: bool = True
    saved_at: datetime


class SimpleSuccess(BaseModel):
    success: bool = True


# ---------- /v1/me (account + consent + export + delete) ----------

from datetime import date as _date  # noqa: E402


class ConsentGiveRequest(BaseModel):
    consent_version: str = Field(min_length=1, max_length=16)
    date_of_birth: _date | None = None

    @field_validator("consent_version")
    @classmethod
    def _version_shape(cls, v: str) -> str:
        # Accept semver-ish strings (1.0, 2025-01, v3, etc.) — tightened
        # later when we ship a real versioned privacy policy.
        if any(c in v for c in " \t\n"):
            raise ValueError("consent_version must not contain whitespace")
        return v


class ConsentStatus(BaseModel):
    given: bool
    consented_at: datetime | None = None
    consent_version: str | None = None
    revoked_at: datetime | None = None
    date_of_birth: _date | None = None
    parental_consent_required: bool = False
    parental_consent_verified: bool = False


class MeResponse(BaseModel):
    uid: str
    email: str | None = None
    name: str | None = None
    avatar_url: str | None = None
    consent: ConsentStatus
    account_state: Literal["active", "pending_deletion"] = "active"
    scheduled_deletion_at: datetime | None = None


class SetAvatarRequest(BaseModel):
    # Must be a GCS URL under our bucket — same validation as the
    # photo_url used for generation, so the avatar can't point at a
    # third-party host we don't control.
    photo_url: str

    @field_validator("photo_url")
    @classmethod
    def _our_bucket(cls, v: str) -> str:
        return _validate_our_gcs_url(v)


class ExportOutfit(BaseModel):
    id: str
    title: str
    description: str | None = None
    tags: list[str] = []
    outfit_details: dict = {}
    event: str
    style: str
    image_url: str
    signed_image_url: str | None = None
    created_at: datetime


class MeExportResponse(BaseModel):
    uid: str
    exported_at: datetime
    consent: ConsentStatus
    outfits: list[ExportOutfit]
    saved_outfit_ids: list[str]


class DeleteAccountRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=64)


class DeleteAccountResponse(BaseModel):
    success: bool = True
    scheduled_for: datetime
    grace_days: int


class ParentalVerificationStartRequest(BaseModel):
    parent_email: str = Field(min_length=5, max_length=254)

    @field_validator("parent_email")
    @classmethod
    def _valid_email(cls, v: str) -> str:
        from app.parental import is_valid_email

        if not is_valid_email(v):
            raise ValueError("parent_email is not a valid email address")
        return v.strip().lower()


class ParentalVerificationStartResponse(BaseModel):
    success: bool = True
    parent_email: str
    expires_at: datetime


class ParentalVerificationCompleteResponse(BaseModel):
    success: bool = True
    user_id: str


ChatRole = Literal["user", "assistant"]


class ChatMessage(BaseModel):
    role: ChatRole
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    # Full running thread, user holds state client-side. Cap at 40
    # turns to bound prompt size + Gemini cost; older messages must
    # be trimmed client-side before send.
    messages: list[ChatMessage] = Field(min_length=1, max_length=40)

    @field_validator("messages")
    @classmethod
    def _last_is_user(cls, v: list[ChatMessage]) -> list[ChatMessage]:
        if v[-1].role != "user":
            raise ValueError("last message must be from 'user'")
        return v


class ChatResponse(BaseModel):
    reply: str
