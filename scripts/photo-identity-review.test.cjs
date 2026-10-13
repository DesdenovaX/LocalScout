const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const test = require('node:test');
const assert = require('node:assert/strict');

function reviewFixture(overrides = {}) {
  const slots = []; let cursor = 0;
  const confirmed = [];
  const props = { uri: 'fixture', oldName: 'Saved Cafe', photoName: 'Photo Cafe', manualName: '',
    usePhotoLocation: false, onManualNameChange: value => { props.manualName = value; },
    onLocationChange: value => { props.usePhotoLocation = value; }, onConfirm: choice => confirmed.push(choice), onCancel() {}, ...overrides };
  const jsx = (type, props) => ({ type, props });
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync('src/components/ui/PhotoIdentityReview.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, { exports, require: name => {
    if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx };
    if (name === 'react') return {
      useState: initial => { const index = cursor++; if (!(index in slots)) slots[index] = initial;
        return [slots[index], value => { slots[index] = value; }]; },
      useRef: value => { const index = cursor++; return slots[index] ||= { current: value }; },
    };
    if (name === 'react-native') return { StyleSheet: { create: value => value },
      ...Object.fromEntries(['Image', 'KeyboardAvoidingView', 'Pressable', 'ScrollView', 'Text', 'View'].map(name => [name, name])) };
    if (name === 'react-i18next') return { useTranslation: () => ({ t: key => key, i18n: { language: 'ar' } }) };
    if (name === '../../theme') return { useTheme: () => ({ colors: {}, spacing: {}, radius: {},
      typography: { fonts: { ar: {}, en: {} }, size: {} } }) };
    return { Button: 'Button', InputField: 'InputField' };
  } });
  function render() { cursor = 0; return exports.PhotoIdentityReview(props); }
  function find(node, predicate) {
    if (!node || typeof node !== 'object') return undefined;
    if (predicate(node)) return node;
    for (const child of [node.props?.children].flat(Infinity)) { const match = find(child, predicate); if (match) return match; }
  }
  const choice = label => find(render(), node => node.props?.label === label).props;
  const done = () => find(render(), node => node.type === 'Button' && node.props.title === 'common.done').props;
  return { props, confirmed, choice, done };
}

test('selecting a saved or photo name waits for Done before applying either choice', () => {
  for (const [label, expected] of [['add.photoIdentityKeepName', 'old'], ['add.photoIdentityUseName', 'photo']]) {
    const f = reviewFixture();
    assert.equal(f.done().disabled, true);
    f.choice(label).onPress();
    assert.equal(f.choice(label).selected, true);
    assert.deepEqual(f.confirmed, []);
    assert.equal(f.done().disabled, false);
    f.done().onPress();
    assert.deepEqual(f.confirmed, [expected]);
  }
});

test('manual choice initializes this review’s name, keeps typed edits across choice changes, and refuses blanks', () => {
  const f = reviewFixture({ manualName: 'Stale previous review' });
  f.choice('add.photoIdentityManual').onPress();
  assert.equal(f.props.manualName, 'Saved Cafe');
  f.props.manualName = 'New typed name';
  f.choice('add.photoIdentityUseName').onPress();
  f.choice('add.photoIdentityManual').onPress();
  assert.equal(f.props.manualName, 'New typed name');
  f.props.manualName = '  ';
  assert.equal(f.done().disabled, true);
  f.done().onPress();
  assert.deepEqual(f.confirmed, []);
  f.props.manualName = 'New typed name';
  f.done().onPress();
  assert.deepEqual(f.confirmed, ['manual']);
});

test('location choices stay independent and do not apply a name or verification', () => {
  const f = reviewFixture({ captureLocation: { latitude: 30, longitude: 31 } });
  f.choice('add.photoIdentityUseLocation').onPress();
  assert.equal(f.props.usePhotoLocation, true);
  assert.equal(f.done().disabled, true);
  assert.deepEqual(f.confirmed, []);
  f.choice('add.photoIdentityKeepName').onPress();
  f.choice('add.photoIdentityKeepLocation').onPress();
  assert.equal(f.props.usePhotoLocation, false);
  assert.equal(f.choice('add.photoIdentityKeepName').selected, true);
});
