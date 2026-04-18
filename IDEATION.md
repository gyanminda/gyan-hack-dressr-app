# Dressr — Project Ideation

> **Dress for every moment.**
> A pocket stylist that turns one photo of you into occasion-perfect outfits.

This document is the single-source pitch for *why* Dressr exists, *who* it is for, and *what* it must do. Engineering scope and delivery plan live elsewhere (see [`README.md`](README.md), [`CLAUDE.md`](CLAUDE.md), and [`docs/`](docs/)); this file is the "north star" that those documents point back to.

---

## 1. The moment that started it

An Indian bride-to-be spends six hours scrolling Pinterest, screenshotting 40 reception looks, and still stands in front of her wardrobe unsure what *she* will look good in. Her fiancé, on the other hand, opens his closet and picks the same kurta he wore at the last three weddings because styling feels like too much work.

**Everyone has an occasion coming up. Almost no one has a stylist.** The existing tools (search engines, shopping apps, Instagram influencers) show you what *someone else* looks good in. Dressr shows you what *you* will look good in — before you buy, before you try, before you commit.

---

## 2. Problem statement

1. **Styling is a high-anxiety, high-frequency task** — Indians celebrate weddings, festivals, receptions, office events, dates, and casual outings across dozens of culturally-coded dress codes every year. Each one is a fresh decision.
2. **Inspiration platforms don't personalize.** Pinterest, Instagram, and Myntra show you models, not you. The translation from "she looks great" to "will this work on me?" lives in the user's head.
3. **Professional stylists are expensive and slow.** A consultation costs ₹3,000+ and turnaround is days. Most users never book one.
4. **Shopping-first AI apps are shallow.** Existing virtual try-ons focus on a single garment at a time and don't think about head-to-toe looks, jewelry, footwear, or occasion-appropriateness.
5. **Men are underserved.** Almost every styling product assumes a female user. Indian men have as much occasion-dressing anxiety and zero digital tools built for them.

**Dressr's insight**: AI generative models are finally good enough to put *your* face into *any* outfit with photoreal quality. That unlocks personal styling at the marginal cost of an API call.

---

## 3. Target user

**Primary persona — Ananya, 27, Bangalore.** Senior engineer, attends ~15 family weddings, office events, and receptions per year. Has the disposable income to buy the right outfit but not the time or confidence to style herself. Follows fashion influencers but can never tell which looks will translate to her body type and skin tone. Uses Myntra, Ajio, Nykaa Fashion.

**Secondary persona — Rohan, 30, Mumbai.** Product manager. Owns three kurtas and cycles them through every festival. Wants to look sharper but refuses to spend hours browsing. Will pay for a shortcut that removes the "what do I wear" decision.

**Segmentation**
- Age: **13+** (adults primary, 13–17 with parental consent, under-13 blocked).
- Geography: **India first.** Indian + fusion fashion is the product's opening wedge.
- Device: **mobile-first.** No web client in launch scope.
- Affluence: urban middle-class and up — the cohort that already spends on outfits for events.

---

## 4. Core product idea

**One photo in. A wardrobe out.**

A user uploads a single front-facing photo. Dressr:
1. Analyzes the user's attributes with Gemini vision (gender, age bracket, skin tone, body type, hair).
2. Lets them pick an **occasion** (wedding, reception, office, festival, party, date, casual, traditional) and a **style** (traditional, modern, fusion).
3. Generates three head-to-toe, photorealistic outfit images — with *their* face — using Gemini 2.5 Flash Image. Each look includes apparel, footwear, jewelry, and accessories, described by a world-class stylist prompt.
4. Saves every look to their personal feed. They can share, delete, or ask the in-app AI stylist "what if I want it bolder?"

The product pillar is **"see yourself before you buy."** Every feature exists to support that.

---

## 5. Feature set

