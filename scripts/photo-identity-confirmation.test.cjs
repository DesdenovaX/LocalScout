const fs = require('node:fs');
const ts = require('typescript');
const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluate, functions, deferred, tick } = require('./test-support.cjs');
const distanceMeters = functions('src/services/location.ts', ['distanceMeters']).distanceMeters;
const manual = evaluate(fs.readFileSync('src/services/manualPlaces.ts', 'utf8'), { require: () => ({ distanceMeters }) });
const point = { latitude: 30, longitude: 31 };
const strong = { isPlacePhoto: true, placeName: 'New Cafe', nameConfidence: 0.96, categories: ['Cafe'], keywords: ['Coffee'] };
function find(node, predicate) {
  if (predicate(node)) return node;
  return ts.forEachChild(node, child => find(child, predicate));
}
function tree(file) { return ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX); }
const source = tree('src/screens/AddPlaceScreen.tsx');
const local = name => find(source, node => ts.isVariableDeclaration(node) && node.name.getText(source) === name).initializer.getText(source);
function identityFixture({ photos = ['photo'], capture = point, generation = 0, draftGeneration = 0, oldName = 'Old Cafe', choiceLocation = false, manualName = 'Hand entered cafe' } = {}) {
  const state = { reviews: [], proofs: [], status: '', name: oldName, location: point };
  const update = key => value => { state[key] = typeof value === 'function' ? value(state[key]) : value; };
  const globals = { ...manual, t: key => key, attachedPhotos: { current: photos },
    formIdentity: { current: { name: oldName, location: point, manualEntry: true } },
    photoCaptureLocations: { current: new Map(capture ? [['photo', capture]] : []) },
    setIdentityReviews: update('reviews'), setPhotoProofs: update('proofs'), setPhotoInfoStatus: update('status'),
    draftGeneration: { current: draftGeneration }, setPlaceName: update('name'), focusMapLocation: update('location'),
    manualPhotoName: manualName, usePhotoLocation: choiceLocation, manualEntry: true,
    setEditingPhotoIdentity() {}, setUsePhotoLocation() {},
  };
  return { state, queue: details => evaluate(`exports.queue=${local('queuePhotoIdentity')}`, globals).queue('photo', details, generation),
    resolve: choice => evaluate(`exports.resolve=${local('resolvePhotoIdentity')}`, { ...globals, identityReviews: state.reviews }).resolve(choice) };
}

test('unrelated, unreadable, absent or malformed visual evidence cannot verify a place', () => {
  for (const details of [{}, { ...strong, isPlacePhoto: false }, { ...strong, isPlacePhoto: 'true' },
    { ...strong, placeName: '' }, { ...strong, nameConfidence: 0.84 }, { ...strong, nameConfidence: NaN },
    { ...strong, nameConfidence: 96 }, { ...strong, nameConfidence: '0.96' }]) {
    assert.equal(manual.hasPlacePhotoEvidence(details), false);
    const f = identityFixture(); f.queue(details);
    assert.equal(f.state.reviews.length, 0);
    assert.equal(f.state.proofs.length, 0);
    assert.equal(f.state.status, 'add.photoVerificationRejected');
  }
});

test('keep saved name, use photo name and manual name require explicit review before creating proof', () => {
  for (const [choice, expected] of [['old', 'Old Cafe'], ['photo', 'New Cafe'], ['manual', 'Hand entered cafe']]) {
    const f = identityFixture(); f.queue(strong);
    assert.equal(f.state.proofs.length, 0);
    assert.equal(f.state.reviews[0].oldName, 'Old Cafe');
    assert.equal(f.state.reviews[0].details.placeName, 'New Cafe');
    f.resolve(choice);
    assert.equal(f.state.name, expected);
    assert.equal(f.state.reviews.length, 0);
    assert.equal(manual.isManualPhotoVerified(f.state.proofs, ['photo'], expected, point), true);
    assert.equal(f.state.status, 'add.photoVerificationReady');
  }
});

