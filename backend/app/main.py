# NOTE: do NOT add `from __future__ import annotations` here — slowapi
# wraps route functions with a generic signature and FastAPI needs the
# original param annotations to be *real* classes (not forward-ref
# strings) at decoration time. With `from __future__ import annotations`
# turned on, Pydantic can't resolve e.g. `req: UploadURLRequest` through
# the slowapi wrapper and the app fails to boot.

import asyncio
import logging
import os
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from slowapi.errors import RateLimitExceeded
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.auth import CurrentUser
from app.config import get_settings
from app.consent import (
    CURRENT_CONSENT_VERSION,
    ConsentedUser,
    MIN_AGE_WITH_PARENT,
    MIN_AGE_WITHOUT_PARENT,
    calculate_age,
    get_consent,
    get_pending_deletion,
    schedule_deletion_at,
    write_audit,
)
from app.db import dispose_db, get_session, init_db
from app.errors import (
    DressrError,
    ErrorCode,
    dressr_error_handler,
    http_exception_handler,
    unhandled_exception_handler,
    validation_exception_handler,
)
from app.gemini import (
    analyze_user as gemini_analyze_user,
    chat_reply,
    generate_outfit_descriptions,
    generate_outfit_image,
)
from app.logging_config import configure_logging
from app.middleware import RequestContextMiddleware
from app.mailer import get_mailer
from app.models import (
    Outfit,
    ParentalConsentRequest,
    PendingDeletion,
    SavedOutfit,
    UserConsent,
    UserProfile,
)
from app.parental import (
    expires_at as parental_expires_at,
    hash_token,
    new_token,
    render_email,
    verification_url,
)
from app.telemetry import init_sentry
from app.ratelimit import (
    ANALYZE_LIMIT,
    CHAT_LIMIT,
    GENERATE_LIMIT,
    UPLOAD_LIMIT,
    limiter,
)
from app.schemas import (
    AnalyzeUserRequest,
    AnalyzeUserResponse,
    ChatRequest,
    ChatResponse,
    ConsentGiveRequest,
    ConsentStatus,
    DeleteAccountRequest,
    DeleteAccountResponse,
    ExportOutfit,
    GenerateOutfitsRequest,
    GenerateOutfitsResponse,
    HealthResponse,
    MeExportResponse,
    MeResponse,
    OutfitFull,
    OutfitListResponse,
    OutfitSummary,
    ParentalVerificationCompleteResponse,
    ParentalVerificationStartRequest,
    ParentalVerificationStartResponse,
    SaveOutfitRequest,
    SaveOutfitResponse,
    SetAvatarRequest,
    SimpleSuccess,
    UploadURLRequest,
    UploadURLResponse,
)
from app.storage import (
    build_generated_object_path,
    build_upload_object_path,
    generate_upload_signed_url,
    public_url,
    sign_url_for_display,
    upload_bytes,
)

log = logging.getLogger(__name__)

Session = Annotated[AsyncSession, Depends(get_session)]


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_settings()
    configure_logging()
    init_sentry()
    settings.assert_prod_safe()

    # Surface GOOGLE_APPLICATION_CREDENTIALS into the process env so
    # google-cloud-storage and firebase-admin pick it up. Pydantic
    # settings loads .env into the Settings object, not os.environ.
    if settings.google_application_credentials and not os.environ.get(
        "GOOGLE_APPLICATION_CREDENTIALS"
    ):
        os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = (
            settings.google_application_credentials
        )

    if settings.database_url:
        if settings.is_dev:
            # Local bootstrap convenience — prod uses Alembic on deploy.
            try:
                await init_db()
                log.info("database initialized (dev create_all)")
            except Exception:
                log.exception("database init failed")
        else:
            log.info("skipping create_all in non-dev; migrations run on deploy")
    else:
        log.warning("DATABASE_URL not set — DB endpoints will error at call time")

    yield
    await dispose_db()


