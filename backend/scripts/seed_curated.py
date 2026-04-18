"""Seed the Postgres DB with curated inspiration outfits.

Run from the backend/ directory:

    # Dev — uses scripts/curated_manifest.dev.json (picsum placeholders)
    python scripts/seed_curated.py

    # Staging / prod — supply a manifest pointing at real GCS images
    CURATED_MANIFEST_PATH=scripts/curated_manifest.prod.json \
      python scripts/seed_curated.py

The script is idempotent: re-running upserts by `id`.

In staging / prod, the script refuses to run if (a) no manifest is
supplied or (b) any URL in the manifest points at picsum.photos. This
is the enforcement point for the CLAUDE.md rule that placeholder
images never reach non-dev environments. See scripts/README.md.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# Make `app.*` importable when running from backend/.
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from sqlalchemy.dialects.postgresql import insert as pg_insert  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.db import get_sessionmaker, init_db  # noqa: E402
from app.models import Outfit  # noqa: E402


log = logging.getLogger("dressr.seed")


CURATED_METADATA: list[dict[str, Any]] = [
    {
        "id": "curated_01",
        "creator_handle": "priya.s",
        "title": "Royal blue Kanjivaram",
        "description": "Classic South Indian wedding guest in deep blue silk with temple gold.",
        "tags": ["Silk saree", "Temple gold", "Kolhapuri"],
        "event": "wedding",
        "style": "traditional",
        "outfit_details": {
            "apparel": "Royal blue silk Kanjivaram saree with gold zari border",
            "jewelry": "Temple-style gold choker, jhumka earrings, gold bangles",
            "footwear": "Gold kolhapuri sandals",
            "accessories": "Traditional bun with jasmine flowers",
            "setting": "elegant wedding venue with soft golden-hour lighting",
        },
    },
    {
        "id": "curated_02",
        "creator_handle": "kavya.r",
        "title": "Cream top & palazzo set",
        "description": "Fluid office-day palazzo in cream with a structured top.",
        "tags": ["Palazzo", "Minimal", "Office"],
        "event": "office",
        "style": "modern",
        "outfit_details": {
            "apparel": "Cream structured blouse with wide-leg palazzo pants",
            "jewelry": "Small gold studs, thin bracelet",
            "footwear": "Nude block heels",
            "accessories": "Leather tote, clean low bun",
            "setting": "modern workspace with daylight windows",
        },
    },
    {
        "id": "curated_03",
        "creator_handle": "arjun.m",
        "title": "Cream kurta pyjama",
        "description": "Festive cream kurta with subtle chikankari and a warm smile.",
        "tags": ["Chikankari", "Festival", "Cream"],
        "event": "festival",
        "style": "traditional",
        "outfit_details": {
            "apparel": "Cream cotton kurta with subtle chikankari and matching pyjama",
            "jewelry": "None",
            "footwear": "Tan mojris",
            "accessories": "Pocket square, gold watch",
            "setting": "home courtyard with marigold garlands",
        },
    },
    {
        "id": "curated_04",
        "creator_handle": "rohit.k",
        "title": "Navy blazer look",
        "description": "Crisp navy blazer over a pale-blue shirt for an office day.",
        "tags": ["Navy", "Blazer", "Office"],
        "event": "office",
        "style": "modern",
        "outfit_details": {
            "apparel": "Navy single-breasted blazer, pale-blue oxford shirt, grey trousers",
            "jewelry": "Steel watch",
            "footwear": "Brown brogues",
            "accessories": "Slim tie, leather belt",
            "setting": "glass-walled office corridor",
        },
    },
    {
        "id": "curated_05",
        "creator_handle": "meera.v",
        "title": "Indo-Western lehenga gown",
        "description": "Reception-ready draped gown fusing Indian embroidery with Western cut.",
        "tags": ["Fusion", "Reception", "Embroidery"],
        "event": "reception",
        "style": "fusion",
        "outfit_details": {
            "apparel": "Rose-gold draped gown with lehenga-inspired embroidered hem",
            "jewelry": "Statement chandelier earrings, stacked rings",
            "footwear": "Rose-gold strappy heels",
            "accessories": "Soft curls, glossy makeup",
            "setting": "reception hall with chandelier and low light",
        },
    },
    {
        "id": "curated_06",
        "creator_handle": "aarav.s",
        "title": "Mini sherwani charm",
        "description": "Kid-sized ivory sherwani, confident and comfortable.",
        "tags": ["Kids", "Sherwani", "Traditional"],
        "event": "traditional",
        "style": "traditional",
        "outfit_details": {
            "apparel": "Ivory sherwani with gold buttons and churidar",
            "jewelry": "None",
            "footwear": "Ivory mojris",
            "accessories": "Small turban, pocket square",
            "setting": "family function, soft daylight",
        },
    },
    {
        "id": "curated_07",
        "creator_handle": "anjali.p",
        "title": "Pastel pink lehenga",
        "description": "Soft pastel-pink lehenga with sequin detail for a daytime wedding.",
        "tags": ["Pastel", "Lehenga", "Sequins"],
        "event": "wedding",
        "style": "modern",
        "outfit_details": {
            "apparel": "Pastel-pink lehenga with sequin work, off-shoulder blouse",
            "jewelry": "Rose-gold earrings and delicate maang tikka",
            "footwear": "Blush heels",
            "accessories": "Sleek ponytail",
            "setting": "garden wedding venue, afternoon sun",
        },
    },
    {
        "id": "curated_08",
        "creator_handle": "vikram.t",
        "title": "Ivory sherwani classic",
        "description": "Timeless ivory sherwani with antique gold details.",
        "tags": ["Sherwani", "Ivory", "Classic"],
        "event": "wedding",
        "style": "traditional",
        "outfit_details": {
            "apparel": "Ivory raw-silk sherwani with antique-gold embroidery, matching churidar",
            "jewelry": "Pearl brooch",
            "footwear": "Ivory juttis",
            "accessories": "Ivory safa with gold pin",
            "setting": "grand haveli entrance, warm evening light",
        },
    },
    {
        "id": "curated_09",
        "creator_handle": "neha.g",
        "title": "Mirror-work crop & skirt",
        "description": "Playful mirror-work crop top paired with a flowy skirt.",
        "tags": ["Mirror work", "Festival", "Fusion"],
        "event": "festival",
        "style": "fusion",
        "outfit_details": {
            "apparel": "Mirror-work crop top with flowy high-waist skirt",
            "jewelry": "Oxidised silver jhumkas and stacked bangles",
            "footwear": "Tan flats",
            "accessories": "Loose waves with a braid detail",
            "setting": "Navratri night festival, string lights",
        },
    },
    {
        "id": "curated_10",
        "creator_handle": "sanya.k",
        "title": "Black cocktail dress",
        "description": "Sleek little black dress with an evening-ready silhouette.",
        "tags": ["LBD", "Party", "Minimal"],
        "event": "party",
        "style": "modern",
        "outfit_details": {
            "apparel": "Satin LBD with asymmetric hem",
            "jewelry": "Diamond studs, tennis bracelet",
            "footwear": "Black stilettos",
            "accessories": "Clutch, bold lip",
            "setting": "rooftop bar at night",
        },
    },
    {
        "id": "curated_11",
        "creator_handle": "kabir.n",
        "title": "Bandhgala & jeans",
        "description": "Fusion bandhgala jacket over indigo selvedge jeans.",
        "tags": ["Bandhgala", "Fusion", "Denim"],
        "event": "party",
        "style": "fusion",
        "outfit_details": {
            "apparel": "Charcoal bandhgala jacket, white tee, indigo selvedge jeans",
            "jewelry": "Steel watch",
            "footwear": "White leather sneakers",
            "accessories": "Statement pocket square",
            "setting": "city rooftop party, bokeh lights",
        },
    },
    {
        "id": "curated_12",
        "creator_handle": "riya.d",
        "title": "Floral midi dress",
        "description": "Romantic floral midi for a daytime date.",
        "tags": ["Floral", "Midi", "Date"],
        "event": "date",
        "style": "modern",
        "outfit_details": {
            "apparel": "Floral midi dress with flutter sleeves",
            "jewelry": "Delicate gold pendant",
            "footwear": "Tan ballet flats",
            "accessories": "Straw sling bag",
            "setting": "cafe terrace, afternoon sun",
        },
    },
    {
        "id": "curated_13",
        "creator_handle": "arnav.c",
        "title": "Henley & chinos",
        "description": "Easy weekend henley paired with tailored chinos.",
        "tags": ["Casual", "Henley", "Weekend"],
        "event": "casual",
        "style": "modern",
        "outfit_details": {
            "apparel": "Olive henley tee, stone chinos",
            "jewelry": "Woven bracelet",
            "footwear": "White sneakers",
            "accessories": "Minimal watch",
            "setting": "neighbourhood cafe, natural daylight",
        },
    },
    {
        "id": "curated_14",
        "creator_handle": "zara.k",
        "title": "Emerald Banarasi",
        "description": "Regal emerald Banarasi saree with heritage jewelry.",
        "tags": ["Banarasi", "Emerald", "Traditional"],
        "event": "traditional",
        "style": "traditional",
        "outfit_details": {
            "apparel": "Emerald Banarasi silk saree with rich gold zari",
            "jewelry": "Kundan necklace, matha patti, jhumkas",
            "footwear": "Gold juttis",
            "accessories": "Braid with gajra",
            "setting": "heritage mansion courtyard, candle-lit",
        },
    },
    {
        "id": "curated_15",
        "creator_handle": "ishaan.r",
        "title": "Charcoal three-piece",
        "description": "Sharp charcoal three-piece for a formal reception.",
        "tags": ["Three-piece", "Charcoal", "Reception"],
        "event": "reception",
        "style": "modern",
        "outfit_details": {
            "apparel": "Charcoal three-piece suit, white shirt, burgundy tie",
            "jewelry": "Silver cufflinks",
            "footwear": "Black oxfords",
            "accessories": "Pocket square",
            "setting": "reception ballroom, chandelier lighting",
        },
    },
]


DEFAULT_DEV_MANIFEST = ROOT / "scripts" / "curated_manifest.dev.json"
PICSUM_PREFIX = "https://picsum.photos"


class SeedError(Exception):
    pass


def _resolve_manifest_path() -> Path:
    explicit = os.getenv("CURATED_MANIFEST_PATH", "").strip()
    if explicit:
        p = Path(explicit)
        return p if p.is_absolute() else ROOT / p
    settings = get_settings()
    if not settings.is_dev:
        raise SeedError(
            "CURATED_MANIFEST_PATH is required outside APP_ENV=dev. "
            "Generate a manifest per scripts/README.md and point at it."
        )
    return DEFAULT_DEV_MANIFEST


def _load_images(manifest_path: Path) -> dict[str, str]:
    if not manifest_path.exists():
        raise SeedError(f"Manifest not found: {manifest_path}")
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    images = data.get("images")
    if not isinstance(images, dict) or not images:
        raise SeedError(f"Manifest {manifest_path} is missing a non-empty 'images' object")

    settings = get_settings()
    if not settings.is_dev:
        for cid, url in images.items():
            if not isinstance(url, str) or not url:
                raise SeedError(f"Manifest missing URL for {cid}")
            if url.startswith(PICSUM_PREFIX):
                raise SeedError(
                    f"Refusing to seed {cid} with a picsum URL outside dev: {url}"
                )
    return images


async def seed() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")

    manifest_path = _resolve_manifest_path()
    images = _load_images(manifest_path)

    missing_ids = [m["id"] for m in CURATED_METADATA if m["id"] not in images]
    if missing_ids:
        raise SeedError(
            f"Manifest {manifest_path} is missing image URLs for: {missing_ids}"
        )

    settings = get_settings()
    if settings.is_dev:
        # In dev we still run `create_all` as a bootstrap convenience.
        await init_db()

    SessionLocal = get_sessionmaker()
    async with SessionLocal() as session:
        for item in CURATED_METADATA:
            payload = {
                **item,
                "is_curated": True,
                "user_id": None,
                "image_url": images[item["id"]],
                "source_photo_url": None,
                "user_attributes": None,
                "created_at": datetime.now(timezone.utc),
            }
            stmt = pg_insert(Outfit).values(**payload)
            stmt = stmt.on_conflict_do_update(
                index_elements=[Outfit.id],
                set_={
                    "creator_handle": payload["creator_handle"],
                    "title": payload["title"],
                    "description": payload["description"],
                    "tags": payload["tags"],
                    "outfit_details": payload["outfit_details"],
                    "event": payload["event"],
                    "style": payload["style"],
                    "image_url": payload["image_url"],
                },
            )
            await session.execute(stmt)
        await session.commit()

    log.info(
        "seeded %d curated outfits from %s (APP_ENV=%s)",
        len(CURATED_METADATA),
        manifest_path,
        settings.app_env,
    )


if __name__ == "__main__":
    try:
        asyncio.run(seed())
    except SeedError as e:
        log.error("seed aborted: %s", e)
        sys.exit(2)
