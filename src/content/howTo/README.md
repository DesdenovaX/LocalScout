# LocalScout how-to guides

The Android Settings reader imports `guides.json` and `images.ts` here. All guide text and statically required WebP screenshots are bundled, so the reader works without localhost or an internet connection. HTTPS help links open in the system browser.

The reviewed source remains in `docs/how-to-draft`. To update it:

1. Edit `docs/how-to-draft/write-guides.cjs` and run it.
2. Run `node scripts/package-how-to-guides.cjs` with Python/Pillow available. Set `LOCALSCOUT_GUIDE_PYTHON` when Python is outside PATH.
3. Check the generated text, image quality, source attribution, and native reader on the emulator.

Commit the generated JSON, TypeScript image manifest, and `assets/how-to` images. Building a fresh checkout requires no Python or guide-review server. The packager selects only images used by English/Arabic and light/dark combinations, resizes wide screenshots to 900 pixels, and encodes WebP at quality 90.

Guide notes omit review-only capture diagnostics. Gallery examples and the voice review form remain labelled as examples. Steps without an available genuine screenshot remain text only. Storefront image attribution and license links appear in the reader; see `assets/how-to/PHOTO_CREDITS.txt`.