async def _rate_limit_handler(request: Request, exc: RateLimitExceeded):  # noqa: ARG001
    from fastapi.responses import JSONResponse

    from app.errors import ErrorCode, error_body

    return JSONResponse(
        status_code=429,
        content=error_body(
            ErrorCode.RATE_LIMIT, f"Too many requests: {exc.detail}"
        ),
    )


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Dressr API", version=settings.app_version, lifespan=lifespan
    )

    # Wire slowapi: limiter instance on app.state, exception handler, and
    # the ASGI middleware that injects X-RateLimit-* + Retry-After headers.
    from slowapi.middleware import SlowAPIMiddleware

    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_handler)
    app.add_middleware(SlowAPIMiddleware)

    # Middleware order: request-id outermost so every log + error handler
    # sees the id even when slowapi bails early.
    app.add_middleware(RequestContextMiddleware)

    origins = settings.cors_origin_list
    if origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=origins,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
            expose_headers=["X-Request-ID", "Retry-After"],
        )

    app.add_exception_handler(DressrError, dressr_error_handler)
    app.add_exception_handler(StarletteHTTPException, http_exception_handler)
    app.add_exception_handler(RequestValidationError, validation_exception_handler)
    app.add_exception_handler(Exception, unhandled_exception_handler)

    # Root health check (no version prefix — Cloud Run + uptime probes).
    @app.get("/health", response_model=HealthResponse, tags=["health"])
    async def root_health() -> HealthResponse:
        return HealthResponse(version=settings.app_version)

    from app.routes_public import public_router

    app.include_router(v1_router, prefix="/v1")
    app.include_router(public_router, prefix="/v1")
    return app


# ---------- v1 routes ----------

v1_router = APIRouter(tags=["v1"])


def _new_outfit_id() -> str:
    return f"outfit_{uuid.uuid4().hex[:12]}"


def _outfit_to_full(o: Outfit, is_saved: bool = False) -> OutfitFull:
    return OutfitFull(
        id=o.id,
        # Bucket-hosted images aren't publicly readable; sign a
        # short-lived GET URL so <Image> on the client can display it.
        # Curated external URLs pass through unchanged.
        image_url=sign_url_for_display(o.image_url),
        title=o.title,
        description=o.description,
        tags=list(o.tags or []),
        outfit_details=dict(o.outfit_details or {}),
        event=o.event,
        style=o.style,
        created_at=o.created_at,
        is_saved=is_saved,
        is_curated=o.is_curated,
        creator_handle=o.creator_handle,
    )


@v1_router.get("/health", response_model=HealthResponse)
async def v1_health() -> HealthResponse:
    return HealthResponse(version=get_settings().app_version)


@v1_router.post("/upload-url", response_model=UploadURLResponse)
@limiter.limit(UPLOAD_LIMIT)
async def upload_url(
    request: Request,
    response: Response,
    req: UploadURLRequest,
    user: CurrentUser,
) -> UploadURLResponse:
    object_path = build_upload_object_path(user.uid, req.filename)
    url, ttl = generate_upload_signed_url(object_path, req.content_type)
    return UploadURLResponse(
        upload_url=url,
        public_url=public_url(object_path),
        expires_in=ttl,
    )


@v1_router.post("/analyze-user", response_model=AnalyzeUserResponse)
@limiter.limit(ANALYZE_LIMIT)
async def analyze_user_endpoint(
    request: Request,
    response: Response,
    req: AnalyzeUserRequest,
    user: CurrentUser,
    _consent: ConsentedUser,
) -> AnalyzeUserResponse:
    data = await gemini_analyze_user(req.photo_url)
    try:
        return AnalyzeUserResponse(**data)
    except (TypeError, ValueError) as e:
        raise DressrError(
            ErrorCode.GENERATION_FAILED,
            f"Analysis returned malformed attributes: {e}",
            500,
        )


