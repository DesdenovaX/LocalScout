// Regenerate native guide content and WebP assets from the reviewed draft.
// Requires Python + Pillow; set LOCALSCOUT_GUIDE_PYTHON if Python is not on PATH.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const draftRoot = path.join(root, 'docs/how-to-draft');
const data = JSON.parse(fs.readFileSync(path.join(draftRoot, 'guides.json'), 'utf8'));
const assetRoot = path.join(root, 'assets/how-to');
const contentRoot = path.join(root, 'src/content/howTo');
fs.mkdirSync(assetRoot, { recursive: true });
fs.mkdirSync(contentRoot, { recursive: true });
const choose = (key, lang, theme) => [`${lang}-${theme}-${key}`, `${lang}-dark-${key}`, `en-dark-${key}`, `ar-dark-${key}`, `reference-${key}`]
  .map(name => data.shots.find(shot => shot.name === name)).find(Boolean);
const used = new Map();
for (const guide of data.guides) for (const step of guide.steps) {
  if (!step.shot) continue;
  for (const lang of ['en', 'ar']) for (const theme of ['dark', 'light']) {
    const shot = choose(step.shot, lang, theme);
    if (shot) used.set(shot.name, shot);
  }
}
const jobs = [...used.values()].map(shot => ({ name: shot.name,
  input: path.join(draftRoot, 'screenshots', shot.file || `${shot.name}.png`),
  output: path.join(assetRoot, `${shot.name}.webp`) }));
const result = spawnSync(process.env.LOCALSCOUT_GUIDE_PYTHON || 'python', ['-c', `
import json, sys
from PIL import Image
for job in json.load(sys.stdin):
    with Image.open(job['input']) as original:
        image = original.convert('RGB')
        if image.width > 900:
            image = image.resize((900, round(image.height * 900 / image.width)), Image.Resampling.LANCZOS)
        image.save(job['output'], 'WEBP', quality=90, method=6)
`], { input: JSON.stringify(jobs), encoding: 'utf8', maxBuffer: 1e6 });
if (result.status !== 0) throw new Error(result.error?.message || result.stderr);
const notes = {
  'verify-place': {
    en: 'Verification needs a readable live storefront photo and accurate capture GPS within 100 m of the chosen pin. Gallery and menu photos cannot provide live verification. The illustrated gallery example shows name review and suggestions only.',
    ar: 'تأكيد المكان محتاج صورة مباشرة لواجهته والاسم فيها مقروء، وGPS دقيق على بُعد ١٠٠ متر أو أقل من الموقع اللي اخترته. صور المعرض والمنيو مش بتأكد المكان. مثال المعرض في الصور هنا بيوضّح مراجعة الاسم والاقتراحات بس.',
  },
  'photo-name-review': {
    en: 'Gallery images can suggest a name, categories, and tags, but cannot provide live-GPS verification.',
    ar: 'صور المعرض ممكن تقترح الاسم والتصنيفات والعلامات، بس مش بتأكد المكان بصورة مباشرة وGPS.',
  },
  'shopping-voice': {
    en: 'Voice entry needs a saved API key and a working speech service. Say urgent needs clearly and check priority. The illustrated review form is an example of fields to check after dictation.',
    ar: 'الإدخال بالصوت محتاج مفتاح API محفوظ وخدمة تعرّف على الكلام شغّالة. لو حاجة مستعجلة، قول ده بوضوح وراجع الأولوية. نموذج المراجعة في الصور مثال للخانات اللي تراجعها بعد الإملاء.',
  },
  'google-ai-key': {
    en: 'Free-tier access and limits depend on the model and account. Paid billing is optional and can incur charges. For a key-creation permission error, use a personal project you own or ask your organization administrator. An empty project selector means you need to create/import a project or retry loading it.',
    ar: 'إتاحة الاستخدام المجاني وحدوده بتختلف حسب الموديل والحساب. الدفع اختياري وممكن يترتب عليه تكلفة. لو ظهر خطأ صلاحيات إنشاء المفتاح، استخدم مشروع شخصي تملكه أو راجع مسؤول حساب الشغل. لو قائمة المشاريع فاضية، اعمل مشروع أو استورد واحد موجود، أو جرّب تحميلها تاني.',
  },
  'drive-backup': {
    en: 'Google Drive backup needs a connected Google account and internet. Check the app’s success message after completion. A Drive backup is different from sending a place-sharing file.',
    ar: 'النسخ على Google Drive محتاج حساب Google متصل وإنترنت. اتأكد من رسالة نجاح الحفظ لما يخلص. حفظ نسخة على Drive مختلف عن إرسال ملف مشاركة أماكن.',
  },
};
const guides = data.guides.map(({ id, group, title, intro, steps, note }) => ({ id, group, title, intro,
  steps: steps.map(step => ({ text: step.text, ...(step.shot && choose(step.shot, 'en', 'dark') ? { imageKey: step.shot } : {}),
    ...(step.target ? { target: step.target } : {}), ...(step.link ? { link: step.link } : {}) })), note: notes[id] || note }));
const shots = [...used.values()].map(({ name, language, theme, dimensions, controls, inputKind }) => ({ name, language, theme, dimensions,
  controls: controls.filter(control => control.bounds && (control.text || control.label)).map(({ label, text, bounds }) => ({ label, text, bounds })),
  ...(inputKind ? { example: inputKind } : {}) }));
// Product text and assets are independent of localhost, review notes, and emulator files.
fs.writeFileSync(path.join(contentRoot, 'guides.json'), JSON.stringify({ updated: data.date, groups: data.groups, guides, shots, targets: data.targets }, null, 2) + '\n');
fs.writeFileSync(path.join(contentRoot, 'images.ts'), '// Generated by scripts/package-how-to-guides.cjs. Static requires keep images available offline.\n' +
  'export const guideImages: Record<string, number> = {\n' + jobs.map(job => `  ${JSON.stringify(job.name)}: require("../../../assets/how-to/${job.name}.webp"),`).join('\n') + '\n};\n');
fs.writeFileSync(path.join(assetRoot, 'PHOTO_CREDITS.txt'), fs.readFileSync(path.join(draftRoot, 'PHOTO_CREDITS.txt'), 'utf8')
  .replace('Emulator-only photo extraction fixture. Not an application asset.', 'Storefront example included in LocalScout how-to screenshots.') +
  '\nGuide copies are resized and encoded as WebP. Storefront photo derivatives retain CC BY-SA 4.0.\n');
console.log(JSON.stringify({ guides: guides.length, steps: guides.reduce((n, guide) => n + guide.steps.length, 0),
  images: jobs.length, originalBytes: jobs.reduce((n, job) => n + fs.statSync(job.input).size, 0),
  packagedBytes: jobs.reduce((n, job) => n + fs.statSync(job.output).size, 0) }));
