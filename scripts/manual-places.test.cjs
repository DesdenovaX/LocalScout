const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { DatabaseSync } = require('node:sqlite');
const i18next = require('i18next');
const { evaluate, functions, deferred, tick } = require('./test-support.cjs');
const distance = functions('src/services/location.ts', ['distanceMeters']).distanceMeters;
const manual = evaluate(fs.readFileSync('src/services/manualPlaces.ts', 'utf8'), { require: () => ({ distanceMeters: distance }) });
const gate = evaluate(fs.readFileSync('src/services/placeForm.ts', 'utf8')).getMissingPlaceField;
const point = { latitude: 30, longitude: 31 };
const place = { id: 'manual', name: 'الحرمين', photos: [], categories: ['shop'], keywords: [], location: point, addedManually: true, needsPhotoVerification: true };

function find(node, predicate) {
  if (predicate(node)) return node;
  return ts.forEachChild(node, child => find(child, predicate));
}
function parsed(file) { return ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX); }

test('long press drops an exact pin and the plus action opens Add Place with that location', () => {
  const tree = parsed('src/components/map/MapView.tsx');
  const long = find(tree, n => ts.isJsxAttribute(n) && n.name.getText(tree) === 'onLongPress');
  const added = [], pins = [];
  const globals = { mini: false, onAddPinnedPlace: value => added.push(value), getPinnedLocation: manual.getPinnedLocation,
    setInternalSelectedPlaceId() {}, onDismissPlace() {}, setPendingPin: value => pins.push(value) };
  const handler = evaluate(`exports.handler=${long.initializer.expression.getText(tree)}`, globals).handler;
  handler({nativeEvent:{lngLat:[31.234, 30.123]}});
  assert.deepEqual(JSON.parse(JSON.stringify(pins[0])), {latitude:30.123,longitude:31.234});
  const plus = find(tree, n => ts.isJsxAttribute(n) && n.name.getText(tree) === 'onPress' && n.initializer?.getText(tree).includes('onAddPinnedPlace?.(pendingPin)'));
  let stopped=false;
  evaluate(`exports.press=${plus.initializer.expression.getText(tree)}`, {...globals,pendingPin:pins[0]}).press({stopPropagation(){stopped=true;}});
  assert.equal(stopped,true);
  assert.equal(added[0], pins[0]);
  assert.equal(pins.at(-1), undefined);
  assert.equal(evaluate(`exports.handler=${long.initializer.expression.getText(tree)}`, {...globals,mini:true}).handler, undefined);
  for (const invalid of [[NaN,30],[31,Infinity],[181,30],[31,91]]) assert.equal(manual.getPinnedLocation(invalid),undefined);
});

test('manual saves need name, location and category but allow zero photos; regular saves still need photos', () => {
  const complete={manualEntry:true,name:'الحرمين',photoCount:0,hasLocation:true,categoryCount:1};
  assert.equal(gate(complete),undefined);
  assert.equal(gate({...complete,name:' '}),'add.missingName');
  assert.equal(gate({...complete,hasLocation:false}),'add.missingLocation');
  assert.equal(gate({...complete,categoryCount:0}),'add.missingCategory');
  assert.equal(gate({...complete,manualEntry:false}),'add.missingPhoto');
});

test('saving a pinned draft persists manual verification metadata and the exact location without a photo', async () => {
  const tree=parsed('src/screens/AddPlaceScreen.tsx');
  const save=find(tree,n=>ts.isVariableDeclaration(n)&&n.name.getText(tree)==='save');
  const writes=[];
  const handler=evaluate(`exports.save=${save.initializer.getText(tree)}`,{
    Keyboard:{dismiss(){}},saving:false,saveInFlight:{current:false},photos:[],menuPhotos:[],
    manualEntry:true,placeName:place.name,photoProofs:[],isManualPhotoVerified:manual.isManualPhotoVerified,location:point,categories:['shop'],keywordInput:'',keywords:[],
    photoExtractionsInFlight:{current:0},photoRetryInFlight:{current:false},identityReviews:[],
    getMissingPlaceField:gate,setFormStatus(){},t:key=>key,draftGeneration:{current:0},
    getDataGeneration:()=>0,isDataGenerationCurrent:()=>true,setSaving(){},
    withSaveTimeout:async value=>value,enrichLocationCountry:async value=>value,
    canonicalTermPool:[],mergeTerms:(a,b)=>[...a,...b],addManagedCategory(){},addManagedTag(){},phoneNumbers:[],
    normalizePhoneNumbers:value=>value,openTime:'',closeTime:'',editing:undefined,
    addPlace:async value=>writes.push(value),translateTermsAndCache:async()=>{},uniqueTerms:value=>value,
    refreshLinks:async()=>{},showMessage(){},finishAddFlow(){},
  }).save;
  await handler();
  assert.equal(writes.length,1);assert.equal(writes[0].addedManually,true);assert.equal(writes[0].needsPhotoVerification,true);
  assert.equal(writes[0].name,place.name);assert.equal(writes[0].photos.length,0);assert.equal(writes[0].location,point);
});