@v1_router.post("/generate-outfits", response_model=GenerateOutfitsResponse)
@limiter.limit(GENERATE_LIMIT)
async def generate_outfits(
    request: Request,
    response: Response,
    req: GenerateOutfitsRequest,
    user: CurrentUser,
    session: Session,
    _consent: ConsentedUser,
) -> GenerateOutfitsResponse:
    attrs = req.user_attributes

    descriptions = await generate_outfit_descriptions(
        gender=attrs.gender,
        age_bracket=attrs.age_bracket,
        skin_tone=attrs.skin_tone,
        body_type=attrs.body_type,
        event=req.event,
        style=req.style,
        count=req.count,
    )

    async def _one(desc: dict) -> Outfit:
        outfit_id = _new_outfit_id()
        details = desc.get("outfit_details", {}) or {}
        img_bytes = await generate_outfit_image(
            photo_url=req.photo_url, outfit_details=details
        )
        object_path = build_generated_object_path(user.uid, outfit_id)
        image_url = await asyncio.to_thread(
            upload_bytes, object_path, img_bytes, "image/jpeg"
        )
        return Outfit(
            id=outfit_id,
            is_curated=False,
            user_id=user.uid,
            image_url=image_url,
            source_photo_url=req.photo_url,
            title=desc.get("title", "Untitled look"),
            description=desc.get("description"),
            tags=list(desc.get("tags") or []),
            outfit_details=details,
            event=req.event,
            style=req.style,
            user_attributes=attrs.model_dump(),
        )

    outfits = await asyncio.gather(*[_one(d) for d in descriptions])
    session.add_all(outfits)
    await session.commit()
    for o in outfits:
        await session.refresh(o)

    # Auto-save every generated outfit so it persists past the
    # retention sweep and shows up in the user's Home feed. The
    # heart icon in the UI stays as a favourite toggle (currently
    # just the save/unsave control) — if we later split favourites
    # from the auto-saved collection we'll add a `favorited` flag
    # without touching this code path.
    for o in outfits:
        session.add(SavedOutfit(user_id=user.uid, outfit_id=o.id))
    await session.commit()

    from app.middleware import current_request_id

    return GenerateOutfitsResponse(
        request_id=current_request_id(),
        outfits=[
            OutfitSummary(
                id=o.id,
                image_url=sign_url_for_display(o.image_url),
                title=o.title,
                description=o.description,
                tags=list(o.tags or []),
                outfit_details=dict(o.outfit_details or {}),
            )
            for o in outfits
        ],
    )


@v1_router.post("/chat", response_model=ChatResponse)
@limiter.limit(CHAT_LIMIT)
async def chat(
    request: Request,
    response: Response,
    req: ChatRequest,
    user: CurrentUser,
) -> ChatResponse:
    reply = await chat_reply([m.model_dump() for m in req.messages])
    return ChatResponse(reply=reply)


@v1_router.post("/save-outfit", response_model=SaveOutfitResponse)
async def save_outfit(
    req: SaveOutfitRequest, user: CurrentUser, session: Session
) -> SaveOutfitResponse:
    exists = await session.get(Outfit, req.outfit_id)
    if exists is None:
        raise DressrError(ErrorCode.NOT_FOUND, "Outfit not found", 404)

    existing = await session.get(SavedOutfit, (user.uid, req.outfit_id))
    if existing is not None:
        return SaveOutfitResponse(success=True, saved_at=existing.saved_at)

    saved = SavedOutfit(user_id=user.uid, outfit_id=req.outfit_id)
    session.add(saved)
    await session.commit()
    await session.refresh(saved)
    return SaveOutfitResponse(success=True, saved_at=saved.saved_at)


@v1_router.delete("/saved-outfits/{outfit_id}", response_model=SimpleSuccess)
async def unsave_outfit(
    outfit_id: str, user: CurrentUser, session: Session
) -> SimpleSuccess:
    await session.execute(
        delete(SavedOutfit).where(
            SavedOutfit.user_id == user.uid, SavedOutfit.outfit_id == outfit_id
        )
    )
    await session.commit()
    return SimpleSuccess(success=True)


async def _user_saved_ids(
    session: AsyncSession, user_id: str, outfit_ids: list[str]
) -> set[str]:
    if not outfit_ids:
        return set()
    stmt = select(SavedOutfit.outfit_id).where(
        SavedOutfit.user_id == user_id,
        SavedOutfit.outfit_id.in_(outfit_ids),
    )
    result = await session.execute(stmt)
    return {row[0] for row in result.all()}


