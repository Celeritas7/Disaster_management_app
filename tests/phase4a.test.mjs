import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const root=process.env.DMA_TEST_ROOT||join(dirname(fileURLToPath(import.meta.url)),'..');
const js=readFileSync(join(root,'app.js'),'utf8');
const sw=readFileSync(join(root,'service-worker.js'),'utf8');
const html=readFileSync(join(root,'index.html'),'utf8');
const css=readFileSync(join(root,'phase4a.css'),'utf8');
const manifest=JSON.parse(readFileSync(join(root,'manifest.webmanifest'),'utf8'));
const KEY='disaster-management:v1';
const v1=()=>({version:1,page:'watch',tourDone:true,tourStep:0,
  profile:{home:'Old home'},checks:{water:true},
  contacts:[{name:'Old primary',phone:'+819012345678',role:'primary'}],
  incident:{active:false,step:1,done:{},contacted:[],note:'Keep this note'},
  departure:{wallet:true,pass:false,phone:true,keys:false},strandedStep:2,
  night:{phase:'idle',limit:2,budget:3000,leave:'23:30',mode:'train',drinks:0,spent:0,note:'',costHistory:[]},
  logs:[{date:'Old',title:'Old activity',note:'Do not overwrite'}],rules:[]});

function harness(record=v1(),opts={}) {
  const stored=new Map(record===null?[]:[[KEY,typeof record==='string'?record:JSON.stringify(record)]]);
  const callbacks=new Map(),inputs=new Map();
  const app={innerHTML:'',contains:()=>true,querySelector:()=>null,querySelectorAll:()=>[]};
  const toast={textContent:'',classList:{add(){},remove(){}}};
  const replaced=[];
  const location={href:'',search:opts.search||'',pathname:'/Disaster_management_app/',hash:'',origin:'https://celeritas7.github.io'};
  const window={addEventListener(){},location,scrollTo(){},history:{replaceState:(_s,_t,url)=>replaced.push(url)}};
  let agree=opts.agree??true,copied=null;
  const navigator={onLine:false,userAgent:'Test',
    clipboard:{writeText:text=>{copied=text;return Promise.resolve();}}};
  if(opts.battery)navigator.getBattery=()=>Promise.resolve(opts.battery);
  const document={title:'',getElementById:id=>id==='app'?app:id==='toast'?toast:inputs.get(id)||null,
    createElement:()=>({}),addEventListener:(name,callback)=>callbacks.set(name,callback)};
  const storage={getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value),removeItem:key=>stored.delete(key)};
  vm.runInNewContext(js,{document,window,navigator,localStorage:storage,Date,Intl,URL,URLSearchParams,Blob,
    confirm:()=>agree,setTimeout:()=>1,clearTimeout(){}},{filename:'app.js'});
  return {app,toast,stored,replaced,record:()=>JSON.parse(stored.get(KEY)),
    click(action,dataset={}){callbacks.get('click')({target:{closest:()=>({dataset:{action,...dataset}})},preventDefault(){}});},
    type(id,value){inputs.set(id,{id,value});},
    setConfirm(value){agree=value;},get copied(){return copied;}};
}
const flush=()=>new Promise(resolve=>setTimeout(resolve,0));

test('old v1 records open with the original four items, keep their checks and gain an empty history',()=>{
  const h=harness();h.click('go',{page:'departure'});
  const record=h.record();
  assert.equal(record.version,1);
  assert.deepEqual(record.departure,{wallet:true,pass:false,phone:true,keys:false});
  assert.deepEqual(record.departureSetup,{hidden:[],custom:[],nextId:1});
  assert.deepEqual(record.departureHistory,[]);
  assert.equal(record.incident.note,'Keep this note');
  assert.equal(record.logs.at(-1).note,'Do not overwrite');
  assert.match(h.app.innerHTML,/2 not confirmed/);
  assert.match(h.app.innerHTML,/No departure checks saved yet/);
  assert.match(h.app.innerHTML,/No geofence, Bluetooth tag or automatic departure detection/);
});

