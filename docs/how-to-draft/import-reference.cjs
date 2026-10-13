/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const source = path.resolve(__dirname, '../..', 'artifacts');
const xml = fs.readFileSync(path.join(source, 'verification-storefront-dialog.xml'), 'utf8');
const controls = [...xml.matchAll(/<node\s+[^>]+/g)].map(([tag]) => Object.fromEntries(
  [...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value.replace(/&amp;/g, '&').replace(/&quot;/g, '"')])
)).filter(node => node.text || node['content-desc']).map(node => ({ label: node['content-desc'] || node.text, text: node.text, bounds: node.bounds }));
fs.copyFileSync(path.join(source, 'verification-storefront-dialog.png'), path.join(__dirname, 'screenshots/reference-identity-review.png'));
fs.copyFileSync(path.join(source, 'verification-storefront-dialog.xml'), path.join(__dirname, 'capture-records/reference-identity-review.xml'));
fs.writeFileSync(path.join(__dirname, 'capture-records/reference-identity-review.json'), JSON.stringify({
  name: 'reference-identity-review', date: '2026-10-11',
  origin: 'Earlier real emulator capture (1.0.4/code 6): gallery name review only; not live verification.',
  language: 'en', theme: 'dark', dimensions: [1080, 2424], controls,
}, null, 2));
fs.copyFileSync(path.join(source, 'verification-storefront-fixture-attribution.txt'), path.join(__dirname, 'PHOTO_CREDITS.txt'));