async def _is_saved(session: AsyncSession, user_id: str, outfit_id: str) -> bool:
    saved = await session.get(SavedOutfit, (user_id, outfit_id))
    return saved is not None


@v1_router.get("/outfits/{outfit_id}", response_model=OutfitFull)
async def get_outfit(
    outfit_id: str, user: CurrentUser, session: Session
) -> OutfitFull:
    outfit = await session.get(Outfit, outfit_id)
    if outfit is None:
        raise DressrError(ErrorCode.NOT_FOUND, "Outfit not found", 404)
    if not outfit.is_curated and outfit.user_id != user.uid:
        raise DressrError(ErrorCode.NOT_FOUND, "Outfit not found", 404)
    saved = await _is_saved(session, user.uid, outfit_id)
    return _outfit_to_full(outfit, is_saved=saved)


@v1_router.delete("/outfits/{outfit_id}", response_model=SimpleSuccess)
async def delete_outfit(
    outfit_id: str, user: CurrentUser, session: Session
) -> SimpleSuccess:
    """Hard-delete one of the caller's own outfits.

    - 404 if the outfit doesn't exist or belongs to someone else.
    - 403 if the outfit is curated (users can't delete shared content).
    - Removes the DB rows (cascades into saved_outfits via FK), then
      best-effort removes the GCS object so storage stays clean.
    """
    outfit = await session.get(Outfit, outfit_id)
    if outfit is None or outfit.user_id != user.uid:
        raise DressrError(ErrorCode.NOT_FOUND, "Outfit not found", 404)
    if outfit.is_curated:
        raise DressrError(
            ErrorCode.UNAUTHORIZED,
            "Curated outfits can't be deleted by users.",
            status_code=403,
        )

    stored_url = outfit.image_url
    await session.execute(
        delete(SavedOutfit).where(SavedOutfit.outfit_id == outfit_id)
    )
    await session.delete(outfit)
    await session.commit()

    # Best-effort GCS cleanup — logged, not surfaced, so a transient
    # GCS error doesn't leave a half-deleted state from the user's view.
    from app.storage import object_path_from_url, _bucket

    path = object_path_from_url(stored_url)
    if path:
        try:
            await asyncio.to_thread(_bucket().blob(path).delete)
        except Exception as e:
            log.warning("gcs delete failed for %s: %s", path, e)

    return SimpleSuccess(success=True)


def _decode_cursor(raw: str | None) -> datetime | None:
    """Cursor is just an ISO-8601 timestamp — forward-compatible with
    tuple keyset pagination later if we need to disambiguate ties.
    """
    if not raw:
        return None
    try:
        return datetime.fromisoformat(raw)
    except ValueError:
        return None


@v1_router.get("/my-outfits", response_model=OutfitListResponse)
async def my_outfits(
    user: CurrentUser,
    session: Session,
    filter: str = Query(default="all"),
    limit: int = Query(default=20, ge=1, le=50),
    cursor: str | None = Query(default=None),
) -> OutfitListResponse:
    stmt = select(Outfit).where(
        Outfit.user_id == user.uid, Outfit.is_curated.is_(False)
    )
    if filter != "all":
        stmt = stmt.where(Outfit.event == filter)
    cursor_ts = _decode_cursor(cursor)
    if cursor_ts is not None:
        stmt = stmt.where(Outfit.created_at < cursor_ts)

    # Fetch limit+1 so we know whether there's more to paginate.
    stmt = stmt.order_by(Outfit.created_at.desc()).limit(limit + 1)
    result = await session.execute(stmt)
    items = list(result.scalars().all())
    next_cursor: str | None = None
    if len(items) > limit:
        items = items[:limit]
        next_cursor = items[-1].created_at.isoformat()

    saved_ids = await _user_saved_ids(session, user.uid, [o.id for o in items])
    return OutfitListResponse(
        outfits=[_outfit_to_full(o, is_saved=o.id in saved_ids) for o in items],
        next_cursor=next_cursor,
    )


