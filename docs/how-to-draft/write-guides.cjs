/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const pair = (en, ar) => ({ en, ar });
const step = (en, ar, shot, target = '') => ({ text: pair(en, ar), shot, target });
const externalStep = (en, ar, url, labelEn, labelAr, shot = null) => ({ ...step(en, ar, shot), link: { url, label: pair(labelEn, labelAr) } });
const guide = (id, group, titleEn, titleAr, introEn, introAr, steps, noteEn = '', noteAr = '') => ({
  id, group, title: pair(titleEn, titleAr), intro: pair(introEn, introAr), steps, note: pair(noteEn, noteAr), status: 'draft',
});
const groups = {
  basics: pair('Getting started', "أول خطواتك"), places: pair('Places and photos', "الأماكن والصور"),
  finding: pair('Finding and using places', "دوّر على أماكنك واستخدمها"), shopping: pair('Shopping and reminders', "احتياجاتك والتذكيرات"),
  settings: pair('Preferences and organization', "الإعدادات والترتيب"), backup: pair('Backup and sharing', "النسخ والمشاركة"),
  cleanup: pair('Delete and troubleshoot', "مسح البيانات وحلّ المشاكل"),
};
const guides = [
  guide('first-run', 'basics', 'Start using LocalScout', "ابدأ مع لوكال سكاوت",
    'Choose your language and appearance, then complete the first-run setup.', "اختار اللغة وشكل التطبيق، وكمّل الإعدادات أول مرة تفتحه.", [
      step('Choose English or العربية and a theme, then tap Continue.', "اختار «العربية» أو English، وحدد المظهر اللي يناسبك، وبعدين دوس «متابعة».", 'welcome', 'Continue'),
      step('Read the permission explanations and tap Continue.', "اقرا شرح الأذونات اللي التطبيق محتاجها، وبعدين دوس «متابعة».", 'permissions', 'Continue'),
      step('Allow the permissions you need when Android asks. You can change them later in phone Settings.', "لما Android يطلب إذن، اسمح بالأذونات اللي هتحتاجها. تقدر تغيّرها بعدين من إعدادات الموبايل.", 'permission-location'),
      step('Enter your own AI API key, or choose Skip for now to enter place details manually.', "اكتب مفتاح API بتاعك، أو دوس «تخطَّ الآن» لو هتدخل بيانات الأماكن بنفسك.", 'ai-setup', 'Skip for now'),
      step('Use Map, Shopping, Directory, and Settings to switch sections. The middle + opens Add place on these screens; in Shopping it adds an item. In the place form it becomes a camera button; in an open shopping form it becomes a microphone.', "اتنقل بين الخريطة واحتياجاتي والدليل والإعدادات. زر + اللي في النص بيفتح إضافة مكان؛ في احتياجاتي بيضيف حاجة للقائمة. جوّه بيانات المكان بيتحوّل لكاميرا، وجوّه نموذج الاحتياج بيتحوّل لميكروفون.", 'map'),
    ], 'Automatic photo extraction needs an API key and internet access. Manual entry is available without them.', "قراءة بيانات الصور تلقائيًا محتاجة مفتاح API وإنترنت. تقدر تضيف البيانات بنفسك من غيرهم."),
  guide('manual-place', 'places', 'Save a place without a photo', "احفظ مكان من غير صورة",
    'Add a place directly from a point on the map.', "ضيف مكان باختيار نقطة على الخريطة.", [
      step('Open Map and press and hold the location you want to save.', "افتح الخريطة، ودوس دوسة طويلة على المكان اللي عايز تحفظه.", 'map'),
      step('Tap the small + beside the new pin.', "دوس علامة + الصغيرة جنب الدبوس الجديد.", 'manual-pin'),
      step('Enter the place name and check the pin. A photo is optional for a manual place. To attach a live place photo, use the middle camera button.', "اكتب اسم المكان واتأكد إن الدبوس في موقعه الصح. مش لازم تضيف صورة دلوقتي. لو حبيت تصوّر المكان مباشرة، استخدم زر الكاميرا اللي في النص.", 'add-manual-top', 'Place name'),
      step('Choose a category and add useful tags or contact details.', "اختار تصنيف، وضيف علامات للبحث أو بيانات التواصل اللي هتفيدك.", 'add-manual-bottom', 'Type a keyword or category'),
      step('Tap Save. The place appears with the Manual Add label until verified.', "دوس «حفظ». هتلاقي المكان متعلّم عليه «إضافة يدوية» لحد ما تتأكد منه بصورة مباشرة.", 'manual-place-saved'),
    ]),
  guide('photo-place', 'places', 'Add a place with photos', "ضيف مكان بالصور",
    'Use storefront photos to help fill in a place’s details.', "صور واجهة المكان بتساعد التطبيق يقترح اسمه وبياناته.", [
      step('Open Add from Map. The large middle Capture button opens the camera directly. Or tap Place to choose Capture or Gallery.', "افتح الإضافة من الخريطة. الزر الكبير اللي في النص بيفتح الكاميرا مباشرة. أو دوس «المكان» علشان تختار التصوير أو صورة من المعرض.", 'photo-source', 'Capture'),
      step('In the camera preview, tap the middle camera button to take a clear storefront photo. For a saved image, use Place → Gallery instead.', "في معاينة الكاميرا، دوس زر الكاميرا اللي في النص علشان تصوّر الواجهة بوضوح. لو الصورة موجودة عندك، استخدم «المكان» وبعدها «المعرض».", 'verification-camera', 'Capture'),
      step('Review the image. Use Full photo or Crop, then tap Use photo.', "راجع الصورة. اختار تستخدمها كاملة أو تقصّ الجزء اللي محتاجه، وبعدين دوس زر استخدام الصورة.", 'photo-review', 'Use photo'),
      step('Review any extracted suggestions, or fill in the details manually. Complete missing fields.', "راجع الاقتراحات لو التطبيق قدر يطلع بيانات من الصورة. أو اكتب البيانات بنفسك وكمّل اللي ناقص.", 'photo-name-applied'),
      step('Check the map pin and tap Save.', "اتأكد إن دبوس المكان في موقعه الصح، وبعدين دوس «حفظ».", 'add-save', 'Save'),
    ], 'Review suggestions before saving. A gallery image can supply details but does not verify a manual place as a live capture.', "راجع الاقتراحات قبل ما تحفظ. صورة المعرض ممكن تساعد في البيانات، بس مش بتأكد المكان اليدوي كصورة اتاخدت في المكان دلوقتي."),
  guide('verify-place', 'places', 'Verify a manually added place', "اتأكد من مكان ضفته يدويًا",
    'Review a live storefront photo and its capture location before saving verification.', "راجع صورة واخدها بالكاميرا وإنت عند المكان، وموقع التقاطها، قبل ما تحفظ التأكيد.", [
      step('Open the manual place, open the three-dot menu, and tap Edit.', "افتح المكان اللي ضفته يدويًا، ودوس على التلات نقط، وبعدين «تعديل».", 'verification-menu', 'Edit'),
      step('While at the place, use the middle camera button to open the camera; in its preview, tap it again to take a live photo with the business name readable.', "وإنت عند المكان، دوس زر الكاميرا اللي في النص علشان تفتح التصوير. جوّه المعاينة دوس عليه تاني علشان تصوّر الواجهة، وخلي اسم المكان باين ومقروء.", 'verification-camera', 'Capture'),
      step('When Review photo details appears, compare the saved name with the name visible in the photo.', "لما تظهر «مراجعة بيانات الصورة»، قارن الاسم المحفوظ بالاسم اللي باين في الصورة.", 'identity-review'),
      step('Choose the saved name, the photo name, or manual entry. Choose the saved pin or photo GPS when offered, then tap Done to apply both choices.', "اختار الاسم المحفوظ، أو اسم الصورة، أو اكتب الاسم بنفسك. اختار الموقع المحفوظ أو GPS الصورة لو متاح، وبعدين دوس «تم» علشان تطبّق الاتنين.", 'identity-name-selected', 'Done'),
      step('Review suggestions and the verification message. Save accepted evidence; if it says suggestions only, take a suitable live photo with accurate GPS.', "راجع الاقتراحات ورسالة حالة التحقق. لو الصورة اتقبلت للتأكيد، دوس «حفظ». لو التطبيق بيقول للاقتراحات بس، صوّر واجهة المكان مباشرة مع GPS دقيق.", 'verification-status'),
    ], 'Verification needs suitable live storefront evidence and accurate capture GPS within 100 m of the chosen pin. Unrelated, unreadable, gallery-only, and menu photos do not provide live verification. This draft illustrates the shared name dialog and suggestions-only status with a real gallery example; it does not show successful live-GPS verification.', "تأكيد المكان محتاج صورة واضحة لواجهته واخدها بالكاميرا وإنت هناك، وGPS دقيق على بُعد ١٠٠ متر أو أقل من الموقع اللي اخترته. صورة مكان تاني، أو صورة مش مقروءة، أو صور المعرض والمنيو لوحدها، مش بتأكد المكان. نافذة الاسم ورسالة الحالة هنا موضّحين بمثال حقيقي من المعرض؛ الصور دي مش بتعرض نجاح التأكيد بالكاميرا وGPS."),
  guide('photo-name-review', 'places', 'Review photo names and suggestions', "راجع الاسم والاقتراحات من الصورة",
    'Choose which name belongs to the place when a suitable photo supplies different details.', "لو الصورة طلّعت اسم مختلف، اختار الاسم اللي يخص المكان فعلًا.", [
      step('Attach a readable storefront image and review the extracted suggestions.', "ضيف صورة واضحة لواجهة المكان، وراجع البيانات اللي التطبيق اقترحها منها.", 'gallery'),
      step('Compare the saved name with the name visible in the photo.', "قارن الاسم المحفوظ بالاسم اللي باين في الصورة.", 'identity-review'),
      step('Select Keep saved name, Use photo name, or Enter name manually. Your choice is applied only after Done.', "اختار «خلي الاسم المحفوظ»، أو «استخدم الاسم من الصورة»، أو «اكتب الاسم بنفسك». الاختيار بيتطبّق لما تدوس «تم».", 'identity-review'),
      step('For manual entry, type the name you want and tap Done.', "لو اخترت الإدخال اليدوي، اكتب الاسم اللي عايزه وبعدين دوس «تم».", 'identity-manual-entry', 'Done'),
      step('Review the location in the popup and tap Done. Review category/tag suggestions in the form, then save the place.', "راجع الموقع في النافذة ودوس «تم». بعدين راجع التصنيفات والعلامات المقترحة في بيانات المكان واحفظه.", 'photo-suggestions'),
    ], 'The popup is a current real AI response to a gallery image. Gallery images can suggest details but cannot provide live-GPS verification.', "نافذة المراجعة هنا نتيجة حقيقية لقراءة صورة من المعرض بالذكاء الاصطناعي في النسخة الحالية. صور المعرض ممكن تقترح بيانات، بس مش بتأكد إن الصورة اتاخدت في المكان بموقع GPS مباشر."),
  guide('photos-menu', 'places', 'Manage photos and menu pictures', "رتّب صور المكان والمنيو",
    'Keep place photos separate from menus, price lists, and service lists.', "خلّي صور واجهة المكان منفصلة عن صور المنيو والأسعار والخدمات.", [
      step('Open the place menu and tap Edit.', "افتح قائمة المكان، ودوس «تعديل».", 'place-menu', 'Edit'),
      step('Use Place for storefront pictures and Menu for menus or price lists. The middle camera button opens place capture directly. After choosing Menu → Capture, the middle button takes a menu photo in the preview.', "استخدم «المكان» لصور الواجهة، و«المنيو» للأسعار والخدمات. زر الكاميرا اللي في النص بيفتح تصوير المكان مباشرة. لو اخترت «المنيو» وبعدها «التقاط»، الزر اللي في النص بيصوّر المنيو جوّه المعاينة.", 'photo-source'),
      step('Review each picture and tap Use photo to attach it.', "راجع كل صورة، وبعدين دوس زر استخدام الصورة علشان تضيفها.", 'photo-review', 'Use photo'),
      step('Tap a saved photo to inspect it. Use its Delete photo control to remove it and confirm.', "دوس على صورة محفوظة علشان تشوفها. لو عايز تشيلها، دوس زر حذف الصورة وأكّد الحذف.", 'photo-delete-confirm'),
      step('Tap Save to keep your edits.', "دوس «حفظ» علشان تحتفظ بالتعديلات.", 'add-save', 'Save'),
    ], 'You can attach up to five Place photos and five Menu photos. The form may reserve a live-photo slot for manual verification.', "تقدر تضيف لحد ٥ صور للمكان و٥ صور للمنيو. التطبيق ممكن يسيب مكان لصورة مباشرة علشان تأكيد المكان اليدوي."),
  guide('directory', 'finding', 'Find a saved place', "دوّر على مكان حفظته",
    'Search your directory by name, category, or tag.', "ابحث في الدليل باسم المكان أو تصنيفه أو علامة ضفتها له.", [
      step('Open Directory to see your saved places and common categories/tags.', "افتح الدليل علشان تشوف الأماكن اللي حفظتها والتصنيفات والعلامات اللي بتستخدمها.", 'directory'),
      step('Type a search term, or tap a category or tag.', "اكتب كلمة في البحث، أو دوس على تصنيف أو علامة.", 'directory-search', 'Search'),
      step('Use Filter and letter choices to narrow the results.', "استخدم الفلتر واختيارات الحروف علشان تقلّل النتائج وتوصل للمكان أسرع.", 'directory-filter'),
      step('Tap a place card to open its photos and details.', "دوس على كارت المكان علشان تشوف صوره وتفاصيله.", 'place-details'),
    ]),
  guide('map-tools', 'finding', 'Search and explore the map', "دوّر واستكشف على الخريطة",
    'Find your saved places, choose a map style, and browse places around you.', "شوف أماكنك المحفوظة، وغيّر شكل الخريطة، واتفرّج على الأماكن القريبة منك.", [
      step('Open Map and enter a saved name, category, or tag in Search.', "افتح الخريطة، واكتب اسم مكان محفوظ أو تصنيف أو علامة في البحث.", 'map-search', 'Search'),
      step('Use Locate me to return to your position, or Reset north to restore the map orientation.', "استخدم زر تحديد موقعك علشان ترجع لمكانك، أو «إرجاع الشمال» علشان ترجع اتجاه الخريطة.", 'map', 'Locate me'),
      step('Open Map styles and choose 3D, OSM Carto, or Satellite.', "افتح «أنماط الخريطة»، واختار 3D أو OSM Carto أو Satellite.", 'map-styles'),
      step('Tap or slide up Explore nearby to see saved places within 3 km.', "دوس على استكشاف الأماكن القريبة أو اسحب الجزء ده لفوق، علشان تشوف أماكنك المحفوظة في نطاق ٣ كم.", 'map-nearby'),
      step('Tap a nearby saved place to open its details and contact controls.', "دوس على مكان قريب علشان تفتح تفاصيله وأزرار التواصل.", 'place-details'),
    ], 'Search and Explore nearby show your saved places. Location permission is needed for your current position; map imagery needs network access.', "البحث واستكشاف القريب بيعرضوا الأماكن اللي إنت حفظتها. تحديد موقعك محتاج إذن الموقع، وتحميل الخريطة محتاج إنترنت."),
  guide('directions', 'finding', 'Locate a place and get directions', "شوف موقع المكان وطريق الوصول",
    'See the saved pin in LocalScout or open it in your maps app.', "شوف موقع المكان في لوكال سكاوت، أو افتحه في تطبيق الخرائط.", [
      step('Open a saved place from Directory or its map pin.', "افتح المكان من الدليل أو من الدبوس بتاعه على الخريطة.", 'place-details'),
      step('Tap Show on Map to center LocalScout on the saved location.', "دوس زر إظهار المكان على الخريطة علشان لوكال سكاوت يودّيك لموقعه المحفوظ.", 'place-details', 'Show on Map'),
      step('For route directions, open the place again and tap Open in Google Maps.', "لو عايز طريق الوصول، افتح المكان تاني ودوس زر فتحه في خرائط Google.", 'place-details', 'Open in Google Maps'),
    ], 'Check the destination in the external maps app before starting navigation.', "اتأكد من الوجهة في تطبيق الخرائط قبل ما تبدأ توجيه الطريق."),
  guide('contact-share', 'finding', 'Call, WhatsApp, or share a place', "اتصل بالمكان أو شاركه",
    'Use the saved contact details and place sharing controls.', "استخدم أرقام التواصل المحفوظة، أو ابعت بيانات المكان لحد.", [
      step('Open the place and find its saved phone numbers.', "افتح المكان وشوف أرقام التليفون المحفوظة فيه.", 'place-contact'),
      step('Tap the call button to open the phone app, or WhatsApp when available for that number.', "دوس زر الاتصال علشان تفتح تطبيق التليفون، أو زر واتساب لو متاح للرقم ده.", 'place-contact'),
      step('To share the place, open the three-dot menu and tap Share via WhatsApp.', "علشان تشارك المكان، افتح قائمة التلات نقط ودوس «مشاركة على واتساب».", 'place-menu', 'Share via WhatsApp'),
      step('Choose the destination in the system share screen and review before sending.', "اختار هتبعت لمين أو على أنهي تطبيق من شاشة المشاركة، وراجع المحتوى قبل الإرسال.", 'place-share'),
    ], 'Contact buttons depend on saved phone data. WhatsApp is offered only for compatible numbers.', "أزرار التواصل بتعتمد على الأرقام اللي حفظتها. زر واتساب بيظهر للأرقام المناسبة بس."),
  guide('notes-ratings', 'finding', 'Add notes and ratings', "ضيف ملاحظات وتقييمات",
    'Keep notes about a place and rate quality and price separately.', "اكتب ملاحظاتك عن المكان، وقيّم الجودة والسعر كل واحد لوحده.", [
      step('Open the place and choose your Quality Rating and Price Rating using the stars.', "افتح المكان، واختار تقييم الجودة وتقييم السعر بالنجوم.", 'place-details'),
      step('Open the three-dot menu and tap Notes.', "افتح قائمة التلات نقط ودوس «الملاحظات».", 'place-menu', 'Notes'),
      step('Write a private or public note in the appropriate field, then tap Save.', "اكتب ملاحظة خاصة أو عامة في الخانة المناسبة، وبعدين دوس «حفظ».", 'place-notes', 'Save'),
      step('To remove a rating, use its clear control and confirm. Clearing saved notes also needs confirmation.', "لو عايز تشيل تقييم، دوس زر مسحه وأكّد. مسح الملاحظات المحفوظة بيحتاج تأكيد برضه.", 'rating-clear-confirm'),
    ], 'Private notes stay private; public notes can be included when sharing place entries.', "ملاحظاتك الخاصة بتفضل ليك إنت بس. الملاحظات العامة ممكن تتضاف لما تشارك بيانات المكان."),
  guide('shopping-lists', 'shopping', 'Create and manage shopping lists', "اعمل قوائم لاحتياجاتك ورتّبها",
    'Organize needs into named lists.', "قسّم احتياجاتك على قوائم، وسمّي كل قائمة باسم يناسبها.", [
      step('Open Shopping and tap the current list name.', "افتح «احتياجاتي»، ودوس على اسم القائمة الحالية.", 'shopping'),
      step('Tap New list (+), enter a name, and tap Save.', "دوس علامة + لإضافة قائمة، واكتب اسمها، وبعدين دوس «حفظ».", 'list-create', 'Save'),
      step('Select a list to show its items; use Edit beside a list to rename it.', "اختار قائمة علشان تشوف اللي فيها. لو عايز تغيّر اسمها، دوس «تعديل» جنبها.", 'list-picker'),
      step('Use Delete beside a list and confirm to remove it.', "لو عايز تمسح قائمة، دوس «حذف» جنبها وأكّد الحذف.", 'list-delete-confirm'),
    ], 'The app keeps at least one shopping list. Deleting a list also removes its items.', "التطبيق بيخلّي عندك قائمة واحدة على الأقل. لما تمسح قائمة، الحاجات اللي جواها بتتمسح معاها."),
  guide('shopping-item', 'shopping', 'Add and edit an item', "ضيف حاجة محتاجها وعدّلها",
    'Record an item and link it to the type of place that supplies it.', "سجّل الحاجة اللي محتاجها، واربطها بنوع المكان اللي تقدر تلاقيها فيه.", [
      step('Open the desired shopping list and tap Add item, or the middle + button.', "افتح القائمة اللي عايز تضيف فيها، ودوس «إضافة احتياج» أو علامة + اللي في النص.", 'shopping', 'Add item'),
      step('Enter the item name and choose a matching category or tag suggestion.', "اكتب اسم الحاجة اللي محتاجها، واختار التصنيف أو العلامة المناسبة من الاقتراحات.", 'item-form-top'),
      step('Set the quantity and choose Normal or High priority.', "حدد الكمية، واختار الأولوية «عادية» أو «عالية».", 'item-form-bottom'),
      step('For a due-date reminder, tap Due date, choose the day, and confirm in the date picker.', "لو عايز تذكير في يوم معين، دوس «ميعاد»، واختار اليوم وأكّد الاختيار.", 'due-date'),
      step('Tap Save. Use Edit on the saved item to change its details.', "دوس «حفظ». لو عايز تغيّر التفاصيل بعد كده، دوس «تعديل» على الحاجة المحفوظة.", 'shopping-item-saved'),
      step('Tap Show saved places to find places matching the item.', "دوس «عرض الأماكن المحفوظة» علشان تشوف الأماكن المناسبة للحاجة دي.", 'shopping-matches'),
    ]),
  guide('shopping-voice', 'shopping', 'Add items with your voice', "ضيف احتياجاتك بصوتك",
    'Save a valid API key first. Dictate one item to review its fields before saving; multiple recognized items are added directly to the selected list.', "احفظ مفتاح API شغّال الأول. لو قلت حاجة واحدة، هتراجع خاناتها قبل الحفظ؛ لو قلت كذا حاجة، هيتضافوا مباشرة للقائمة اللي اخترتها.", [
      step('In Shopping, tap the middle + to open the item form. The same middle button changes to a microphone: tap it to open voice entry.', "في «احتياجاتي»، دوس علامة + اللي في النص علشان تفتح نموذج الإضافة. نفس الزر بيتحوّل لميكروفون؛ دوس عليه علشان تضيف بصوتك.", 'voice-form'),
      step('Allow microphone/speech access when asked and speak clearly, pausing between items.', "اسمح باستخدام الميكروفون أو التعرّف على الكلام لو الموبايل طلب منك. اتكلم بوضوح، وسيب وقفة صغيرة بين كل حاجة والتانية.", 'voice-dialog'),
      step('For a single item, review the editable name, quantity, category, and priority. For multiple items, review them in the list after they are added.', "لو حاجة واحدة، راجع الاسم والكمية والتصنيف والأولوية في النموذج. لو كذا حاجة، راجعهم في القائمة بعد ما يتضافوا.", 'voice-review'),
      step('Tap Save after reviewing a single item. Multiple recognized items are already in the list; edit them there if needed.', "لو حاجة واحدة، راجعها وبعدين دوس «حفظ». لو كذا حاجة، هتلاقيهم اتضافوا للقائمة؛ عدّلهم هناك لو محتاج.", 'voice-review', 'Save'),
    ], 'The app requires a saved API key and a working speech service. Say urgent needs clearly and check the priority. The review-form capture is a manually entered illustration of the shared editable fields, not a completed dictation result.', "الإدخال بالصوت محتاج مفتاح API محفوظ وخدمة تعرّف على الكلام شغّالة. لو حاجة مستعجلة، قول ده بوضوح وراجع الأولوية. صورة نموذج المراجعة مثال مدخول يدويًا لتوضيح الخانات؛ مش نتيجة إملاء مكتملة."),
  guide('reminders', 'shopping', 'Use nearby reminders and Explorer Mode', "شغّل تذكيرات الأماكن القريبة",
    'Receive reminders near saved places that match your shopping needs.', "خد تذكير لما تقرّب من مكان حفظته وبتلاقي فيه حاجة محتاجها.", [
      step('Save at least one shopping item and keep its reminder bell enabled.', "احفظ حاجة واحدة على الأقل في احتياجاتك، وسيب جرس التذكير بتاعها شغّال.", 'shopping-item-saved'),
      step('Turn on Explorer Mode and read its explanation of background location.', "شغّل «وضع الاستكشاف»، واقرا شرح استخدام الموقع في الخلفية.", 'explorer-intro'),
      step('Allow notifications and the required location access when prompted.', "اسمح بالإشعارات والوصول للموقع بالشكل المطلوب لما الموبايل يسألك.", 'permission-background'),
      step('Set your nearby alert range and sound in Settings → Notifications.', "افتح الإعدادات، وبعدين الإشعارات، علشان تختار مسافة التنبيه وصوته.", 'notifications'),
      step('Turn Explorer Mode off or disable an item/list bell when you do not want those reminders.', "لو مش عايز التذكيرات دي، اقفل وضع الاستكشاف أو جرس الحاجة أو القائمة.", 'shopping-item-saved'),
    ], 'Explorer Mode needs shopping items. Manual-place verification reminders are a separate nearby reminder. Permission dialogs can differ between Android versions.', "وضع الاستكشاف محتاج حاجات محفوظة في قوائم احتياجاتك. تذكير تأكيد الأماكن اليدوية تنبيه منفصل. شكل طلب الأذونات ممكن يختلف حسب إصدار Android."),
  guide('complete-delete-item', 'shopping', 'Complete or remove a shopping item', "علّم إنك خلصت حاجة أو امسحها",
    'Review the confirmation before removing an item from your active list.', "راجع رسالة التأكيد قبل ما تشيل حاجة من قائمتك.", [
      step('Open Shopping and find the item.', "افتح «احتياجاتي»، ودوّر على الحاجة اللي عايز تشيلها.", 'shopping-item-saved'),
      step('Tap the complete/check control when done, or Delete to remove it.', "لو خلصت الحاجة، دوس علامة الصح. ولو عايز تمسحها، دوس «حذف».", 'shopping-item-saved'),
      step('Read the confirmation. Confirm to proceed or choose Cancel to keep the item.', "اقرا رسالة التأكيد. أكّد لو عايز تكمل، أو دوس «إلغاء» علشان تسيب الحاجة في القائمة.", 'item-delete-confirm'),
    ]),
  guide('appearance', 'settings', 'Change language and appearance', "غيّر اللغة وشكل التطبيق",
    'Use English/Arabic and the theme you prefer.', "اختار العربي أو الإنجليزي، والمظهر اللي ترتاح له.", [
      step('Open Settings and tap Appearance.', "افتح الإعدادات، ودوس «المظهر».", 'settings', 'Appearance'),
      step('Choose EN for English or AR for Arabic.', "اختار EN للإنجليزي، أو AR للعربي.", 'appearance'),
      step('Choose System, Light, or Dark. The app updates to your choice.', "اختار مظهر النظام، أو «فاتح»، أو «داكن». شكل التطبيق هيتغيّر حسب اختيارك.", 'appearance'),
    ]),
  guide('google-ai-key', 'settings', 'Create a Google AI Studio API key from scratch', "اعمل مفتاح Google AI Studio من أول مرة",
    'Start with a Google account, create or find your Gemini key, and connect it to LocalScout. No coding or Android Studio is needed.', "لو عمرك ما استخدمت AI Studio، ابدأ من هنا. هنوضح حساب Google والمشروع والمفتاح، وبعدين تضيفه للتطبيق. مش محتاج برمجة أو Android Studio.", [
      externalStep('Open Google AI Studio in your browser. Sign in with your Google account; create an account first if you do not have one.', "افتح Google AI Studio في المتصفح، وسجّل دخول بحساب Google بتاعك. لو معندكش حساب، اعمل حساب Google الأول.", 'https://aistudio.google.com/', 'Open Google AI Studio', 'افتح Google AI Studio'),
      externalStep('On your first visit, read the terms and decide whether to accept them. If Google says the service is unavailable, check the 18+ age requirement, account age verification, and supported regions.', "أول مرة، اقرا الشروط واختار توافق عليها لو مناسبة ليك. لو الخدمة مش متاحة، راجع شرط السنّ ١٨ سنة أو أكتر، وتأكيد السنّ في حساب Google، والبلدان المدعومة.", 'https://ai.google.dev/gemini-api/docs/available-regions', 'Check access requirements', 'راجع شروط إتاحة الخدمة'),
      externalStep('Open Get API key or Dashboard → API Keys. A project is the workspace that owns the key and its usage limits; you do not need to build an app there.', "افتح Get API key أو Dashboard وبعدها API Keys. المشروع هو المساحة اللي المفتاح وحدود استخدامه تابعين لها؛ مش مطلوب تعمل تطبيق هناك.", 'https://aistudio.google.com/apikey', 'Open API Keys', 'افتح صفحة API Keys', 'google-ai-api-keys'),
      externalStep('New users may already have a default project and key. Use that key, or click Create API key for a new one. In the dialog, name it LocalScout and choose your project.', "لو أول مرة، ممكن تلاقي مشروع ومفتاح جاهزين. استخدم المفتاح الموجود، أو دوس Create API key علشان تعمل واحد جديد. في النافذة، سمّيه LocalScout واختار المشروع بتاعك.", 'https://ai.google.dev/gemini-api/docs/get-started#1-get-an-api-key', 'Google’s key creation instructions', 'شرح Google لإنشاء المفتاح', 'google-ai-create-key'),
      externalStep('If no project is listed, open Projects → Create a new project, name it LocalScout, and tap Create project. Return to API Keys. If you already have a Cloud project, use Import projects. Click Create key after selecting it.', "لو مفيش مشروع ظاهر، افتح Projects وبعدها Create a new project، وسمّيه LocalScout ودوس Create project. بعدين ارجع API Keys. لو عندك مشروع Google Cloud، استخدم Import projects. بعد اختيار المشروع، دوس Create key.", 'https://ai.google.dev/gemini-api/docs/api-key#google-cloud-projects', 'Project setup and permissions', 'إعداد المشروع وصلاحياته', 'google-ai-create-project'),
      externalStep('Open your key and use Copy. Keep it private. Use a fresh AI Studio key; old keys marked Unrestricted or Blocked need attention. Creating a key does not require upgrading to paid billing.', "افتح المفتاح ودوس Copy. احتفظ بيه لنفسك. استخدم مفتاح جديد من AI Studio؛ المفاتيح القديمة المكتوب عليها Unrestricted أو Blocked ممكن ماتشتغلش. إنشاء المفتاح مش محتاج ترقية مدفوعة.", 'https://ai.google.dev/gemini-api/docs/api-key', 'Key help from Google', 'مساعدة Google للمفاتيح'),
      step('Return to LocalScout. Open Settings → AI and voice. Choose Google Gemini, paste the copied key into the API key field, and tap Save.', "ارجع لوكال سكاوت. افتح الإعدادات وبعدها «الذكاء والصوت». اختار Google Gemini، والصق المفتاح في خانة API key، وبعدين دوس «حفظ».", 'ai-settings'),
      step('Open a place with a clear storefront photo, tap Retry AI, and review the suggestions. If it fails, check the saved key, internet, and usage limits.', "افتح مكان فيه صورة واضحة لواجهته، ودوس إعادة المحاولة بالذكاء الاصطناعي، وراجع الاقتراحات. لو ما اشتغلتش، راجع المفتاح المحفوظ والإنترنت وحدود الاستخدام.", 'add-photo-details', 'Retry AI'),
    ], 'Free-tier access and limits depend on the model and account. Paid billing is optional and can incur charges. For a creation-permission error, use a personal project you own or ask your organization administrator. The external steps link to Google’s current instructions. AI Studio screenshots show the real overview and creation dialogs only; no project or key was created. Project loading returned a network error, so the empty project selector is an example, not proof your account has no projects.', "إتاحة الاستخدام المجاني وحدوده بتختلف حسب الموديل والحساب. الدفع اختياري وممكن يترتب عليه تكلفة. لو ظهر خطأ صلاحيات إنشاء المفتاح، استخدم مشروع شخصي تملكه أو راجع مسؤول حساب الشغل. خطوات الموقع معاها روابط Google الرسمية. صور AI Studio بتوضح الصفحة ونوافذ الإنشاء الحقيقية بس؛ ماعملناش مشروع أو مفتاح. تحميل المشاريع رجّع خطأ شبكة، فالقائمة الفاضية مثال ومش معناها إن حسابك مفيهوش مشاريع."),
  guide('ai-settings', 'settings', 'Set up AI photo extraction', "شغّل قراءة الصور بالذكاء الاصطناعي",
    'Configure your own API key for automatic suggestions.', "ضيف مفتاح API بتاعك علشان التطبيق يقدر يقترح بيانات من الصور.", [
      step('Open Settings → AI & Voice.', "افتح الإعدادات، وبعدين «الذكاء والصوت».", 'settings', 'AI & Voice'),
      step('Review the available provider and enter your own valid API key. For Google Gemini, see the separate Create a Google AI Studio API key from scratch guide.', "راجع مزوّد الخدمة اللي اخترته، واكتب مفتاح API شغّال خاص بيك. لو اخترت Google Gemini، افتح دليل «اعمل مفتاح Google AI Studio من أول مرة».", 'ai-settings'),
      step('Save the key, then return to a place with photos.', "احفظ المفتاح، وبعدين ارجع لمكان فيه صور.", 'ai-settings'),
      step('Use Retry AI to extract suggestions again and review the results before saving.', "دوس زر إعادة المحاولة علشان التطبيق يقرأ الصور تاني، وراجع النتائج قبل الحفظ.", 'add-photo-details', 'Retry AI'),
    ], 'Do not share your API key. Erasing a saved key requires confirmation. A suitable photo, network access, and provider availability affect extraction.', "ماتشاركش مفتاح API بتاعك مع حد. مسح المفتاح المحفوظ محتاج تأكيد. قراءة الصورة بتعتمد على وضوحها والإنترنت وتوفّر خدمة الذكاء الاصطناعي."),
  guide('categories-tags', 'settings', 'Manage categories and tags', "رتّب التصنيفات والعلامات",
    'Keep searchable labels clear in English and Arabic.', "خلّي أسماء التصنيفات والعلامات واضحة بالعربي والإنجليزي، علشان تلاقيها بسهولة.", [
      step('Open Settings → Manage Categories & Tags.', "افتح الإعدادات، وبعدين «إدارة التصنيفات والعلامات».", 'settings'),
      step('Choose Categories or Tags and tap the add action.', "اختار التصنيفات أو العلامات، ودوس زر الإضافة.", 'categories'),
      step('Enter the English and Arabic labels, review suggestions, and save.', "اكتب الاسم بالإنجليزي والعربي، وراجع الاقتراحات، وبعدين احفظ.", 'category-form'),
      step('Use Edit to change a label or Delete and confirm to remove it.', "دوس «تعديل» لو عايز تغيّر الاسم، أو «حذف» وأكّد لو عايز تشيله.", 'category-delete-confirm'),
    ]),
  guide('notification-settings', 'settings', 'Choose reminder range and sound', "اختار مسافة التذكير وصوته",
    'Customize nearby-place notifications.', "ظبّط إشعارات الأماكن القريبة بالطريقة اللي تناسبك.", [
      step('Open Settings → Notifications.', "افتح الإعدادات، وبعدين «الإشعارات».", 'settings', 'Notifications'),
      step('Choose a distance or select Custom and save a value from 100 to 1000 meters.', "اختار مسافة جاهزة، أو الاختيار المخصص، واحفظ مسافة من ١٠٠ لـ ١٠٠٠ متر.", 'notifications'),
      step('Choose a sound. Use the custom sound option if you want a sound from your phone.', "اختار صوت التنبيه. لو عايز صوت من الموبايل، استخدم اختيار الصوت المخصص.", 'notification-sound'),
      step('If Android shows channel settings, finish the sound choice there and return to LocalScout.', "لو Android فتح إعدادات قناة الإشعارات، كمّل اختيار الصوت هناك وبعدين ارجع للوكال سكاوت.", 'notification-channel'),
    ]),
  guide('local-backup', 'backup', 'Back up and restore on your phone', "احفظ نسخة احتياطية على الموبايل ورجّعها",
    'Keep a local encrypted backup and restore it when needed.', "احتفظ بنسخة مشفّرة من بياناتك على الموبايل، علشان ترجعها وقت ما تحتاج.", [
      step('Open Settings → Backup & Restore and review the local backup folder.', "افتح الإعدادات، وبعدين «النسخ والاستعادة»، وشوف فولدر النسخ المحلي.", 'backup'),
      step('Tap Backup and choose Local Backup. Wait for the success message.', "دوس زر النسخ الاحتياطي، واختار النسخ المحلي. استنّى رسالة إن النسخة اتحفظت.", 'backup-choice', 'Local Backup'),
      step('To recover data, tap Restore and choose Local Restore.', "لو عايز ترجع بياناتك، دوس زر الاستعادة، واختار الاستعادة المحلية.", 'restore-choice', 'Local Restore'),
      step('After reinstalling, select Downloads/LocalScout in Android’s folder picker and grant access to that folder.', "لو مسحت التطبيق ونزّلته تاني، اختار Downloads/LocalScout من شاشة اختيار الفولدر في Android، واسمح للتطبيق يوصل له.", 'restore-folder'),
      step('Tap Allow when Android asks LocalScout to access the selected folder.', "دوس Allow أو «السماح» لما Android يطلب إذن وصول لوكال سكاوت للفولدر اللي اخترته.", 'restore-access', 'ALLOW'),
      step('Wait for completion and check your restored places in Directory.', "استنّى لحد ما الاستعادة تخلص، وبعدين افتح الدليل واتأكد إن أماكنك رجعت.", 'restore-result'),
    ], 'Keep the backup and recovery key together. Local backup files can survive uninstall; avoid deleting their folder if you need to restore.', "خلّي النسخة الاحتياطية ومفتاح الاستعادة مع بعض. ملفات النسخ المحلي ممكن تفضل موجودة بعد ما تمسح التطبيق؛ ماتمسحش الفولدر لو محتاج ترجع بياناتك منه."),
  guide('drive-backup', 'backup', 'Back up with Google Drive', "احفظ نسخة احتياطية على Google Drive",
    'Use your Google account for private encrypted backup and restore.', "استخدم حساب Google بتاعك لحفظ نسخة خاصة ومشفّرة من بياناتك واستعادتها.", [
      step('Open Backup & Restore and tap Backup → Google Drive.', "افتح «النسخ والاستعادة»، ودوس زر النسخ الاحتياطي، وبعدين Google Drive.", 'backup-choice', 'Google Drive'),
      step('Choose your Google account and complete the requested authorization.', "اختار حساب Google بتاعك، وكمّل خطوات السماح بالوصول المطلوبة.", 'drive-sign-in'),
      step('Wait for the successful backup message.', "استنّى رسالة إن النسخة الاحتياطية اتحفظت بنجاح.", 'drive-success'),
      step('To restore, choose Restore → Google Drive and use the same Google account.', "علشان ترجع البيانات، اختار الاستعادة، وبعدين Google Drive، واستخدم نفس حساب Google.", 'restore-choice', 'Google Drive'),
    ], 'This guide’s signed-in success screenshots need a connected demonstration account. Do not confuse Drive backup with sending a share file.', "صور نجاح النسخ بعد تسجيل الدخول لسه محتاجة حساب تجريبي متصل. حفظ نسخة على Drive مختلف عن إرسال ملف مشاركة."),
  guide('automatic-backup', 'backup', 'Turn on automatic backups', "شغّل النسخ الاحتياطي التلقائي",
    'Choose a destination and backup frequency.', "اختار النسخة تتحفظ فين وتتعمل كل قد إيه.", [
      step('Open Settings → Backup & Restore.', "افتح الإعدادات، وبعدين «النسخ والاستعادة».", 'backup'),
      step('Enable Back up locally or Back up to Google Drive.', "شغّل النسخ المحلي أو النسخ على Google Drive.", 'backup', 'Back up locally'),
      step('Choose Daily, Weekly, or Monthly.', "اختار النسخ يتعمل كل يوم، أو كل أسبوع، أو كل شهر.", 'backup'),
      step('Check the last successful backup status and address any connection/access message.', "شوف حالة آخر نسخة ناجحة. لو فيه رسالة مشكلة في الاتصال أو صلاحية الوصول، حلّها الأول.", 'automatic-backup'),
    ], 'Each destination keeps one manual backup and one automatic backup. A successful newer backup replaces the older one of the same type.', "كل مكان حفظ بيحتفظ بنسخة يدوية واحدة ونسخة تلقائية واحدة. أي نسخة جديدة ناجحة بتاخد مكان القديمة من نفس النوع."),
  guide('share-import', 'backup', 'Share and import place entries', "شارك بيانات الأماكن أو استقبلها",
    'Exchange place entries without restoring a full private backup.', "ابعت بيانات أماكن أو استقبلها من حد، من غير ما ترجع نسخة كاملة من بياناتك الخاصة.", [
      step('Open Settings → Backup & Restore and tap Share Entries.', "افتح الإعدادات، وبعدين «النسخ والاستعادة»، ودوس زر مشاركة البيانات.", 'backup-actions', 'Share Entries'),
      step('Review the system share screen and choose where to send the file.', "راجع شاشة المشاركة، واختار هتبعت الملف فين.", 'entries-share'),
      step('To receive entries, tap Import Shared Entries and select the received share file.', "لو وصلك ملف أماكن، دوس زر استيراد البيانات المشتركة، واختار الملف اللي استلمته.", 'backup-actions', 'Import Shared Entries'),
      step('Check the import result and find the new places in Directory.', "راجع نتيجة الاستيراد، وبعدين افتح الدليل علشان تلاقي الأماكن الجديدة.", 'import-result'),
    ], 'Already-imported entries are skipped to avoid duplicate places. Review shared content before sending; use encrypted backups for your private restore workflow.', "التطبيق بيتخطّى الأماكن اللي استوردتها قبل كده علشان ما تتكررش. راجع المحتوى قبل ما تبعته، واستخدم النسخ المشفّرة لو هدفك ترجع بياناتك الخاصة."),
  guide('delete-reset', 'cleanup', 'Delete safely or reset data', "امسح بيانات أو ابدأ من جديد",
    'Read what will be removed before confirming a destructive action.', "اقرا اللي هيتمسح قبل ما تأكّد أي عملية حذف.", [
      step('For one place, open its three-dot menu and tap Delete.', "لو عايز تمسح مكان واحد، افتح قائمة التلات نقط بتاعته ودوس «حذف».", 'place-menu', 'Delete'),
      step('Read the themed confirmation. Cancel, Back, or tapping outside preserves the place.', "اقرا نافذة التأكيد اللي ماشية مع مظهر التطبيق. لو دوست «إلغاء»، أو رجوع، أو برّه النافذة، المكان مش هيتمسح.", 'place-delete-confirm'),
      step('For larger cleanup, open Settings → Reset Data and choose the specific data type.', "لو عايز تمسح مجموعة بيانات، افتح الإعدادات، وبعدين «مسح البيانات»، واختار النوع اللي عايز تمسحه.", 'reset'),
      step('Use Factory Reset only when you want a fresh app state. Make a backup first and read the final confirmation.', "استخدم «إعادة ضبط كاملة» لو عايز ترجع التطبيق كأنه جديد. اعمل نسخة احتياطية الأول، واقرا التأكيد الأخير قبل ما تكمل.", 'factory-reset-confirm'),
    ], 'Factory Reset clears app data and settings, including the AI key, but does not delete local backup files. Deleting Drive backups also removes the Drive recovery key and disconnects app access; local places remain.', "إعادة الضبط الكاملة بتمسح بيانات التطبيق وإعداداته، بما فيها مفتاح الذكاء الاصطناعي، بس بتسيب ملفات النسخ المحلي. مسح نسخ Drive بيمسح مفتاح استعادتها وبيفصل وصول التطبيق للحساب؛ الأماكن الموجودة على الموبايل بتفضل زي ما هي."),
  guide('troubleshooting', 'cleanup', 'Fix common problems', "حلّ المشاكل اللي ممكن تقابلك",
    'Check the relevant setting before retrying a failed action.', "راجع الإعداد المناسب للمشكلة قبل ما تحاول تاني.", [
      step('If photo extraction fails, check your API key, connection, and image clarity, then use Retry AI.', "لو قراءة الصورة ما اشتغلتش، اتأكد من مفتاح API والإنترنت ووضوح الصورة، وبعدين جرّب إعادة المحاولة.", 'ai-settings'),
      step('If a manual place stays unverified, use a readable live storefront photo with accurate GPS near the saved pin.', "لو المكان اليدوي لسه مش متأكد، صوّر واجهته بوضوح وإنت عنده، مع GPS دقيق قريب من موقعه المحفوظ.", 'add-photo-details'),
      step('If reminders are missing, check the list/item bells, Explorer Mode, and phone notification/location permissions.', "لو التذكيرات مش بتوصلك، راجع أجراس القوائم والحاجات، ووضع الاستكشاف، وأذونات الإشعارات والموقع في الموبايل.", 'shopping-item-saved'),
      step('If restore cannot find a backup, check the local folder and recovery key or reconnect the same Google account.', "لو الاستعادة مش لاقية نسخة، راجع الفولدر المحلي ومفتاح الاستعادة، أو وصّل نفس حساب Google تاني.", 'restore-choice'),
    ]),
];
guides.find(g => g.id === 'ai-settings').steps[1].link = { url: '#google-ai-key', label: pair('Open the beginner Google AI Studio guide', 'افتح دليل Google AI Studio للمبتدئين') };
const shots = fs.readdirSync(path.join(__dirname, 'capture-records')).filter(name => name.endsWith('.json'))
  .map(name => JSON.parse(fs.readFileSync(path.join(__dirname, 'capture-records', name), 'utf8')));