test('capture GPS can update the pin; keeping a distant pin never verifies, and gallery has no live proof', () => {
  const far = { latitude: 30.1, longitude: 31.1 };
  const keep = identityFixture({ capture: far }); keep.queue(strong); keep.resolve('photo');
  assert.equal(manual.isManualPhotoVerified(keep.state.proofs, ['photo'], keep.state.name, point), false);
  assert.equal(keep.state.status, 'add.photoVerificationLocation');
  const update = identityFixture({ capture: far, choiceLocation: true }); update.queue({ ...strong, address: '12 Visible Street' }); update.resolve('photo');
  assert.equal(update.state.location.latitude, far.latitude);
  assert.equal(update.state.location.address, '12 Visible Street');
  assert.equal(manual.isManualPhotoVerified(update.state.proofs, ['photo'], update.state.name, update.state.location), true);
  const noGps = identityFixture({ capture: null }); noGps.queue(strong); noGps.resolve('photo');
  assert.equal(noGps.state.proofs.length, 0);
  assert.equal(noGps.state.status, 'add.photoVerificationLiveRequired');
});

test('deleted photos, changed drafts and empty manual names cannot deliver verification', () => {
  const deleted = identityFixture({ photos: [] }); deleted.queue(strong);
  assert.equal(deleted.state.reviews.length, 0);
  const stale = identityFixture({ generation: 1, draftGeneration: 2 }); stale.queue(strong); stale.resolve('photo');
  assert.equal(stale.state.name, 'Old Cafe'); assert.equal(stale.state.proofs.length, 0);
  const empty = identityFixture({ manualName: ' ' }); empty.queue(strong); empty.resolve('manual');
  assert.equal(empty.state.reviews.length, 1); assert.equal(empty.state.proofs.length, 0);
});

test('a reviewed photo loses verification when removed, renamed or moved away', () => {
  const proof = [{ uri: 'photo', name: 'الحرمين', location: point }];
  assert.equal(manual.isManualPhotoVerified(proof, ['photo'], ' الْحرمين ', point), true);
  assert.equal(manual.isManualPhotoVerified(proof, [], 'الحرمين', point), false);
  assert.equal(manual.isManualPhotoVerified(proof, ['photo'], 'Other cafe', point), false);
  assert.equal(manual.isManualPhotoVerified(proof, ['photo'], 'الحرمين', { latitude: 30.01, longitude: 31 }), false);
  assert.equal(manual.isManualPhotoVerified(proof, ['photo'], 'الحرمين'), false);
});

test('themed confirmation waits for an explicit answer and defaults to cancellation without a host', async () => {
  const { confirmDelete, confirmation } = evaluate(fs.readFileSync('src/services/confirmDelete.ts', 'utf8'));
  assert.equal(await confirmDelete(key => key, 'Cafe'), false);
  const dispose = confirmation.registerHost('root', true);
  for (const accept of [false, true]) {
    let resolved = false;
    const pending = confirmDelete((key, values) => values?.item ?? key, 'Cafe').then(value => { resolved = true; return value; });
    await tick(); assert.equal(resolved, false);
    const popup = confirmation.getSnapshot();
    assert.equal(popup.title, 'common.deleteConfirmTitle');
    assert.equal(popup.message, 'Cafe');
    confirmation.answer(popup.id, accept);
    assert.equal(await pending, accept);
    assert.equal(confirmation.getSnapshot(), undefined);
  }
  dispose();
});

test('confirmations queue independently and stale or repeated answers cannot delete the next item', async () => {
  const { confirmDelete, confirmation } = evaluate(fs.readFileSync('src/services/confirmDelete.ts', 'utf8'));
  const dispose = confirmation.registerHost('root', true);
  const first = confirmDelete(key => key, 'First');
  const firstId = confirmation.getSnapshot().id;
  const second = confirmDelete(key => key, 'Second');
  confirmation.answer(firstId + 100, true);
  assert.equal(confirmation.getSnapshot().id, firstId);
  confirmation.answer(firstId, true);
  assert.equal(await first, true);
  let resolved = false; second.then(() => { resolved = true; });
  confirmation.answer(firstId, true);
  await tick(); assert.equal(resolved, false);
  confirmation.answer(confirmation.getSnapshot().id, false);
  assert.equal(await second, false);
  dispose();
});

test('nested modal confirmations use the top host, cancel on teardown and return safely to the root', async () => {
  const { confirmDelete, confirmation } = evaluate(fs.readFileSync('src/services/confirmDelete.ts', 'utf8'));
  const removeModal = confirmation.registerHost('photo-preview', false);
  const removeRoot = confirmation.registerHost('root', true);
  let changes = 0;
  const unsubscribe = confirmation.subscribe(() => changes++);
  const pending = confirmDelete(key => key, 'Photo');
  const queued = confirmDelete(key => key, 'Another photo');
  assert.equal(confirmation.getSnapshot().host, 'photo-preview');
  removeModal();
  assert.equal(await pending, false); assert.equal(await queued, false);
  assert.equal(confirmation.getSnapshot(), undefined);
  const rootRequest = confirmDelete(key => key, 'Place');
  assert.equal(confirmation.getSnapshot().host, 'root');
  removeRoot(); assert.equal(await rootRequest, false);
  assert.ok(changes >= 4);
  unsubscribe();
});