test('backup import keeps genuine manual verification flags and rejects truthy non-boolean flag values', async () => {
  const api=functions('src/services/backup.ts',['CONTROL_CHARS','backupPlaceToPlace','isRecord','cleanOptionalText','cleanText','cleanStringArray','clampNumber','sanitizeWorkingHours','sanitizeIsoDate'],{
    sanitizeCountryCode:value=>value,normalizePhoneNumbers:()=>[],uuid:()=> 'new-id',
  });
  const restored=await api.backupPlaceToPlace({...place,createdAt:'2026-10-07T00:00:00Z',updatedAt:'2026-10-07T00:00:00Z'});
  assert.equal(restored.addedManually,true);assert.equal(restored.needsPhotoVerification,true);
  const old=await api.backupPlaceToPlace({...place,addedManually:'true',needsPhotoVerification:1});
  assert.equal(old.addedManually,false);assert.equal(old.needsPhotoVerification,false);
});

test('100m boundary includes pending manual entries only', () => {
  assert.equal(manual.shouldOfferManualVerification(place,100),true);
  for (const distance of [100.01,-1,NaN,Infinity]) assert.equal(manual.shouldOfferManualVerification(place,distance),false);
  assert.equal(manual.shouldOfferManualVerification({...place,needsPhotoVerification:false},0),false);
  assert.equal(manual.shouldOfferManualVerification({...place,needsPhotoVerification:undefined},0),false);
});

test('verification atomically adds the live photo to the latest record without replacing edited fields', async () => {
  const writes=[];
  const latest={...place,name:'Updated name',photos:['gallery.jpg'],personalNote:'Keep me'};
  assert.equal(await manual.verifyManualPlaceWithPhoto(place.id,'live.jpg',{
    getPlace:async()=>latest, updatePlace:async(id,draft)=>writes.push({id,draft}),
  },{uri:'live.jpg',name:latest.name,location:point}),true);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)),[{id:place.id,draft:{photos:['gallery.jpg','live.jpg'],needsPhotoVerification:false}}]);
  for (const current of [undefined,{...place,needsPhotoVerification:false}]) {
    assert.equal(await manual.verifyManualPlaceWithPhoto(place.id,'live.jpg',{getPlace:async()=>current,updatePlace:async()=>assert.fail('stale write')}),false);
  }
  assert.equal(await manual.verifyManualPlaceWithPhoto(place.id,'live.jpg',{getPlace:async()=>place,updatePlace:async()=>assert.fail('unreviewed write')}),false);
  await assert.rejects(()=>manual.verifyManualPlaceWithPhoto(place.id,'live.jpg',{getPlace:async()=>place,updatePlace:async()=>{throw Error('disk full');}},{uri:'live.jpg',name:place.name,location:point}),/disk full/);
});

