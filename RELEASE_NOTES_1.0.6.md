# LocalScout 1.0.6

Prepared October 13, 2026. Android version code: **8**. Application ID: `com.itwrx.localscout`. Version 1.0.5 / code 7 has already been uploaded to Google Play, as confirmed by the publisher.

## Google Play release notes

Each language block is under 500 characters. Paste into the corresponding Play Console release-note field.

```text
<en-US>
• 27 offline How-to guides in Settings, with step-by-step screenshots, search, and image zoom.
• Beginner guide to creating a Google AI Studio API key, with help directly from AI settings.
• English and Egyptian Arabic instructions, including extra actions using the middle button.
• Clearer photo-review choices for place names and locations, with organized confirmation buttons.
• Updated compatible Android app components.
</en-US>
<ar>
• ٢٧ دليل في الإعدادات بالصور خطوة بخطوة، يشتغلوا من غير إنترنت، مع بحث وتكبير الصور.
• دليل إنشاء مفتاح Google AI Studio من أول مرة، وتقدر تفتحه من إعدادات الذكاء الاصطناعي.
• شرح بالإنجليزي والعربي المصري، وفيه استخدامات الزرار اللي في النص.
• ترتيب أوضح لاختيار اسم وموقع المكان بعد مراجعة الصورة، وأزرار تأكيد منظمة.
• تحديث مكونات التطبيق المتوافقة مع أندرويد.
</ar>
```

## Changes for this release

- Integrated the reviewed guides into Android Settings → How to. The reader includes 27 guides / 121 steps, grouped topics, bilingual search, screenshot highlights, full-screen image zoom, and internal guide links with Android Back navigation.
- Bundled guide text and 107 WebP images offline. Images total 7,494,386 bytes, reduced from 53,189,911 source bytes; 106 unique image contents are included. External HTTPS links still need internet access. Native builds use the checked-in assets without the review server or Python.
- Added a separate Google AI Studio guide for first-time users and a direct shortcut from AI & Voice settings. Relevant guides explain the middle button's camera/shutter, add-place, add-item, and voice actions.
- Organized photo identity review into separate name and location choices with a fixed Done/Cancel footer, theme/RTL support, and keyboard handling. A name choice is required before Done; blank manual names cannot be confirmed. Switching choices preserves manual edits.
- Applied Expo SDK 57 compatibility updates with `npx expo install --fix --npm`: Expo ~57.0.28, location ~57.0.21, sharing ~57.0.23, and splash screen ~57.0.10. React Native remains 0.86.3.

The source retains the R8 optimization, themed delete confirmations, compact place menu, conservative photo verification, thumbnail improvements, rating fixes, and restore/search normalization prepared for 1.0.5. This release does not claim that the older Play DEX warning has cleared; check the new uploaded bundle's metrics.

## Validation and publishing

See `RELEASE_PREPARATION_1.0.6.md` for current checks, the emulator APK, remaining live-service acceptance checks, and production signing steps. No AAB is generated during this preparation.