@v1_router.get("/my-outfits/counts")
async def my_outfit_counts(
    user: CurrentUser, session: Session
) -> dict[str, int]:
    """Counts per event for the filter chips + a couple of derived stats.

    Event keys (only included when > 0):
      {"all": N, "wedding": 3, "office": 5, …}
    Derived stats:
      "styles_count" — distinct style values the user has generated
                       (0–3 out of traditional / modern / fusion).

    Clients iterate the known event enum when reading event counts,
    so adding derived keys here is safe.
    """
    from sqlalchemy import func as _func

    events_stmt = (
        select(Outfit.event, _func.count())
        .where(Outfit.user_id == user.uid, Outfit.is_curated.is_(False))
        .group_by(Outfit.event)
    )
    events_result = await session.execute(events_stmt)
    counts: dict[str, int] = {row[0]: int(row[1]) for row in events_result.all()}
    counts["all"] = sum(counts.values())

    styles_stmt = (
        select(_func.count(_func.distinct(Outfit.style)))
        .where(Outfit.user_id == user.uid, Outfit.is_curated.is_(False))
    )
    styles_result = await session.execute(styles_stmt)
    counts["styles_count"] = int(styles_result.scalar_one() or 0)

    return counts


@v1_router.get("/saved-outfits", response_model=OutfitListResponse)
async def saved_outfits(
    user: CurrentUser,
    session: Session,
    limit: int = Query(default=20, ge=1, le=50),
) -> OutfitListResponse:
    stmt = (
        select(Outfit)
        .join(SavedOutfit, SavedOutfit.outfit_id == Outfit.id)
        .where(SavedOutfit.user_id == user.uid)
        .order_by(SavedOutfit.saved_at.desc())
        .limit(limit)
    )
    result = await session.execute(stmt)
    items = list(result.scalars().all())
    return OutfitListResponse(
        outfits=[_outfit_to_full(o, is_saved=True) for o in items]
    )


@v1_router.get("/home-feed", response_model=OutfitListResponse)
async def home_feed(
    user: CurrentUser,
    session: Session,
    limit: int = Query(default=20, ge=1, le=50),
) -> OutfitListResponse:
    stmt = (
        select(Outfit)
        .where(Outfit.is_curated.is_(True))
        .order_by(Outfit.created_at.desc())
        .limit(limit)
    )
    result = await session.execute(stmt)
    items = list(result.scalars().all())
    saved_ids = await _user_saved_ids(session, user.uid, [o.id for o in items])
    return OutfitListResponse(
        outfits=[_outfit_to_full(o, is_saved=o.id in saved_ids) for o in items]
    )


@v1_router.get("/explore", response_model=OutfitListResponse)
async def explore(
    user: CurrentUser,
    session: Session,
    filter: str = Query(default="trending"),
    limit: int = Query(default=20, ge=1, le=50),
) -> OutfitListResponse:
    stmt = select(Outfit).where(Outfit.is_curated.is_(True))
    if filter != "trending":
        stmt = stmt.where(Outfit.event == filter)
    stmt = stmt.order_by(Outfit.created_at.desc()).limit(limit)
    result = await session.execute(stmt)
    items = list(result.scalars().all())
    saved_ids = await _user_saved_ids(session, user.uid, [o.id for o in items])
    return OutfitListResponse(
        outfits=[_outfit_to_full(o, is_saved=o.id in saved_ids) for o in items]
    )


# ---------- /v1/me (account, consent, export, delete) ----------


def _consent_to_status(
    consent: UserConsent | None,
) -> ConsentStatus:
    if consent is None:
        return ConsentStatus(given=False)
    parental_required = False
    if consent.date_of_birth is not None:
        age = calculate_age(consent.date_of_birth)
        parental_required = MIN_AGE_WITH_PARENT <= age < MIN_AGE_WITHOUT_PARENT
    return ConsentStatus(
        given=consent.revoked_at is None,
        consented_at=consent.consented_at,
        consent_version=consent.consent_version,
        revoked_at=consent.revoked_at,
        date_of_birth=consent.date_of_birth,
        parental_consent_required=parental_required,
        parental_consent_verified=consent.parental_consent_verified,
    )


