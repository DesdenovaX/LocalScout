/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = __dirname;
const serial = process.env.LOCALSCOUT_GUIDE_SERIAL || 'emulator-5580';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
function adb(...args) {
  const result = spawnSync('adb', ['-s', serial, ...args], { timeout: 30000, maxBuffer: 20e6 });
  if (result.status !== 0) throw new Error(result.error?.message || result.stderr.toString());
  return result.stdout;
}
function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/guide-ui.xml');
  const xml = adb('exec-out', 'cat', '/sdcard/guide-ui.xml').toString()
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[API key hidden]')
    .replace(/\bsk-[0-9A-Za-z_-]{20,}/g, '[API key hidden]');
  fs.writeFileSync(path.join(root, 'capture-records/latest.xml'), xml);
  return [...xml.matchAll(/<node\s+[^>]+/g)].map(([tag]) => Object.fromEntries(
    [...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, key, value]) => [key,
      value.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#10;/g, '\n')])));
}
function click(node) {
  if (!node) throw new Error('Control was not found');
  const [x1, y1, x2, y2] = node.bounds.match(/\d+/g).map(Number);
  const size = adb('shell', 'wm', 'size').toString().match(/(\d+)x(\d+)/);
  if (y2 <= y1 || y1 >= Number(size[2])) throw new Error('Control is outside the visible viewport');
  adb('shell', 'input', 'tap', String(Math.round((x1 + x2) / 2)), String(Math.round((y1 + y2) / 2)));
}
function labels(list) { return list.filter(node => node.text || node['content-desc'])
  .map(node => ({ label: node['content-desc'] || node.text, text: node.text, bounds: node.bounds, enabled: node.enabled })); }
(async () => {
  const [action, ...args] = process.argv.slice(2);
  if (action === 'tap' || action === 'type') {
    const pattern = new RegExp(args[0], 'i');
    const list = nodes();
    const matches = list.filter(node => node.enabled === 'true' && (action !== 'type' || node.class.endsWith('EditText')) &&
      pattern.test(node['content-desc'] || node.text));
    click(action === 'tap' ? matches.find(node => !node.class.endsWith('EditText')) || matches[0] : matches[0]);
    await wait(400);
    if (action === 'type') {
      adb('shell', 'input', 'text', args[1]);
    }
    await wait(650);
  }
  if (action === 'point') { adb('shell', 'input', 'tap', ...args); await wait(700); }
  if (action === 'swipe') { adb('shell', 'input', 'swipe', ...args); await wait(700); }
  if (action === 'back') { adb('shell', 'input', 'keyevent', '4'); await wait(650); }
  if (action === 'shot') {
    const name = args[0];
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error('Invalid capture name');
    const list = nodes();
    if (args[3] && !list.some(node => new RegExp(args[3], 'i').test(node['content-desc'] || node.text))) {
      throw new Error(`Expected screen was not visible: ${args[3]}`);
    }
    const png = adb('exec-out', 'screencap', '-p');
    fs.writeFileSync(path.join(root, `screenshots/${name}.png`), png);
    fs.copyFileSync(path.join(root, 'capture-records/latest.xml'), path.join(root, `capture-records/${name}.xml`));
    const metadata = { name, date: new Date().toISOString().slice(0, 10), serial, origin: 'live emulator capture', language: args[1] || 'en', theme: args[2] || 'dark',
      dimensions: [png.readUInt32BE(16), png.readUInt32BE(20)], controls: labels(list),
      ...(process.env.LOCALSCOUT_GUIDE_INPUT_NOTE ? { inputNote: process.env.LOCALSCOUT_GUIDE_INPUT_NOTE } : {}) };
    if (process.env.LOCALSCOUT_GUIDE_INPUT_KIND) metadata.inputKind = process.env.LOCALSCOUT_GUIDE_INPUT_KIND;
    fs.writeFileSync(path.join(root, `capture-records/${name}.json`), JSON.stringify(metadata, null, 2));
    console.log(JSON.stringify({ captured: name, controls: labels(list) }));
    return;
  }
  console.log(JSON.stringify(action === 'read' ? labels(nodes()) : { action }));
})().catch(error => { console.error(error.message); process.exitCode = 1; });