test('shopping delete and completion wait for approval and preserve items on cancellation', async () => {
  const shopping = tree('src/screens/ShoppingListScreen.tsx');
  for (const operation of ['removeItem', 'completeItem']) {
    const button = find(shopping, node => ts.isJsxAttribute(node) && node.name.getText(shopping) === 'onPress' && node.initializer?.getText(shopping).includes(`${operation}(item.id)`));
    for (const accept of [false, true]) {
      const approval = deferred(); const writes = [];
      const handler = evaluate(`exports.press=${button.initializer.expression.getText(shopping)}`, {
        t: key => key, item: { id: 'milk', serviceName: 'Milk' }, confirmDelete: () => approval.promise,
        [operation]: id => writes.push(id),
      }).press;
      const pending = handler(); await tick(); assert.equal(writes.length, 0);
      approval.resolve(accept); await pending;
      assert.deepEqual(writes, accept ? ['milk'] : []);
    }
  }
});

test('deleting a draft photo preserves it until confirmation, including its verification proof', async () => {
  for (const accept of [false, true]) {
    const approval = deferred(); const removed = []; let photos = ['photo']; let proofs = [{ uri: 'photo' }];
    const handler = evaluate(`exports.remove=${local('removePhoto')}`, { t: key => key, confirmDelete: () => approval.promise,
      draftGeneration: { current: 0 }, releasePhoto: (_owner, uri) => removed.push(uri), photoOwner: { current: {} }, requestPhotoCleanup: async () => {},
      setPhotos: fn => { photos = fn(photos); }, setMenuPhotos() {}, manualEntry: true, editing: { photos: ['photo'] }, setVerificationPhotoRemoved() {},
      attachedPhotos: { current: photos }, photoCaptureLocations: { current: new Map() }, setPhotoProofs: fn => { proofs = fn(proofs); }, setIdentityReviews() {},
    }).remove;
    const pending = handler('photo'); await tick(); assert.deepEqual(removed, []);
    approval.resolve(accept); await pending;
    assert.equal(photos.length, accept ? 0 : 1); assert.equal(proofs.length, accept ? 0 : 1);
    assert.equal(removed.length, accept ? 1 : 0);
  }
});

test('saving persists verification only for reviewed evidence and waits for extraction or a pending popup', async () => {
  const gate = evaluate(fs.readFileSync('src/services/placeForm.ts', 'utf8')).getMissingPlaceField;
  for (const scenario of ['attached-only', 'reviewed', 'renamed', 'deleted-evidence', 'extracting', 'pending-popup']) {
    const writes = [];
    const globals = { ...manual, Keyboard: { dismiss() {} }, saving: false, saveInFlight: { current: false },
      photoExtractionsInFlight: { current: scenario === 'extracting' ? 1 : 0 }, photoRetryInFlight: { current: false },
      identityReviews: scenario === 'pending-popup' ? [{}] : [], photos: scenario === 'deleted-evidence' ? ['gallery'] : ['photo'], menuPhotos: [],
      manualEntry: true, placeName: scenario === 'renamed' ? 'Another place' : 'New Cafe',
      photoProofs: scenario === 'attached-only' ? [] : [{ uri: 'photo', name: 'New Cafe', location: point }],
      editing: undefined, location: point, categories: ['Cafe'], keywordInput: '', keywords: [], phoneNumbers: [], openTime: '', closeTime: '',
      getMissingPlaceField: gate, setFormStatus() {}, t: key => key, draftGeneration: { current: 0 },
      getDataGeneration: () => 0, isDataGenerationCurrent: () => true, setSaving() {},
      withSaveTimeout: async value => value, enrichLocationCountry: async value => value,
      canonicalTermPool: [], mergeTerms: (a, b) => [...a, ...b], addManagedCategory() {}, addManagedTag() {}, normalizePhoneNumbers: value => value,
      addPlace: async draft => writes.push(draft), translateTermsAndCache: async () => {}, uniqueTerms: value => value,
      refreshLinks: async () => {}, showMessage() {}, finishAddFlow() {},
    };
    await evaluate(`exports.save=${local('save')}`, globals).save();
    if (['extracting', 'pending-popup'].includes(scenario)) assert.equal(writes.length, 0);
    else { assert.equal(writes.length, 1); assert.equal(writes[0].needsPhotoVerification, scenario !== 'reviewed'); }
  }
});