async def _get_avatar_url(session: AsyncSession, uid: str) -> str | None:
    profile = await session.get(UserProfile, uid)
    if profile is None or profile.avatar_url is None:
        return None
    return sign_url_for_display(profile.avatar_url)


@v1_router.get("/me", response_model=MeResponse)
async def get_me(user: CurrentUser, session: Session) -> MeResponse:
    consent = await get_consent(session, user.uid)
    pending = await get_pending_deletion(session, user.uid)
    avatar_url = await _get_avatar_url(session, user.uid)
    return MeResponse(
        uid=user.uid,
        email=user.email,
        name=user.name,
        avatar_url=avatar_url,
        consent=_consent_to_status(consent),
        account_state=(
            "pending_deletion"
            if pending and pending.completed_at is None
            else "active"
        ),
        scheduled_deletion_at=pending.scheduled_for if pending else None,
    )


@v1_router.put("/me/avatar", response_model=MeResponse)
async def set_avatar(
    req: SetAvatarRequest,
    user: CurrentUser,
    session: Session,
) -> MeResponse:
    profile = await session.get(UserProfile, user.uid)
    if profile is None:
        profile = UserProfile(user_id=user.uid, avatar_url=req.photo_url)
        session.add(profile)
    else:
        profile.avatar_url = req.photo_url
    await session.commit()

    consent = await get_consent(session, user.uid)
    pending = await get_pending_deletion(session, user.uid)
    return MeResponse(
        uid=user.uid,
        email=user.email,
        name=user.name,
        avatar_url=sign_url_for_display(req.photo_url),
        consent=_consent_to_status(consent),
        account_state=(
            "pending_deletion"
            if pending and pending.completed_at is None
            else "active"
        ),
        scheduled_deletion_at=pending.scheduled_for if pending else None,
    )


@v1_router.post("/me/consent", response_model=MeResponse)
async def give_consent(
    request: Request,
    req: ConsentGiveRequest,
    user: CurrentUser,
    session: Session,
) -> MeResponse:
    # Age gate at consent time — reject under-13 before we store anything.
    if req.date_of_birth is not None:
        age = calculate_age(req.date_of_birth)
        if age < MIN_AGE_WITH_PARENT:
            raise DressrError(
                ErrorCode.AGE_RESTRICTED,
                "Dressr is not available for users under 13.",
                status_code=403,
            )

    existing = await get_consent(session, user.uid)
    if existing is None:
        existing = UserConsent(user_id=user.uid, consent_version=req.consent_version)
        session.add(existing)

    existing.consent_version = req.consent_version
    existing.date_of_birth = req.date_of_birth
    existing.revoked_at = None
    existing.ip_address = request.client.host if request.client else None
    existing.user_agent = request.headers.get("user-agent")

    await write_audit(
        session,
        user_id=user.uid,
        event_type="consent.given",
        metadata={"version": req.consent_version},
        request=request,
    )
    await session.commit()
    await session.refresh(existing)

    pending = await get_pending_deletion(session, user.uid)
    avatar_url = await _get_avatar_url(session, user.uid)
    return MeResponse(
        uid=user.uid,
        email=user.email,
        name=user.name,
        avatar_url=avatar_url,
        consent=_consent_to_status(existing),
        account_state=(
            "pending_deletion"
            if pending and pending.completed_at is None
            else "active"
        ),
        scheduled_deletion_at=pending.scheduled_for if pending else None,
    )