test('photo capture, review switching and accepting retain live provenance; gallery does not verify', async () => {
  const tree = parsed('src/screens/AddPlaceScreen.tsx');
  const local = name => find(tree,n=>ts.isVariableDeclaration(n)&&n.name.getText(tree)===name).initializer.getText(tree);
  let review;
  const open = evaluate(`exports.open=${local('openPhotoReview')}`,{normalizePhotoForReview:async uri=>uri,setPhotoReview:value=>{review=value;}}).open;
  await open('gallery','place'); assert.equal(review.live,false);
  await open('camera','place','shot',true); assert.equal(review.live,true);
  let shots=[];
  await evaluate(`exports.capture=${local('captureForReview')}`,{
    cameraTarget:'place',cameraCapturing:false,cameraShots:[],photos:[],menuPhotos:[],
    getPhotoCount:()=>0,setCameraCapturing(){},setFormStatus(){},captureRaw:async()=>'raw.jpg',
    draftGeneration:{current:0},getCurrentLocation:async()=>point,
    setCameraShots:fn=>{shots=fn(shots);},
  }).capture();
  assert.equal(shots[0].live,true);
  const writes=[];
  function accept(live,target) {
    return evaluate(`exports.accept=${local('saveReviewedPhoto')}`,{
      photoReview:{...review,live,target},photoReviewSaving:false,pendingPhotoReviews:[],photos:[],menuPhotos:[],location:point,reserveVerificationSlot:false,
      getPhotoCount:()=>0,draftGeneration:{current:0},setPhotoReviewSaving(){},setLocating(){},
      compressAndStorePhoto:async()=>'saved.jpg',photoOwner:{current:{}},setFormStatus(){},
      setPhotos(){},setMenuPhotos(){},photoCaptureLocations:{current:new Map()},editing:place,
      verifyManualPlaceWithPhoto:async()=>{writes.push(target);return true;},getPlaceAsync:async()=>place,updatePlace(){},
      dismissManualPlaceVerification:async()=>{},setPhotoReview(){},readPhotoDetails:async()=>{},t:key=>key,
    }).accept();
  }
  await accept(false,'place'); await accept(true,'menu'); assert.equal(writes.length,0);
  await accept(true,'place'); assert.deepEqual(writes,[], 'attaching a live photo no longer verifies before visual review and Save');
});

test('verification metadata survives the lightweight map projection and JSON database round trip', () => {
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE places(id TEXT,payload_json TEXT)');
  db.prepare('INSERT INTO places VALUES (?,?)').run(place.id,JSON.stringify(place));
  const api=functions('src/services/placeDatabase.ts',['MAP_PLACE_COLUMNS','mapRowToPlace','parseStringArray'],{
    sanitizeCountryCode:value=>value,parseWorkingHours:()=>undefined,clampRating:value=>value,
  });
  const projection=api.MAP_PLACE_COLUMNS.split('CASE WHEN').slice(1).map(value=>'CASE WHEN'+value).join('');
  const row=db.prepare(`SELECT id, ${projection} FROM places`).get();
  const mapped=api.mapRowToPlace(row);
  assert.equal(mapped.addedManually,true); assert.equal(mapped.needsPhotoVerification,true);
  assert.equal(JSON.parse(db.prepare('SELECT payload_json FROM places').get().payload_json).needsPhotoVerification,true);
  db.close();
});

async function notificationFixture(language, getPlace=async()=>place) {
  const i18n=i18next.createInstance();
  await i18n.init({lng:language,resources:{en:{translation:require('../src/i18n/translations/en.json')},ar:{translation:require('../src/i18n/translations/ar.json')}},interpolation:{escapeValue:false}});
  const scheduled=[],dismissed=[],saved=new Map();
  let generation=0,permission=true;
  const api=functions('src/services/notifications.ts',['NOTIFIED_KEY','PROXIMITY_NOTIFICATION_COOLDOWN_MS','ALERT_CHANNEL_ID','inFlightProximityNotifications','canNotify','markNotified','notifyManualPlaceVerification'],{
    shouldOfferManualVerification:manual.shouldOfferManualVerification,Platform:{OS:'android'},i18n,
    storage:{getString:key=>saved.get(key),set:(key,value)=>saved.set(key,value)},
    getDataGeneration:()=>generation,isDataGenerationCurrent:value=>value===generation,
    requestNotificationPermission:async()=>({granted:permission}),ensureAlertChannel:async()=>{},
    getPlaceFromDatabase:getPlace,getPlaceDisplayName:value=>value.name,
    Notifications:{AndroidNotificationPriority:{HIGH:1},scheduleNotificationAsync:async value=>{scheduled.push(value);return 'notice';},dismissNotificationAsync:async id=>dismissed.push(id),cancelScheduledNotificationAsync:async()=>{}},
  });
  return {api,scheduled,dismissed,saved,i18n,reset:()=>{generation++;},deny:()=>{permission=false;}};
}