test('personal items can be added, checked, confirmed and survive a reload; duplicates and blanks are refused',()=>{
  const h=harness();h.click('go',{page:'departure'});
  h.click('departure-customize');
  assert.match(h.app.innerHTML,/Your departure items/);
  h.type('departure-new-item','  Office   ID card ');h.click('departure-add');
  let record=h.record();
  assert.deepEqual(record.departureSetup.custom,[{id:'d-1',title:'Office ID card',checked:false}]);
  assert.equal(record.departureSetup.nextId,2);
  h.type('departure-new-item','office id card');h.click('departure-add');
  assert.match(h.toast.textContent,/already in your list/);
  h.type('departure-new-item','wallet');h.click('departure-add');
  assert.equal(h.record().departureSetup.custom.length,1);
  h.type('departure-new-item','   ');h.click('departure-add');
  assert.match(h.toast.textContent,/Type an item name/);
  h.click('departure-toggle',{id:'d-1'});
  assert.equal(h.record().departureSetup.custom[0].checked,true);
  assert.match(h.app.innerHTML,/Office ID card/);
  assert.match(h.app.innerHTML,/2 not confirmed/);
  const reload=harness(h.stored.get(KEY));reload.click('go',{page:'departure'});
  assert.equal(reload.record().departureSetup.custom[0].checked,true);
  reload.click('departure-all');record=reload.record();
  assert.equal(record.page,'watch');
  assert.equal(record.departureHistory.length,1);
  assert.equal(record.departureHistory[0].outcome,'confirmed');
  assert.deepEqual(record.departureHistory[0].unconfirmed,[]);
  assert.ok(record.departureHistory[0].confirmed.includes('Office ID card'));
  assert.match(record.logs[0].note,/Office ID card/);
  assert.equal(record.departureSetup.custom[0].checked,false);
  assert.equal(record.departure.wallet,false);
});

test('a personal item limit is enforced and at least one item always stays in the check',()=>{
  const h=harness();h.click('go',{page:'departure'});h.click('departure-customize');
  for(let n=1;n<=7;n++){h.type('departure-new-item','Item '+n);h.click('departure-add');}
  assert.equal(h.record().departureSetup.custom.length,6);
  assert.match(h.toast.textContent,/up to 6/);
  for(const id of ['wallet','pass','phone','keys'])h.click('departure-hide',{id});
  for(let n=1;n<=6;n++)h.click('departure-remove',{id:'d-'+n});
  const record=h.record();
  assert.equal(record.departureSetup.hidden.length,4);
  assert.equal(record.departureSetup.custom.length,1,'last visible item cannot be removed');
  assert.match(h.toast.textContent,/at least one item/);
  h.click('departure-hide',{id:'keys'});
  assert.deepEqual(h.record().departureSetup.hidden,['wallet','pass','phone']);
});

test('hiding an original item clears its check, shows again on demand, and hidden items are excluded from outcomes',()=>{
  const h=harness();h.click('go',{page:'departure'});h.click('departure-customize');
  h.click('departure-hide',{id:'wallet'});
  let record=h.record();
  assert.deepEqual(record.departureSetup.hidden,['wallet']);
  assert.equal(record.departure.wallet,false);
  assert.match(h.app.innerHTML,/2 not confirmed/);
  h.click('departure-missing');record=h.record();
  assert.equal(record.page,'stranded');
  assert.equal(record.departureHistory[0].outcome,'missing');
  assert.deepEqual(record.departureHistory[0].unconfirmed,['Transit pass','Keys']);
  assert.deepEqual(record.departureHistory[0].confirmed,['Phone']);
  assert.match(record.logs[0].note,/Not confirmed by you: Transit pass, Keys/);
  assert.equal(record.departure.phone,true,'missing keeps the in-progress checks');
  h.click('go',{page:'departure'});h.click('departure-customize');h.click('departure-hide',{id:'wallet'});
  assert.deepEqual(h.record().departureSetup.hidden,[]);
});