@v1_router.delete("/me/consent", response_model=MeResponse)
async def revoke_consent(
    request: Request, user: CurrentUser, session: Session
) -> MeResponse:
    consent = await get_consent(session, user.uid)
    if consent is None:
        raise DressrError(ErrorCode.NOT_FOUND, "No active consent to revoke", 404)
    consent.revoked_at = datetime.now(timezone.utc)
    await write_audit(
        session,
        user_id=user.uid,
        event_type="consent.revoked",
        metadata={"version": consent.consent_version},
        request=request,
    )
    await session.commit()
    await session.refresh(consent)

    pending = await get_pending_deletion(session, user.uid)
    avatar_url = await _get_avatar_url(session, user.uid)
    return MeResponse(
        uid=user.uid,
        email=user.email,
        name=user.name,
        avatar_url=avatar_url,
        consent=_consent_to_status(consent),
        account_state=(
            "pending_deletion"
            if pending and pending.completed_at is None
            else "active"
        ),
        scheduled_deletion_at=pending.scheduled_for if pending else None,
    )


@v1_router.get("/me/export", response_model=MeExportResponse)
async def export_me(
    user: CurrentUser, session: Session
) -> MeExportResponse:
    stmt = (
        select(Outfit)
        .where(Outfit.user_id == user.uid, Outfit.is_curated.is_(False))
        .order_by(Outfit.created_at.desc())
    )
    result = await session.execute(stmt)
    own_outfits = list(result.scalars().all())

    saved_stmt = select(SavedOutfit.outfit_id).where(
        SavedOutfit.user_id == user.uid
    )
    saved_result = await session.execute(saved_stmt)
    saved_ids = [row[0] for row in saved_result.all()]

    consent = await get_consent(session, user.uid)

    # For image_url signing in the export, use existing public URLs for
    # now. Signed-URL wrapping per image is a follow-up (requires the SA
    # to have `storage.objects.signBlob` on every object; already true
    # for our bucket).
    outfits_out = [
        ExportOutfit(
            id=o.id,
            title=o.title,
            description=o.description,
            tags=list(o.tags or []),
            outfit_details=dict(o.outfit_details or {}),
            event=o.event,
            style=o.style,
            image_url=o.image_url,
            signed_image_url=sign_url_for_display(o.image_url),
            created_at=o.created_at,
        )
        for o in own_outfits
    ]

    await write_audit(
        session,
        user_id=user.uid,
        event_type="data.exported",
        metadata={
            "outfit_count": len(own_outfits),
            "saved_count": len(saved_ids),
        },
    )
    await session.commit()

    return MeExportResponse(
        uid=user.uid,
        exported_at=datetime.now(timezone.utc),
        consent=_consent_to_status(consent),
        outfits=outfits_out,
        saved_outfit_ids=saved_ids,
    )


@v1_router.delete("/me", response_model=DeleteAccountResponse)
async def delete_me(
    request: Request,
    req: DeleteAccountRequest,
    user: CurrentUser,
    session: Session,
) -> DeleteAccountResponse:
    from app.consent import SOFT_DELETE_GRACE_DAYS

    existing = await get_pending_deletion(session, user.uid)
    if existing is not None and existing.completed_at is None:
        return DeleteAccountResponse(
            success=True,
            scheduled_for=existing.scheduled_for,
            grace_days=SOFT_DELETE_GRACE_DAYS,
        )

    scheduled = schedule_deletion_at()
    row = PendingDeletion(
        user_id=user.uid,
        scheduled_for=scheduled,
        reason=req.reason,
    )
    session.add(row)
    await write_audit(
        session,
        user_id=user.uid,
        event_type="account.deletion_requested",
        metadata={"reason": req.reason, "scheduled_for": scheduled.isoformat()},
        request=request,
    )
    await session.commit()

    return DeleteAccountResponse(
        success=True,
        scheduled_for=scheduled,
        grace_days=SOFT_DELETE_GRACE_DAYS,
    )


# ---------- Parental verification ----------


def _verification_base_url(request: Request) -> str:
    configured = os.getenv("PUBLIC_BASE_URL", "").strip()
    if configured:
        return configured
    return str(request.base_url).rstrip("/")


