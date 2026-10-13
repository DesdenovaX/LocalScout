# LocalScout 1.0.4

Prepared October 7, 2026. Android version code: **6**. Application ID: `com.itwrx.localscout`.

## Google Play release notes

Each language block is under 500 characters. Paste the blocks into the corresponding Play Console release-note fields.

```text
<en-US>
• Add places by holding the map and tapping +, even without photos.
• Get a nearby reminder to verify manual places with a live photo.
• Normal/High priorities, voice urgency detection, and colored reminder bells.
• Show on Map now centers on the selected place.
• Retry AI extraction from all photos with a compact button.
• Clearer English/Arabic alerts and improved Arabic text.
• Fixed startup, location, bottom navigation, onboarding, duplicate imports, and backup retention.
</en-US>
<ar>
• أضف مكانًا بالضغط المطوّل على الخريطة ثم +، حتى بدون صور.
• تذكير عند الاقتراب لتأكيد الأماكن المضافة يدويًا بصورة مباشرة.
• أولوية عادية أو عالية، مع اكتشاف الاستعجال صوتيًا وتلوين جرس التذكير.
• «إظهار على الخريطة» ينتقل الآن إلى المكان المحدد.
• أعد استخراج البيانات من جميع الصور بزر أصغر.
• إشعارات أوضح بالعربية والإنجليزية ونصوص عربية محسّنة.
• إصلاح بدء التشغيل والموقع وشريط التنقل وشاشة الترحيب وتكرار الاستيراد والاحتفاظ بالنسخ الاحتياطية.
</ar>
```

## Changes included

### Manual places and verification

- Long-press the main map to drop a pin and tap the small + popup to start a place at those coordinates.
- Save without a photo after filling the required name, category, and location.
- Display a localized (Manual Add) label until the place is verified.
- Within 100 meters, offer an English or Arabic reminder to add a live verification photo, independently of Explorer Mode and shopping items.
- Tapping the reminder opens that place for editing and launches the camera. Accepting a live place photo immediately saves it and removes the manual label. Gallery images, menu photos, and cancelled captures do not verify the place.
- Keep manual status through database reloads and backup/import. Update an open map card immediately after verification or deletion.
- Background reminders use previously granted background location permission; each manual place has a two-hour reminder cooldown.

### Shopping, Explorer Mode, and maps

- Use Normal and High priorities. Existing Medium/Low items become Normal; existing High items remain High.
- Detect English and Arabic urgency in voice input, remove urgency words from item names, and assign priority per item. Negated urgency stays Normal.
- Color the reminder bell green for Normal and red for High, with localized labels and accessibility information.
- Center Show on Map on the selected place, including repeat presses and delayed map loading.
- Fix Add Place locate-me and strengthen the current-location marker's visibility.
- Explain in both languages that Explorer Mode needs shopping-list items.
- Format nearby shopping alerts as a needed-item title followed by the shop category, name, and measured distance, using the current app language.

### Photos, localization, and layout

- Retry extraction from all place and menu photos together, with a compact action visible from the start and a spinner only for manual retries.
- Preserve user-entered names, merge phone/category/tag suggestions, and prevent stale extraction results from changing a replaced draft.
- Improve photo-card organization, payload limits, and processing feedback.
- Correct Arabic extraction messages, onboarding labels, and clipped «متابعة» text; restore the onboarding logo.
- Keep the profile icon physically on the right in both languages.
- Keep a consistent bottom dock above Android system navigation, including Add Place and returning from the camera; join Explore Nearby to the dock.
- Improve category/tag management spacing and directory presentation.
- Fix the startup map-layer identity crash.

### Backup and restore

- Prevent importing the same saved places repeatedly from creating duplicate entries.
- Keep one manual backup and one automatic backup for both local and cloud storage; replace older files after a successful new backup.
- Use scoped local storage instead of All files access. Shared local backup files can survive uninstall; restoring access after reinstall requires a one-time system file selection.
- Carry forward private Google Drive backup and recovery-key improvements. Public OAuth branding verification remains a separate Google Cloud setup step.

## Full history

See [CHANGELOG.md](CHANGELOG.md) for the full cumulative changelog, dates, and earlier verification records.
