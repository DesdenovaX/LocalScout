# LocalScout 1.0.5

Historical draft. The publisher confirmed that 1.0.5 / code 7 was uploaded. Later guide and popup work is now assigned to 1.0.6 / code 8; use `RELEASE_NOTES_1.0.6.md` for the next upload. This draft does not establish the contents of the previously uploaded bundle.

Prepared October 13, 2026. Android version code: **7**. Application ID: `com.itwrx.localscout`.

## Google Play release notes

Each language block is under 500 characters. Paste into the corresponding Play Console release-note field.

```text
<en-US>
• Offline How-to guides in Settings, with screenshots and a beginner Google AI Studio key guide.
• Better performance and reduced app code size.
• Stronger live-photo verification for manual places.
• Clearer photo name/location review and category/tag suggestions.
• Themed delete confirmations and a smaller place menu.
• Improved Arabic layout, photo processing, ratings, and restored search.
</en-US>
<ar>
• شرح بالصور في الإعدادات يشتغل من غير إنترنت، ودليل إنشاء مفتاح Google AI Studio من أول مرة.
• أداء أحسن وحجم كود أقل.
• تحقق أقوى بصورة مباشرة للأماكن اليدوية.
• مراجعة أوضح لاسم وموقع المكان واقتراح التصنيفات والعلامات من الصور.
• تأكيد حذف بألوان التطبيق وقائمة مكان أصغر.
• تحسين العرض بالعربي ومعالجة الصور والتقييمات والبحث بعد استعادة النسخة الاحتياطية.
</ar>
```

## Changes since 1.0.4

- Added 27 offline how-to guides in Settings, with bilingual English/Egyptian Arabic steps, search, illustrated examples, screenshot zoom, and direct API-key help from AI and voice.

- Rebuilt restored place search fields inside the restore transaction so category/tag search and shopping-place matches remain available after recovering a backup.
- Enabled R8 optimization, code shrinking, obfuscation, and resource shrinking for release builds. The preview build now inherits those release settings, with debug signing for emulator installation.
- Retained the notification sound that JavaScript resolves by resource name, and removed redundant Reanimated keep rules.
- Reduced measured uncompressed DEX from 37,903,152 bytes across five files to 10,288,412 bytes in one file in the 1.0.5 optimized emulator build (approximately 72.9%). This is a DEX measurement, not the complete download size or a Play optimization score.
- Improved place thumbnail downscaling, disk caching, and image recycling; excluded generated Android output from Metro watching.
- Require usable visual place evidence and accurate live-capture GPS for manual-place verification. Gallery/menu images and unrelated or unreadable photos do not provide live verification.
- Let users review conflicting photo names, keep saved details, use the photo name, or enter a name manually. Offer capture-location updates and category/tag suggestions without inventing coordinates from AI output.
- Apply verification when the user saves. Removing evidence, changing the name, moving away from the capture location, or replacing the draft prevents stale verification.
- Added themed confirmation for destructive actions, including place/photo deletion, category/tag removal, shopping deletion/completion, rating/note clearing, API-key erasure, cloud-backup deletion, and reset actions. Dismissal cancels; confirmation also appears above existing native photo/list modals.
- Replaced the oversized place action buttons with compact icon rows, comfortable touch targets, a separate destructive row, and Arabic alignment. Positioned the menu below the header with an opaque themed background.
- Prevented cleared ratings from returning through the legacy rating fallback or accidentally saving unsaved note deletions.

## Validation and build handoff

See [RELEASE_PREPARATION_1.0.5.md](RELEASE_PREPARATION_1.0.5.md) for checks, emulator evidence, and the remaining publisher steps. No AAB is generated as part of this preparation.