@v1_router.post(
    "/me/parental-verification/start",
    response_model=ParentalVerificationStartResponse,
)
@limiter.limit("3/hour")
async def start_parental_verification(
    request: Request,
    response: Response,
    req: ParentalVerificationStartRequest,
    user: CurrentUser,
    session: Session,
) -> ParentalVerificationStartResponse:
    consent = await get_consent(session, user.uid)
    if consent is None:
        raise DressrError(
            ErrorCode.CONSENT_REQUIRED,
            "Give consent before requesting parental verification.",
            status_code=403,
        )
    if consent.date_of_birth is None:
        raise DressrError(
            ErrorCode.INVALID_INPUT,
            "Date of birth required before requesting parental verification.",
            status_code=400,
        )
    age = calculate_age(consent.date_of_birth)
    if age < MIN_AGE_WITH_PARENT or age >= MIN_AGE_WITHOUT_PARENT:
        raise DressrError(
            ErrorCode.INVALID_INPUT,
            "Parental verification is only available for users aged 13–17.",
            status_code=400,
        )

    raw, digest = new_token()
    exp = parental_expires_at()

    row = ParentalConsentRequest(
        user_id=user.uid,
        parent_email=req.parent_email,
        token_hash=digest,
        expires_at=exp,
        sent_ip=request.client.host if request.client else None,
    )
    session.add(row)

    await write_audit(
        session,
        user_id=user.uid,
        event_type="parental.verification_started",
        metadata={"parent_email_domain": req.parent_email.split("@", 1)[-1]},
        request=request,
    )

    url = verification_url(_verification_base_url(request), raw)
    text_body, html_body = render_email(user.name, url)
    mailer = get_mailer()
    try:
        await mailer.send(
            to=req.parent_email,
            subject="Action required: grant consent for Dressr",
            html_body=html_body,
            text_body=text_body,
        )
    except DressrError:
        await session.rollback()
        raise
    except Exception as e:
        log.exception("parental email send failed")
        await session.rollback()
        raise DressrError(
            ErrorCode.SERVICE_UNAVAILABLE,
            f"Could not send verification email: {e}",
            status_code=503,
        ) from e

    await session.commit()
    return ParentalVerificationStartResponse(
        success=True,
        parent_email=req.parent_email,
        expires_at=exp,
    )


parental_public_router = APIRouter(tags=["public"])


@parental_public_router.get(
    "/public/parental-verification/{token}",
    response_model=ParentalVerificationCompleteResponse,
)
@limiter.limit("20/hour")
async def complete_parental_verification(
    request: Request,
    response: Response,
    token: str,
    session: Session,
) -> ParentalVerificationCompleteResponse:
    digest = hash_token(token)
    stmt = select(ParentalConsentRequest).where(
        ParentalConsentRequest.token_hash == digest
    )
    result = await session.execute(stmt)
    row = result.scalar_one_or_none()
    now = datetime.now(timezone.utc)
    if row is None:
        raise DressrError(ErrorCode.NOT_FOUND, "Verification link is invalid.", 404)
    if row.verified_at is not None:
        return ParentalVerificationCompleteResponse(
            success=True, user_id=row.user_id
        )
    expires = row.expires_at
    if expires.tzinfo is None:
        # SQLite returns naive datetimes even for TIMESTAMPTZ columns;
        # treat them as UTC. Postgres always returns aware, so this is
        # a no-op in prod.
        expires = expires.replace(tzinfo=timezone.utc)
    if expires < now:
        raise DressrError(
            ErrorCode.INVALID_INPUT,
            "Verification link has expired. Ask the child to request a new one.",
            status_code=400,
        )

    consent = await get_consent(session, row.user_id)
    if consent is None:
        raise DressrError(
            ErrorCode.NOT_FOUND, "The child's consent record is missing.", 404
        )

    consent.parental_consent_verified = True
    row.verified_at = now
    row.verified_ip = request.client.host if request.client else None

    await write_audit(
        session,
        user_id=row.user_id,
        event_type="parental.verification_completed",
        metadata={"parent_email_domain": row.parent_email.split("@", 1)[-1]},
        request=request,
    )
    await session.commit()
    return ParentalVerificationCompleteResponse(success=True, user_id=row.user_id)


app = create_app()
# Register the parental public completion route. Has to happen after
# create_app() so the limiter + exception handlers are wired first.
app.include_router(parental_public_router, prefix="/v1")
