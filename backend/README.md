# Dressr backend

FastAPI on Cloud Run with Gemini + GCS + Postgres (Cloud SQL).

## Quick start (local)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

cp .env.example .env
# Fill in DATABASE_URL, GEMINI_API_KEY, GCS_BUCKET, etc.

# Leave DISABLE_AUTH=true locally until Firebase Admin creds are wired.
uvicorn app.main:app --reload --port 8080
```

Health check:

```bash
curl http://localhost:8080/health
# -> {"status":"ok","version":"1.0.0"}
```

## Environment

See `.env.example`. The most important values:

| Var | Purpose |
|-----|---------|
| `DATABASE_URL` | `postgresql+asyncpg://user:pass@host:5432/dbname` — required |
| `GEMINI_API_KEY` | From https://aistudio.google.com/app/apikey |
| `GCS_BUCKET` | e.g. `dressr-hackathon-photos` |
| `GCP_PROJECT_ID` | e.g. `dressr-hackathon` |
| `GOOGLE_APPLICATION_CREDENTIALS` | Path to a service-account JSON (local only; Cloud Run uses the attached SA) |
| `DISABLE_AUTH` | `true` to skip Firebase token verification — local dev only |
| `CORS_ORIGINS` | Comma-separated or `*` |

## Seed the curated feed

Curated outfits power `/v1/home-feed` and `/v1/explore`. Seed once after DB init:

```bash
# Dev: uses scripts/curated_manifest.dev.json (picsum placeholders)
python scripts/seed_curated.py

# Staging / prod: requires a manifest of real GCS URLs (refuses picsum)
CURATED_MANIFEST_PATH=scripts/curated_manifest.prod.json \
  python scripts/seed_curated.py
```

Re-running is idempotent (upserts by id). See `scripts/README.md` for the prod manifest bootstrap process.

## Schema

Two tables created automatically on first boot by `init_db()` (SQLAlchemy `create_all`):

- `outfits(id, is_curated, user_id, creator_handle, image_url, source_photo_url, title, description, tags, outfit_details, event, style, user_attributes, created_at)`
- `saved_outfits(user_id, outfit_id, saved_at)` — composite PK

For production, swap `create_all` for Alembic migrations.

## Deploy to Cloud Run

One-shot via `gcloud`:

```bash
export PROJECT_ID=dressr-hackathon
export REGION=asia-south1
export SA_EMAIL=dressr-backend@$PROJECT_ID.iam.gserviceaccount.com
export CLOUDSQL_INSTANCE=$PROJECT_ID:$REGION:dressr-db

gcloud run deploy dressr-api \
  --source . \
  --region $REGION \
  --allow-unauthenticated \
  --service-account $SA_EMAIL \
  --min-instances 1 --max-instances 10 --memory 1Gi --cpu 1 --timeout 60 \
  --add-cloudsql-instances $CLOUDSQL_INSTANCE \
  --set-env-vars "APP_ENV=prod,GCP_PROJECT_ID=$PROJECT_ID,GCS_BUCKET=dressr-hackathon-photos,DISABLE_AUTH=false,CORS_ORIGINS=*" \
  --set-secrets "GEMINI_API_KEY=gemini-api-key:latest,DATABASE_URL=dressr-db-url:latest"
```

Or via Cloud Build: `gcloud builds submit --config cloudbuild.yaml`.

### DATABASE_URL on Cloud Run

Two options:

**A. Cloud SQL Auth Proxy (recommended)** — pass `--add-cloudsql-instances` as above and use the Unix-socket form:

```
postgresql+asyncpg://postgres:PASSWORD@/dressr?host=/cloudsql/PROJECT:REGION:INSTANCE
```

**B. Public IP** (faster to set up, less secure) — use the TCP form:

```
postgresql+asyncpg://postgres:PASSWORD@PUBLIC_IP:5432/dressr
```

Authorize the Cloud Run egress IP range or enable `0.0.0.0/0` temporarily for the hackathon.

## Endpoints

All routes except `/health` require `Authorization: Bearer <firebase id token>`.

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/health` | Health check |
| POST | `/upload-url` | Signed GCS upload URL for a user photo |
| POST | `/analyze-user` | Gemini vision analysis of the user's photo |
| POST | `/generate-outfits` | Full pipeline: descriptions + parallel image gen + DB save |
| POST | `/save-outfit` | Save an outfit to the caller's collection |
| DELETE | `/saved-outfits/{outfit_id}` | Unsave |
| GET | `/outfits/{outfit_id}` | Fetch a single outfit (owner or curated only) |
| GET | `/my-outfits` | Caller's generated outfits |
| GET | `/saved-outfits` | Caller's saved outfits |
| GET | `/home-feed` | Curated inspiration feed |
| GET | `/explore?filter=wedding` | Curated feed filtered by event |

Errors follow:

```json
{"error": {"code": "NO_FACE_DETECTED", "message": "...", "request_id": "req_abc"}}
```

## Folder layout

```
backend/
├── app/
│   ├── main.py        # FastAPI app + routes
│   ├── config.py      # Pydantic Settings
│   ├── db.py          # Async SQLAlchemy engine + session
│   ├── models.py      # ORM tables
│   ├── schemas.py     # Pydantic request/response
│   ├── auth.py        # Firebase token verifier (+ DISABLE_AUTH bypass)
│   ├── gemini.py      # Gemini wrappers (analyze, describe, generate image)
│   ├── storage.py     # GCS signed URLs + bytes upload
│   ├── prompts.py     # Prompt templates (see docs/AI_PROMPTS.md)
│   └── errors.py      # Error codes + exception handlers
├── scripts/
│   ├── seed_curated.py         # One-shot seeder for the 15 curated outfits
│   ├── curated_manifest.dev.json
│   └── curated_manifest.prod.json.example
├── Dockerfile
├── cloudbuild.yaml
├── requirements.txt
└── .env.example
```