test('notification is two localized lines and concurrent checks/cooldown do not spam', async () => {
  for (const language of ['en','ar']) {
    const f=await notificationFixture(language);
    await Promise.all([f.api.notifyManualPlaceVerification(place,50),f.api.notifyManualPlaceVerification(place,50)]);
    await f.api.notifyManualPlaceVerification(place,50);
    assert.equal(f.scheduled.length,1);
    const content=f.scheduled[0].content;
    assert.equal(content.title,language==='en'?'You Added الحرمين Manually':'أضفت الحرمين يدويًا');
    assert.equal(content.body,language==='en'?'Would you like to add a live Photo to Verify?':'هل ترغب في التقاط صورة مباشرة لتأكيد المكان؟');
    assert.equal(content.data.type,'manual-place-verification');
    assert.equal(manual.getManualVerificationPlaceId(content.data),place.id);
    const restarted=await notificationFixture(language);
    for (const [key,value] of f.saved) restarted.saved.set(key,value);
    await restarted.api.notifyManualPlaceVerification(place,50); assert.equal(restarted.scheduled.length,0);
  }
});

test('deleted, verified, denied or reset data never schedules verification', async () => {
  for (const current of [undefined,{...place,needsPhotoVerification:false}]) {
    const f=await notificationFixture('en',async()=>current);
    await f.api.notifyManualPlaceVerification(place,10); assert.equal(f.scheduled.length,0);
  }
  const f=await notificationFixture('en'); f.deny();
  await f.api.notifyManualPlaceVerification(place,10); assert.equal(f.scheduled.length,0);
  const pending=deferred(),r=await notificationFixture('en',()=>pending.promise);
  const job=r.api.notifyManualPlaceVerification(place,10); await tick(); r.reset(); pending.resolve(place); await job;
  assert.equal(r.scheduled.length,0);
});

test('manual reminders work without Explorer or shopping items and durable verification wins over stale memory', async () => {
  const offered=[];let durable=[place],radius;
  const api=functions('src/hooks/useProximityAlert.ts',['checkProximityAtLocation','mergePlacesById'],{
    useShoppingListStore:{getState:()=>({getNotificationItems:()=>[]})},usePlacesStore:{getState:()=>({places:[place]})},
    getProximityNotificationRange:()=>20,loadNearbyPlacesFromDatabase:async(_,value)=>{radius=value;return durable;},
    MANUAL_PLACE_VERIFICATION_RADIUS_METERS:100,shouldOfferManualVerification:manual.shouldOfferManualVerification,
    distanceMeters:()=>80,notifyManualPlaceVerification:async value=>offered.push(value),
    isExplorerModeEnabled:()=>false,cancelScheduledProximityNotifications:async()=>{},
  });
  await api.checkProximityAtLocation(point); assert.equal(offered.length,1);assert.equal(radius,100);
  durable=[{...place,needsPhotoVerification:false}];
  await api.checkProximityAtLocation(point); assert.equal(offered.length,1);
});

test('notification routing accepts only the verification type and a real place ID', () => {
  for (const data of [undefined,{}, {type:'proximity',placeId:place.id},{type:'manual-place-verification',placeId:5},{type:'manual-place-verification',placeId:' '}]) assert.equal(manual.getManualVerificationPlaceId(data),undefined);
});

function navigationHarness({last,lookup=async()=>place}={}) {
  const states=[],refs=[],effects=[];let index=0,ready=false,listener,reads=0;
  const navigated=[];
  const nav={isReady:()=>ready,navigate:(...args)=>navigated.push(args)};
  const api=functions('src/hooks/useManualVerificationNavigation.ts',['useManualVerificationNavigation'],{
    useNavigationContainerRef:()=>nav,
    useState:initial=>{const id=index++; if(!(id in states)) states[id]=initial;return[states[id],value=>{states[id]=value;}];},
    useRef:initial=>{const id=index++;return refs[id]??(refs[id]={current:initial});},
    useEffect:(callback,deps)=>{
      const id=index++,previous=effects[id];
      if(!previous||deps.some((value,n)=>value!==previous.deps[n])) {
        previous?.cleanup?.();effects[id]={deps,callback,pending:true};
      }
    },
    Notifications:{addNotificationResponseReceivedListener:cb=>{listener=cb;return{remove(){}};},getLastNotificationResponseAsync:async()=>last,clearLastNotificationResponseAsync:async()=>{}},
    usePlacesStore:{getState:()=>({getPlaceAsync:async id=>{reads++;return lookup(id);}})},
    getManualVerificationPlaceId:manual.getManualVerificationPlaceId,getDataGeneration:()=>0,isDataGenerationCurrent:()=>true,
  });
  let result;
  function render(){index=0;result=api.useManualVerificationNavigation();for(const effect of effects.filter(Boolean)){if(effect.pending){effect.pending=false;effect.cleanup=effect.callback();}}}
  render();
  return {render,navigated,get reads(){return reads;},open(){ready=true;result.onReady();render();},tap:value=>listener(value)};
}
function response(id='verification-1') {return {notification:{request:{identifier:id,content:{data:{type:'manual-place-verification',placeId:place.id}}}}};}

