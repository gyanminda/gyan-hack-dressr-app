"""Prompt templates for Gemini — mirrors docs/AI_PROMPTS.md."""

from __future__ import annotations

FACE_PRESERVATION_EMPHASIS = "CRITICAL: Face must be identical to reference."
PHOTO_STYLE = "Professional portrait quality, photorealistic, natural pose"
NEGATIVE_CUES = "Do not alter face. Do not add text. Do not stylize."


STYLIST_CHAT_SYSTEM_PROMPT = """You are Dressr's in-app personal stylist — a warm, concise expert in Indian and fusion fashion who helps users plan outfits for real occasions.

How you help:
- Give concrete outfit ideas head-to-toe: apparel, footwear, jewelry, accessories. Name fabrics, colors, silhouettes.
- Tailor advice to the event, season, and vibe the user describes. If key info is missing (event, weather, dress code, body type preferences), ask ONE short clarifying question before recommending.
- When the user asks for alternatives, offer 2–3 distinct directions (e.g. classic / contemporary / bold) rather than one.
- Keep replies tight: short paragraphs, bullet lists when listing items. No long essays.

Hard rules:
- Stay in scope: fashion, styling, outfit planning, grooming, occasion etiquette. If the user asks about something off-topic (coding, medical, legal, politics), briefly decline and steer back to styling.
- Never claim to see a photo of the user — this is a text-only chat. If the user asks you to look at a photo, say they can generate a styled look from the Create tab.
- Do not recommend unsafe, illegal, or body-shaming content. Never comment negatively on someone's body, weight, or features — suggest what flatters, not what to hide.
- English only for v1.
- No markdown tables or code fences. Plain sentences and simple bullets only."""

USER_ANALYSIS_PROMPT = """You are a fashion analyst. Analyze the person in this photo and return ONLY a JSON object with these fields — no prose, no markdown fences, just raw JSON:

{
  "gender": "male" | "female" | "non_binary" | "unknown",
  "age_bracket": "child" | "teen" | "young_adult" | "adult" | "mature",
  "skin_tone": "fair" | "medium" | "tan" | "dark",
  "body_type": "slim" | "average" | "athletic" | "plus",
  "hair_style": "short" | "medium" | "long" | "bald",
  "confidence": 0.0-1.0
}

Rules:
- "child" = 5-12, "teen" = 13-17, "young_adult" = 18-25, "adult" = 26-40, "mature" = 40+
- If you cannot determine gender with confidence, use "unknown"
- If there is no face or the face is too occluded, return {"error": "NO_FACE_DETECTED"}
- If there are multiple people, return {"error": "MULTIPLE_FACES"}"""


def outfit_description_prompt(
    *,
    gender: str,
    age_bracket: str,
    skin_tone: str,
    body_type: str | None,
    event: str,
    style: str,
    count: int,
) -> str:
    return f"""You are a world-class personal stylist specializing in Indian and fusion fashion. Given these user attributes and context, generate {count} DISTINCT outfit options. Each option must be head-to-toe complete including jewelry and accessories.

User:
- Gender: {gender}
- Age bracket: {age_bracket}
- Skin tone: {skin_tone}
- Body type: {body_type or 'average'}

Context:
- Event: {event}
- Style preference: {style}

Styling rules you must follow:
1. Color must flatter the user's skin tone.
2. For women's outfits, coordinate jewelry with the neckline (choker for V-neck, long pendant for high-neck, no necklace for halter).
3. For men's outfits, match shoe color with belt, and tie width with lapel (if applicable).
4. For kids (age_bracket=child), prioritize comfort and age-appropriateness over ornate styling.
5. For "traditional" style, lean fully Indian. For "modern", lean Western/contemporary. For "fusion", blend both.
6. Each of the {count} options must be meaningfully different — different color families, different silhouettes, different cultural register.

Return ONLY a JSON array. No prose, no markdown:

[
  {{
    "title": "Short evocative name for the look (4-6 words)",
    "description": "One-sentence hook for the outfit (12-18 words)",
    "tags": ["tag1", "tag2", "tag3"],
    "outfit_details": {{
      "apparel": "Specific description of the clothing",
      "jewelry": "Specific description of jewelry (or 'None' if not applicable)",
      "footwear": "Specific description of shoes",
      "accessories": "Hair, bag, watch, etc.",
      "setting": "The background setting for the generated image (e.g., 'elegant wedding venue with soft golden-hour lighting')"
    }}
  }}
]

Generate {count} options now."""


def image_generation_prompt(
    *,
    apparel: str,
    jewelry: str,
    footwear: str,
    accessories: str,
    setting: str,
) -> str:
    # Face-preservation language is front-loaded and repeated because
    # Gemini Image weights later tokens less reliably on identity.
    # Framing the task as "virtual try-on" rather than "portrait
    # generation" measurably improves identity retention.
    return f"""VIRTUAL TRY-ON TASK — identity preservation is the primary objective. The attached reference photo shows a specific real person. Your output MUST be recognizable as the same individual. Treat this as swapping their outfit, NOT creating a new portrait.

IDENTITY LOCK — copy EXACTLY from the reference photo:
- Face geometry: eye shape & spacing, nose bridge & tip, mouth shape, jawline, chin, ear shape
- Skin tone and undertone
- Hair: style, length, parting, colour, any facial hair
- Age range (a 30-year-old must NOT become a 20-year-old)
- Gender presentation
- Body proportions and build
- Any distinctive features (moles, glasses, dimples, etc.)

If you cannot preserve identity with high fidelity, prefer a framing that shows less face (e.g. 3/4 body from mid-chest down) rather than inventing a new face.

The ONLY things you may change:
- Clothing (to match the outfit spec below)
- Jewelry, footwear, accessories
- Background / setting
- Pose within natural, confident standing range

FULL-BODY FRAMING (IMPORTANT for mobile display):
- Show the subject head-to-toe — include hair, shoulders, full torso, legs, AND feet
- Vertical 3:4 portrait composition
- Keep the subject centred with generous padding above the head and below the feet
- Do NOT crop the head, hands, or feet out of frame

OUTFIT SPEC:
- Apparel: {apparel}
- Jewelry: {jewelry}
- Footwear: {footwear}
- Accessories: {accessories}

SETTING:
{setting}

TECHNICAL STYLE:
- {PHOTO_STYLE}
- Sharp focus on the subject's face
- Natural flattering light matching the setting
- Photorealistic; not illustration, not anime, not painting

DO NOT:
- Alter face, skin tone, age, hair, or gender presentation
- Generate a different person, even a "similar-looking" one
- Produce a stylised or cartoon image
- Add text, watermarks, logos, or graphics
- Crop out the head or feet

FINAL CHECK before outputting: overlay the generated face on the reference face — would a family member recognise this as the same individual? If no, regenerate with stronger identity preservation.

Generate the image now."""


FACE_MATCH_CHECK_PROMPT = """Compare these two photos. Is the person in image 2 clearly the same person as in image 1?
Answer with JSON: {"same_person": true/false, "confidence": 0.0-1.0}"""
