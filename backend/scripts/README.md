# backend/scripts

Operational scripts that don't run as part of the serving path.

## seed_curated.py

Upserts the 15 curated outfits (metadata hardcoded in the script) plus their image URLs (loaded from a manifest JSON).

### Usage

```bash
cd backend
source .venv/bin/activate

# Dev: picks up scripts/curated_manifest.dev.json automatically
python scripts/seed_curated.py

# Staging / prod: point at a manifest with real GCS URLs
CURATED_MANIFEST_PATH=scripts/curated_manifest.prod.json \
  python scripts/seed_curated.py
```

The script is idempotent — rerunning upserts by `id`.

### Manifest format

```json
{
  "comment": "optional human note",
  "images": {
    "curated_01": "https://storage.googleapis.com/<bucket>/curated/curated_01.jpg",
    "curated_02": "..."
  }
}
```

### Behaviour per environment

| APP_ENV | Manifest missing | Manifest contains picsum URLs |
|---------|------------------|-------------------------------|
| `dev` | Falls back to `curated_manifest.dev.json` (picsum) | Allowed |
| `staging` / `prod` | **Refuses to run** | **Refuses to run** |

This enforces the CLAUDE.md rule that placeholder images never reach staging or prod.

## Generating the prod manifest (one-time bootstrap)

Before the first staging deploy, we need real images for the 15 curated looks. Workflow:

1. Collect 6–10 consented test photos (Dressr team members volunteering their own photos for curated seed). Store in `backend/scripts/curated_source_photos/` (gitignored — never commit faces).
2. Upload each photo to a private GCS path: `gs://<bucket>/curated-source/<id>.jpg`.
3. For each row in `CURATED_METADATA` (in `seed_curated.py`), run the full pipeline against an appropriate source photo:
   - `POST /v1/analyze-user`
   - `POST /v1/generate-outfits` with the row's `event` + `style`
4. Take the best generated image per row, copy it from `gs://<bucket>/generated/<uid>/<outfit_id>.jpg` to `gs://<bucket>/curated/<curated_id>.jpg`.
5. Populate `scripts/curated_manifest.prod.json` with the 15 public URLs. Commit this file (the URLs are public, the images are fine to share — they were generated from consenting team members).
6. Run `CURATED_MANIFEST_PATH=scripts/curated_manifest.prod.json python scripts/seed_curated.py` against the staging / prod DB.

> A more automated bootstrap tool (`scripts/bootstrap_curated.py`) is a P2 task — for now this is a manual process, which is fine because we only do it once per major content refresh.