test('dismissal is recorded only in departure history and clears the check',()=>{
  const h=harness();h.click('go',{page:'departure'});
  const logs=h.record().logs.length;
  h.click('departure-dismiss');
  const record=h.record();
  assert.equal(record.page,'watch');
  assert.equal(record.departureHistory[0].outcome,'dismissed');
  assert.equal(record.departureHistory[0].source,'in-app');
  assert.equal(record.logs.length,logs);
  assert.deepEqual(record.departure,{wallet:false,pass:false,phone:false,keys:false});
  h.click('go',{page:'departure'});
  assert.match(h.app.innerHTML,/Dismissed/);
  assert.match(h.app.innerHTML,/You marked this check as not relevant/);
});

test('history clearing requires confirmation and is capped at 60 entries',()=>{
  const h=harness();h.click('go',{page:'departure'});
  for(let n=0;n<65;n++){h.click('go',{page:'departure'});h.click('departure-dismiss');}
  assert.equal(h.record().departureHistory.length,60);
  h.click('go',{page:'departure'});
  assert.match(h.app.innerHTML,/Showing the latest 8 of 60/);
  h.setConfirm(false);h.click('departure-history-clear');
  assert.equal(h.record().departureHistory.length,60);
  h.setConfirm(true);h.click('departure-history-clear');
  assert.equal(h.record().departureHistory.length,0);
});

test('damaged optional departure fields are dropped safely without losing the rest of the v1 record',()=>{
  const old=v1();
  old.departureSetup={hidden:['wallet','bogus','wallet'],custom:[{id:'d-3',title:'Umbrella',checked:1},{id:'bad',title:'X'},{id:'d-3',title:'Dup'},{id:'d-9',title:'   '},'nope'],nextId:-5};
  old.departureHistory=[{at:'2026-12-01T09:00:00.000Z',outcome:'confirmed',source:'shortcut',confirmed:['Wallet'],unconfirmed:[],battery:{level:55,charging:true}},
    {at:'yesterday',outcome:'confirmed'},{at:'2026-12-02T09:00:00.000Z',outcome:'teleported'},
    {at:'2026-12-03T09:00:00.000Z',outcome:'missing',source:'remote',confirmed:'Wallet',unconfirmed:['Keys',7],battery:{level:400}}];
  const h=harness(old);h.click('go',{page:'departure'});
  const record=h.record();
  assert.deepEqual(record.departureSetup.hidden,['wallet']);
  assert.deepEqual(record.departureSetup.custom,[{id:'d-3',title:'Umbrella',checked:true}]);
  assert.equal(record.departureSetup.nextId,4);
  assert.equal(record.departureHistory.length,2);
  assert.deepEqual(record.departureHistory[0].battery,{level:55,charging:true});
  assert.equal(record.departureHistory[1].source,'in-app');
  assert.deepEqual(record.departureHistory[1].confirmed,[]);
  assert.deepEqual(record.departureHistory[1].unconfirmed,['Keys']);
  assert.equal(record.departureHistory[1].battery,null);
  assert.equal(record.contacts[0].name,'Old primary');
});