### Must-have (v1 — shipping)
- Photo capture or gallery upload (consent-gated)
- Event + style pickers
- Three-up generation with auto-save
- Home feed of your generated looks with per-occasion filter chips
- Explore feed of curated inspiration (team-produced on consented test photos — never another user's face)
- Outfit detail (tags, head-to-toe breakdown, share, delete, "try this on me" regeneration)
- **AI stylist chat** — conversational "what do I wear to X?" with a scoped system prompt
- Profile + avatar + stats
- Privacy: consent screen, 7-day unsaved purge, export, delete-my-account, parental consent for 13–17
- Light mode only, Indian-first brand visuals

### Near-term (post-launch)
- Streaming chat responses
- Reference outfit → regenerate with a tweak ("same but in emerald", "remove the dupatta")
- Save-to-collection (boards for specific events)
- Better face preservation via InstantID / face-swap post-pass
- Tamil, Hindi, Marathi localization

### Later (deferred, not cut)
- Real social feed (follow, comment, like)
- Shoppable links — route saved looks to Myntra/Ajio SKUs
- In-app image editor (brightness, crop, small tweaks)
- Web client
- Push notifications
- Subscription + paid credits

---

## 6. Why now

Three forces converging in 2026 make Dressr possible today but not two years ago:

1. **Photorealistic face-preserved generation** — Gemini 2.5 Flash Image + newer diffusion stacks finally keep identity intact. Pre-2025, AI outputs looked uncannily like the user's cousin.
2. **Mobile compute + cheap inference** — Cloud-hosted generation at ~₹15 per look makes per-generation pricing viable.
3. **Indian D2C fashion maturity** — Myntra, Ajio, Nykaa, Mirraw, Peachmode, Libas have normalized high-frequency ethnic-wear shopping. Users now expect a *recommendation* alongside a catalog.

---

## 7. Differentiation

| Player | What they do | What they miss |
|---|---|---|
| Pinterest / Instagram | Infinite inspiration | Not you, not personalized, not occasion-gated |
| Myntra / Ajio | Catalog + recommendations | Shows models, not the user. Garment-first, not occasion-first. |
| Generic virtual try-on | One garment at a time | No styling, no head-to-toe, no jewelry/footwear/accessories |
| Stylebook / Cladwell | Wardrobe management | Requires manual input. No generation. Not Indian-first. |
| StyleDNA / Dressme.ai | AI styling | Western fashion. Weak face preservation. Not chat-native. |

**Dressr's moat**:
- Head-to-toe generation (garment + jewelry + footwear + accessories + setting) — not just "shirt on person".
- Indian + fusion fashion as the default, not a bolt-on.
- Chat-native stylist — the assistant is a first-class surface, not buried.
- Privacy done right from day one — biometric consent, retention policy, export/delete flows.

---

## 8. Brand & design principles

- **Colour**: primary `#185FA5`, a confident, trustworthy blue that reads as "tech + premium", not the saturated pinks / golds that dominate the Indian fashion space. Cool-grey neutrals (`#EEF1F5`) keep the surfaces modern.
- **Typography**: system sans, no decorative scripts. Fashion apps drown in Playfair Display and Didot; Dressr's calm sans is the *tool*, the clothes are the hero.
- **Iconography**: Lucide stroke icons. One consistent set, 1.5 px weight.
- **Tone**: warm, concise, never preachy. The stylist chat says "try a pastel linen kurta with tan loafers", not "embrace your inner modern raja".
- **Logo**: stylised coat-hanger whose hook becomes a four-point AI sparkle — fashion + generative in one silhouette.

---

## 9. Business model (speculative)

Dressr is launching free-with-limits. The monetization path we're watching:

1. **Freemium credits** — 5 generations / month free; unlimited via subscription (~₹199/month).
2. **Affiliate shopping** — "Buy this look" routes to partner SKUs on Myntra / Ajio / boutique stores. 5–12% affiliate cut per conversion.
3. **Stylist-as-a-service API** — B2B: fashion retailers embed Dressr generations on their PDP ("see this on you") for a per-call fee.
4. **Premium LLM tier** — chat with a higher-tier model for power users who want longer, more strategic wardrobe planning.

None of these ship in v1. v1 is ruthless about shipping the core loop — *generate, save, share, ask* — and measuring retention.

---

## 10. Success metrics

**Day-1 / Week-1**
- Signup → first generation conversion (target: 70%)
- First-session duration (target: 6+ min)

**Retention (North-Star)**
- **D30 generation** — % of signups that generate a second look on day 8–30. Target: 35%.

**Product health**
- Face-preservation score (internal, visual QA) — target: 85%+ "looks like them" after v1.1 face-swap post-pass
- p95 generation time — target: <25 s
- Chat turns per active session — target: 3+

**Trust**
- Consent-gate drop-off — target: <10% (if higher, the consent copy is scaring users; rewrite)
- Privacy-export / delete request rate — tracked, not minimized; every request should complete within SLA

---

## 11. Risks + mitigations

| Risk | Mitigation |
|---|---|
| **Face preservation is imperfect** — Gemini occasionally swaps identity on full-body shots | Tightened prompt (front-loaded IDENTITY LOCK). Planned InstantID post-pass (P2 work, ~1 week). |
| **Biometric data regulatory load** (DPDP, GDPR Art. 9, BIPA) | Consent before capture, 7-day auto-purge of unsaved photos, export + delete endpoints, audit log. Covered in [`docs/COMPLIANCE.md`](docs/COMPLIANCE.md). |
| **Cross-user face leakage** | Every query filtering on `user_id` at the ORM boundary. Curated content tier is team-produced on consented test photos only. |
| **Cost per generation scales with users** | Auto-save already caps generation frequency; freemium credits will formalize the cap post-launch. |
| **Indian fashion ≠ solved taxonomy** — outfits are culturally layered (region, community, generation) | Prompt library + seed data tuned by Indian designers; feedback loops via the stylist chat. |
| **Competition from Myntra / Ajio entering the space** | Speed + product focus. An affiliate catalog is not a stylist. Build the chat + per-user feed moat before they ship. |

---

## 12. Roadmap headline (12 months)

1. **Launch (Month 0)** — v1 ships to App Store + Play Store. Home, Create, Detail, Chat, Profile, Avatar, Explore.
2. **Month 1–2** — Face-preservation post-pass, streaming chat, localisation (Hindi + Tamil first).
3. **Month 3–4** — Regenerate-with-tweak, collections / boards, push notifications.
4. **Month 5–6** — Affiliate shopping partnerships, first paid tier.
5. **Month 7–9** — B2B styling-API pilot with one retail partner.
6. **Month 10–12** — Social layer (opt-in follow / share), web client, next-country expansion (Pakistan, Bangladesh, Sri Lanka have overlapping fashion vocabularies).

---

## 13. What Dressr is *not*

- Not a catalog / shopping app — we style, we don't sell (yet).
- Not a selfie filter — every output is a full outfit, not a face tweak.
- Not a social network — v1 has no follows, no comments, no public profiles. Every generated image is per-user-private.
- Not a global generic stylist — Indian + fusion fashion is the focus. Western-only competitors can keep their lane.
- Not "another ChatGPT wrapper" — the chat is one surface; the generation loop is the product.

---

## 14. One-line

> *Dressr turns one photo of you into head-to-toe outfit looks for every moment — and a stylist who answers back.*

— Veera Kumar, 2026-04-18
