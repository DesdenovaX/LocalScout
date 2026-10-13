const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluate } = require('./test-support.cjs');
const data = JSON.parse(fs.readFileSync('src/content/howTo/guides.json', 'utf8'));
const imagesSource = fs.readFileSync('src/content/howTo/images.ts', 'utf8');
const imageNames = [...imagesSource.matchAll(/"([^"]+)": require\("([^"]+)"\)/g)];
const images = Object.fromEntries(imageNames.map((match, index) => [match[1], index + 1]));
const api = evaluate(fs.readFileSync('src/content/howTo/index.ts', 'utf8'), { require: file => file.endsWith('.json') ? { __esModule: true, default: data } : { guideImages: images } });

test('all reviewed guide topics and steps are bundled bilingually, without review-only state', () => {
  const reviewed = JSON.parse(fs.readFileSync('docs/how-to-draft/guides.json', 'utf8'));
  assert.deepEqual(data.guides.map(guide => guide.id), reviewed.guides.map(guide => guide.id));
  assert.equal(data.guides.reduce((count, guide) => count + guide.steps.length, 0), 121);
  for (const guide of data.guides) {
    assert.ok(guide.title.en && guide.title.ar && guide.intro.en && guide.intro.ar);
    assert.ok(data.groups[guide.group]);
    for (const step of guide.steps) assert.ok(step.text.en && step.text.ar);
    assert.doesNotMatch(guide.note.en, /this draft|demonstration account|capture.*network error/i);
  }
  assert.equal(data.pendingReasons, undefined);
  assert.equal(data.stage, undefined);
  assert.equal(data.shots.some(shot => shot.name === 'reference-identity-review'), false, 'obsolete popup reference is not packaged');
});

test('every bundled screenshot has a static native require, a WebP file, and a bounded total size', () => {
  let bytes = 0;
  assert.equal(imageNames.length, data.shots.length);
  for (const shot of data.shots) {
    const requireEntry = imageNames.find(match => match[1] === shot.name);
    assert.ok(requireEntry, shot.name);
    const filename = path.resolve('src/content/howTo', requireEntry[2]);
    const file = fs.readFileSync(filename);
    assert.equal(file.toString('ascii', 0, 4), 'RIFF');
    assert.equal(file.toString('ascii', 8, 12), 'WEBP');
    assert.ok(file.length > 200, shot.name);
    bytes += file.length;
  }
  assert.ok(bytes < 9_000_000, `Guide images total ${bytes} bytes`);
});

test('all illustrated steps resolve in both languages and themes; missing success captures remain text only', () => {
  for (const guide of data.guides) for (const step of guide.steps) {
    if (!step.imageKey) continue;
    for (const language of ['en', 'ar']) for (const theme of ['light', 'dark']) {
      const shot = api.getGuideShot(step.imageKey, language, theme);
      assert.ok(shot?.source, `${guide.id}/${step.imageKey}/${language}/${theme}`);
    }
  }
  assert.equal(api.getGuideShot(undefined, 'en', 'dark'), undefined);
  assert.equal(api.getGuideShot('nonexistent', 'ar', 'light'), undefined);
  assert.equal(data.guides.find(guide => guide.id === 'drive-backup').steps.some(step => step.imageKey === 'drive-success'), false);
});

test('search supports English, Egyptian Arabic, diacritics, and multiword terms', () => {
  assert.equal(api.searchHowToGuides('').length, 27);
  assert.ok(api.searchHowToGuides('Google key').some(guide => guide.id === 'google-ai-key'));
  assert.ok(api.searchHowToGuides('مِفْتَاح').some(guide => guide.id === 'google-ai-key'));
  assert.ok(api.searchHowToGuides('صوتك').some(guide => guide.id === 'shopping-voice'));
  assert.equal(api.searchHowToGuides('no-guide-matches-this-token').length, 0);
});

test('guide links navigate internally and only HTTPS links can leave the app', () => {
  for (const guide of data.guides) for (const step of guide.steps) {
    if (step.link) assert.notEqual(api.guideLinkKind(step.link.url), 'invalid');
  }
  assert.equal(api.guideLinkKind('#google-ai-key'), 'guide');
  assert.equal(api.guideLinkKind('#missing'), 'invalid');
  assert.equal(api.guideLinkKind('https://aistudio.google.com/apikey'), 'external');
  for (const url of ['javascript:alert(1)', 'file:///test', 'http://localhost:4185']) assert.equal(api.guideLinkKind(url), 'invalid');
});

test('step highlights are scaled to the source image and ignore off-screen controls', () => {
  const shot = { dimensions: [100, 200], language: 'en', controls: [{ label: 'Save', text: '', bounds: '[10,20][80,60]' }] };
  const box = api.getGuideHighlight(shot, 'Save');
  assert.equal(box.left, .1); assert.equal(box.top, .1); assert.equal(box.width, .7); assert.equal(box.height, .2);
  shot.controls[0].bounds = '[10,220][80,240]';
  assert.equal(api.getGuideHighlight(shot, 'Save'), undefined);
  assert.equal(api.getGuideHighlight(shot), undefined);
});