test('photo parser fails closed for malformed evidence and never accepts guessed coordinate fields', () => {
  const parser = functions('src/services/photoExtraction.ts', ['CONTROL_CHARS', 'MAX_NAME_LENGTH', 'MAX_TAG_LENGTH',
    'sanitizeText', 'sanitizeTextArray', 'extractJsonObject', 'isLikelyAddressName', 'parsePhotoDetails'], { normalizePhoneNumbers: () => [] }).parsePhotoDetails;
  for (const confidence of ['0.99', 99, -1, null]) {
    assert.equal(manual.hasPlacePhotoEvidence(parser(JSON.stringify({ ...strong, nameConfidence: confidence }))), false);
  }
  const parsed = parser(JSON.stringify({ ...strong, address: '12 Visible Street', latitude: 30, longitude: 31 }));
  assert.equal(manual.hasPlacePhotoEvidence(parsed), true);
  assert.equal(parsed.address, '12 Visible Street');
  assert.equal(parsed.latitude, undefined); assert.equal(parsed.longitude, undefined);
  assert.equal(manual.hasPlacePhotoEvidence(parser('not json')), false);
});

test('live verification location refuses inaccurate GPS fixes and still permits normal location requests', async () => {
  for (const requireAccurate of [false, true]) {
    const api = functions('src/services/location.ts', ['getCurrentLocation', 'toPlaceLocation'], {
      requestForegroundLocation: async () => ({ granted: true }), withTimeout: promise => promise,
      Location: { Accuracy: { High: 3 }, getCurrentPositionAsync: async () => ({ coords: { ...point, accuracy: 200 } }) },
    });
    const result = await api.getCurrentLocation({ preferFresh: true, requiredAccuracy: 75, requireAccurate });
    assert.equal(Boolean(result), !requireAccurate);
  }
});

test('erasing the saved API key waits for confirmation and restores its draft when cancelled', async () => {
  const ai = tree('src/components/ui/AiSettingsForm.tsx');
  const commit = find(ai, node => ts.isVariableDeclaration(node) && node.name.getText(ai) === 'commit').initializer.arguments[0];
  for (const accept of [false, true]) {
    const approval = deferred(); const writes = []; const restored = [];
    const handler = evaluate(`exports.commit=${commit.getText(ai)}`, {
      getAiApiKey: async () => 'test-stored-key', confirmDelete: () => approval.promise, t: key => key,
      onCommit: (key, provider) => writes.push({ key, provider }), onApiKeyChange: key => restored.push(key), setStatus() {},
    }).commit;
    const pending = handler('', 'google'); await tick(); assert.deepEqual(writes, []);
    approval.resolve(accept); await pending;
    assert.equal(writes.length, accept ? 1 : 0);
    assert.equal(restored.length, accept ? 0 : 1);
  }
});

test('cleared ratings do not fall back to the legacy rating and do not save unsaved note deletions', async () => {
  const details = tree('src/screens/PlaceDetailsScreen.tsx');
  const getLocal = name => find(details, node => ts.isVariableDeclaration(node) && node.name.getText(details) === name).initializer.getText(details);
  const writes = []; let callback;
  const globals = { place: { id: 'cafe', personalRating: 4, personalNote: 'Keep saved note', publicNote: 'Keep public note' },
    ratingQuality: 4, ratingPrice: 4, note: '', publicNote: '', normalizeRating: value => value,
    updatePlacePrivateFields: async (id, draft) => writes.push(draft), setSaveError() {}, t: key => key,
    privateSaveTimeout: { current: undefined }, setTimeout: fn => { callback = fn; return 1; }, clearTimeout() {},
  };
  const api = evaluate(`const persistPrivateFields=${getLocal('persistPrivateFields')}; const savePrivateFields=${getLocal('savePrivateFields')}; exports.save=savePrivateFields;`, globals);
  api.save(undefined, 4); await callback(); await tick();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].ratingQuality, undefined);
  assert.equal(writes[0].ratingPrice, 4);
  assert.equal(writes[0].personalRating, undefined);
  assert.equal(writes[0].personalNote, 'Keep saved note');
  assert.equal(writes[0].publicNote, 'Keep public note');
});