test('the browser battery report is shown only when supplied, is labelled, and is snapshotted into history',async()=>{
  const none=harness();none.click('go',{page:'departure'});
  assert.match(none.app.innerHTML,/Battery not reported by this browser/);
  assert.doesNotMatch(none.app.innerHTML,/Browser reports \d+%/);
  none.click('departure-all');
  assert.equal(none.record().departureHistory[0].battery,null);

  const low=harness(v1(),{battery:{level:0.153,charging:false,addEventListener(){}}});
  low.click('go',{page:'departure'});
  await flush();low.click('departure-toggle',{id:'pass'});
  assert.match(low.app.innerHTML,/Browser reports 15% · not charging/);
  assert.match(low.app.innerHTML,/at or below 20% and not charging/);
  low.click('departure-all');
  assert.deepEqual(low.record().departureHistory[0].battery,{level:15,charging:false});

  const charging=harness(v1(),{battery:{level:0.12,charging:true,addEventListener(){}}});
  charging.click('go',{page:'departure'});await flush();charging.click('departure-toggle',{id:'pass'});
  assert.match(charging.app.innerHTML,/Browser reports 12% · charging/);
  assert.match(charging.app.innerHTML,/data-battery-warning hidden/);

  const broken=harness(v1(),{battery:{level:'unknown',charging:'maybe',addEventListener(){}}});
  broken.click('go',{page:'departure'});await flush();broken.click('departure-toggle',{id:'pass'});
  assert.match(broken.app.innerHTML,/Battery not reported by this browser/);
});

test('a shortcut link opens only allow-listed pages, labels the history entry, and is removed from the address',()=>{
  const h=harness(v1(),{search:'?open=departure'});
  assert.equal(h.record().page,'departure');
  assert.deepEqual(h.replaced,['/Disaster_management_app/']);
  assert.match(h.app.innerHTML,/Opened from a shortcut link/);
  assert.match(h.app.innerHTML,/does not know where you are/);
  h.click('departure-all');
  assert.equal(h.record().departureHistory[0].source,'shortcut');
  h.click('go',{page:'departure'});h.click('departure-dismiss');
  assert.equal(h.record().departureHistory[0].source,'in-app','only the first entry after the launch is labelled');

  const stranded=harness(v1(),{search:'?open=stranded&keep=1'});
  assert.equal(stranded.record().page,'stranded');
  assert.equal(stranded.record().strandedStep,0);
  assert.deepEqual(stranded.replaced,['/Disaster_management_app/?keep=1']);

  const bad=harness(v1(),{search:'?open=settings'});
  assert.equal(bad.record().page,'watch');
  assert.deepEqual(bad.replaced,['/Disaster_management_app/']);

  const active=v1();active.incident={active:true,step:4,done:{},contacted:[],note:'n',paused:true};
  const emergency=harness(active,{search:'?open=incident'});
  assert.equal(emergency.record().page,'incident');
  assert.equal(emergency.record().incident.paused,false);
  assert.equal(emergency.record().incident.step,4);
});

test('the shortcut link opens the emergency guide even when stored records are quarantined',()=>{
  const h=harness('{not json',{search:'?open=incident'});
  assert.equal(h.stored.get(KEY),'{not json','original bytes are never overwritten');
  assert.match(h.app.innerHTML,/First, protect yourself/);
});

test('copying the departure link gives an automation-friendly URL without location data',async()=>{
  const h=harness();h.click('go',{page:'departure'});
  h.click('copy-departure-link');await flush();
  assert.equal(h.copied,'https://celeritas7.github.io/Disaster_management_app/?open=departure');
  assert.match(h.app.innerHTML,/this app never receives it/);
});

test('manifest shortcuts, offline shell and stylesheet are wired for Phase 4A',()=>{
  const urls=manifest.shortcuts.map(s=>s.url);
  assert.deepEqual(urls,['./?open=departure','./?open=incident','./?open=stranded']);
  for(const s of manifest.shortcuts){assert.ok(s.name&&s.short_name);assert.ok(s.icons[0].src.startsWith('./'));}
  assert.match(sw,/disaster-management-app-v14/);
  assert.match(sw,/'\.\/phase4a\.css'/);
  assert.match(html,/href="\.\/phase4a\.css"/);
  assert.match(css,/\.p4a-item-list \.btn\{min-height:44px/);
  assert.match(css,/\.p4a-add-row input\{[^}]*min-height:44px/);
  assert.doesNotMatch(js,/watchPosition|getCurrentPosition\([^)]*departure|requestDevice|requestLEScan/);
});
