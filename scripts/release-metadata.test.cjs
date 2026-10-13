const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

test('release identity agrees across Expo, npm lockfile, and tracked Android build inputs', () => {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
  const expo = JSON.parse(fs.readFileSync('app.json', 'utf8')).expo;
  const gradle = fs.readFileSync('android/app/build.gradle', 'utf8');
  const nativeVersion = gradle.match(/\bversionName\s+"([^"]+)"/)[1];
  const nativeCode = Number(gradle.match(/\bversionCode\s+(\d+)/)[1]);
  const nativePackage = gradle.match(/\bapplicationId\s+'([^']+)'/)[1];
  assert.equal(expo.version, pkg.version);
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
  assert.equal(nativeVersion, pkg.version);
  assert.equal(nativeCode, expo.android.versionCode);
  assert.ok(Number.isInteger(nativeCode) && nativeCode > 0);
  assert.equal(nativePackage, expo.android.package);
});

test('current release has matching notes and localized Play descriptions within the limit', () => {
  const expo = JSON.parse(fs.readFileSync('app.json', 'utf8')).expo;
  const notes = fs.readFileSync(`RELEASE_NOTES_${expo.version}.md`, 'utf8');
  assert.ok(notes.includes(`Android version code: **${expo.android.versionCode}**`));
  for (const locale of ['en-US', 'ar']) {
    const description = notes.match(new RegExp(`<${locale}>\\s*([\\s\\S]*?)\\s*</${locale}>`))?.[1];
    assert.ok(description, `Missing ${locale} Play description`);
    assert.ok(description.length <= 500, `${locale} description has ${description.length} characters`);
  }
});