const pendingReasons = {
  'live-identity-review': pair('Needs a configured AI key and a suitable live storefront capture with GPS.', "الصورة دي لسه محتاجة مفتاح ذكاء اصطناعي شغّال وصورة واضحة للواجهة، متاخدة بالكاميرا في المكان ومعاها GPS."),
  'verification-ready': pair('Needs reviewed live-photo evidence; a gallery image cannot demonstrate this result.', "الصورة دي لسه محتاجة تجربة تأكيد حقيقية بصورة مباشرة بعد مراجعتها. صورة المعرض مش بتثبت النتيجة دي."),
  'voice-dialog': pair('Needs a configured API key and a working speech service.', "الصورة دي لسه محتاجة مفتاح API وخدمة تعرّف على الكلام شغّالة."),
  'voice-review': pair('Needs a real completed dictation and review result.', "الصورة دي لسه محتاجة تسجيل صوت حقيقي خلص، ونتيجة نقدر نراجعها."),
  'drive-success': pair('Needs a connected demonstration Google account and a successful backup.', "الصورة دي لسه محتاجة حساب Google تجريبي متصل ونسخة احتياطية اتحفظت بنجاح."),
};
const enLabels = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../src/i18n/translations/en.json'), 'utf8'));
const arLabels = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../src/i18n/translations/ar.json'), 'utf8'));
const targets = Object.fromEntries([...new Set(guides.flatMap(guide => guide.steps.map(step => step.target).filter(Boolean)))].map(label => {
  const key = Object.keys(enLabels).find(key => enLabels[key] === label);
  return [label, pair(label, arLabels[key] || label)];
}));
const data = { date: '2026-10-13', appVersion: require('../../package.json').version, stage: 'review draft', arabicLocale: 'ar-EG', groups, guides, shots, targets, pendingReasons };
data.captureNotes = {
  'ai-studio-dialog': pair('Real AI Studio overview/dialog, captured without creating a project or key. Project loading encountered a network error.', 'صفحة أو نافذة حقيقية من AI Studio؛ ماعملناش مشروع أو مفتاح. تحميل المشاريع واجه خطأ شبكة.'),
  'gallery-fixture': pair('Current real AI response to a gallery image. This example does not supply live-photo GPS verification.', 'نتيجة حقيقية من الذكاء الاصطناعي لصورة من المعرض في النسخة الحالية. المثال ده مش دليل تأكيد بصورة مباشرة وGPS.'),
  'camera-fixture': pair('Emulator camera preview with a test storefront input; successful live-photo verification has not been captured.', 'معاينة كاميرا المحاكي بصورة واجهة للاختبار؛ نجاح التأكيد بصورة مباشرة لسه ماتصورش.'),
  'review-form-example': pair('Editable review form example entered manually. This is not a completed speech-recognition result.', 'مثال لخانات نموذج المراجعة، البيانات فيه مدخولة يدويًا للتوضيح؛ دي مش نتيجة تعرّف على كلام مكتملة.'),
};
fs.writeFileSync(path.join(__dirname, 'guides.json'), JSON.stringify(data, null, 2));
fs.writeFileSync(path.join(__dirname, 'guides-data.js'), `window.LOCALSCOUT_GUIDES = ${JSON.stringify(data)};\n`);
console.log(JSON.stringify({ guides: guides.length, steps: guides.reduce((count, value) => count + value.steps.length, 0), screenshots: shots.length }));
