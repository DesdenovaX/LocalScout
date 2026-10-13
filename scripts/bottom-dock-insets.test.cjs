const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');
const { functions, evaluate } = require('./test-support.cjs');
const { getBottomDockStyle } = functions('src/navigation/bottomDock.ts', ['getBottomDockStyle'], {
  BOTTOM_DOCK_SIDE_INSET: 14, BOTTOM_DOCK_BOTTOM_GAP: 2, BOTTOM_TAB_HEIGHT: 68,
});

test('all dock styles keep the full dock above Android gesture and three-button navigation', () => {
  for (const bottomInset of [0, 24, 48]) {
    for (const mode of ['light', 'dark']) {
      for (const joined of [false, true]) {
        const style = getBottomDockStyle({ bottomInset, mode, joined, glow: '#fff', raised: {} });
        assert.equal(style.bottom, bottomInset + 2);
        assert.equal(style.position, 'absolute');
        assert.equal(style.height, 68);
        assert.equal(style.start, 14);
        assert.equal(style.end, 14);
      }
    }
  }
});

test('Add Place restores the complete inset-aware dock before and after the camera closes', () => {
  const source = ts.createSourceFile('AddPlaceScreen.tsx', fs.readFileSync('src/screens/AddPlaceScreen.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  function find(node) {
    if (ts.isCallExpression(node) && node.expression.getText(source) === 'useEffect' && node.arguments[0].getText(source).includes('navigation.setOptions({ tabBarStyle:')) return node;
    return ts.forEachChild(node, find);
  }
  const effect = find(source);
  assert.ok(effect);
  assert.match(effect.arguments[1].getText(source), /tabBarStyle/);
  for (const cameraActive of [false, true]) {
    const calls = [];
    const tabBarStyle = getBottomDockStyle({ bottomInset: 48, mode: 'dark', glow: '#fff', raised: {} });
    const { cleanup } = evaluate(`exports.cleanup=(${effect.arguments[0].getText(source)})();`, {
      navigation: { setOptions: options => calls.push(options) }, cameraActive, tabBarStyle,
    });
    assert.equal(calls[0].tabBarStyle.bottom, 50);
    assert.equal(calls[0].tabBarStyle.display, cameraActive ? 'none' : undefined);
    cleanup();
    assert.equal(calls[1].tabBarStyle, tabBarStyle);
    assert.equal(calls[1].tabBarStyle.display, undefined);
  }
});