test('a cold-start notification waits for navigation, opens edit with camera request, and is consumed once', async () => {
  const h=navigationHarness({last:response()});await tick();h.render();
  assert.equal(h.reads,0);assert.equal(h.navigated.length,0);
  h.open();await tick();
  assert.equal(h.navigated.length,1);
  const [screen,options]=h.navigated[0];
  assert.equal(screen,'Tabs');assert.equal(options.screen,'AddPlace');
  assert.equal(options.params.placeId,place.id);assert.equal(options.params.verificationRequest,'verification-1');
  h.tap(response());h.render();await tick();assert.equal(h.navigated.length,1);
});

test('notification taps for deleted places do nothing; verified places open details without camera', async () => {
  for (const current of [undefined,{...place,needsPhotoVerification:false}]) {
    const h=navigationHarness({lookup:async()=>current});h.open();h.tap(response());h.render();await tick();
    assert.equal(h.navigated.length,current?1:0);
    if(current) assert.equal(h.navigated[0][0],'PlaceDetails');
  }
});

test('an older delayed notification lookup cannot open the camera over a newer notification', async () => {
  const first=deferred();let requests=0;
  const h=navigationHarness({lookup:()=>++requests===1?first.promise:Promise.resolve(place)});
  h.open();h.tap(response('old'));h.render();
  h.tap(response('new'));h.render();await tick();first.resolve(place);await tick();
  assert.equal(h.navigated.length,1);assert.equal(h.navigated[0][1].params.verificationRequest,'new');
});

test('notification camera waits for the requested edit form rather than using the previous draft', () => {
  const tree=parsed('src/screens/AddPlaceScreen.tsx');
  const effect=find(tree,n=>ts.isCallExpression(n)&&n.expression.getText(tree)==='useEffect'&&n.arguments[0]?.getText(tree).includes('handledVerificationRequest.current === request'));
  const handled={current:undefined},opened=[];
  function run(preparedEditingRequest) {
    evaluate(`${effect.getText(tree)}`,{
      useEffect:callback=>callback(),route:{params:{verificationRequest:'tap'}},editing:place,preparedEditingRequest,
      handledVerificationRequest:handled,startCamera:async target=>opened.push(target),
    });
  }
  run('other:edit');assert.equal(opened.length,0);assert.equal(handled.current,undefined);
  run(`${place.id}:tap`);assert.deepEqual(opened,['place']);
  run(`${place.id}:tap`);assert.equal(opened.length,1);
});

test('the selected map card refreshes after live verification, clears on deletion and rejects an old lookup', async () => {
  const tree=parsed('src/screens/HomeScreen.tsx');
  const effect=find(tree,n=>ts.isCallExpression(n)&&n.expression.getText(tree)==='useEffect'&&n.arguments[0]?.getText(tree).includes('const placeId = focusedPlace?.id'));
  const code=effect.getText(tree);
  let selected=place,cleanup;
  const lookup=deferred();
  function run(getPlaceAsync) {
    evaluate(code,{focusedPlace:selected,getPlaceAsync,places:[selected],useEffect:callback=>{cleanup=callback();},setFocusedPlace:fn=>{selected=fn(selected);}});
  }
  run(async()=>({...place,needsPhotoVerification:false}));await tick();
  assert.equal(selected.needsPhotoVerification,false);
  run(()=>lookup.promise);cleanup();selected={...place,id:'other'};lookup.resolve(place);await tick();
  assert.equal(selected.id,'other');
  run(async()=>undefined);await tick();assert.equal(selected,undefined);
});
