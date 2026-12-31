import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

// UI and copy polish (cache v15). Layout and wording only: the stored record,
// field names and the disaster-management:v1 key must not change.
const root=process.env.DMA_TEST_ROOT||join(dirname(fileURLToPath(import.meta.url)),'..');
const js=readFileSync(join(root,'app.js'),'utf8');
const css=readFileSync(join(root,'mobile-ux.css'),'utf8');
const sw=readFileSync(join(root,'service-worker.js'),'utf8');
const KEY='disaster-management:v1';
const v1=(patch={})=>({version:1,page:'watch',tourDone:true,tourStep:0,profile:{home:'Old home'},checks:{},
  contacts:[{name:'Primary',phone:'+819012345678',role:'primary'}],
  incident:{active:false,step:1,done:{},contacted:[],note:''},
  departure:{wallet:false,pass:false,phone:false,keys:false},strandedStep:0,
  night:{phase:'idle',limit:2,budget:3000,leave:'23:30',mode:'train',drinks:0,spent:0,note:'',costHistory:[]},
  logs:[],rules:[],...patch});

function harness(record=v1()) {
  const stored=new Map([[KEY,JSON.stringify(record)]]);
  const callbacks=new Map();
  const app={innerHTML:'',contains:()=>true,querySelector:()=>null,querySelectorAll:()=>[]};
  const toast={textContent:'',classList:{add(){},remove(){}}};
  const window={addEventListener(){},location:{href:'',search:'',pathname:'/',hash:''},scrollTo(){},history:{replaceState(){}}};
  const document={title:'',getElementById:id=>id==='app'?app:id==='toast'?toast:null,createElement:()=>({}),
    addEventListener:(name,callback)=>callbacks.set(name,callback)};
  vm.runInNewContext(js,{document,window,navigator:{onLine:false,userAgent:'Test'},
    localStorage:{getItem:k=>stored.get(k)??null,setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)},
    Date,Intl,URL,URLSearchParams,Blob,confirm:()=>true,setTimeout:()=>1,clearTimeout(){}},{filename:'app.js'});
  return {app,stored,record:()=>JSON.parse(stored.get(KEY)),
    click(action,dataset={}){callbacks.get('click')({target:{closest:()=>({dataset:{action,...dataset}})},preventDefault(){}});}};
}
const activeTab=html=>(html.match(/<nav class="bottom-nav"[\s\S]*?<\/nav>/)[0].match(/data-page="(\w+)" class="active/)||[])[1];

test('incident step 1 puts 119, 110 and "No, I’m OK" directly under the question, with a one-line dialer note',()=>{
  const h=harness();h.click('go',{page:'incident'});
  const html=h.app.innerHTML;
  const heading=html.indexOf('Are you hurt?'),call119=html.indexOf('href="tel:119"'),call110=html.indexOf('href="tel:110"'),ok=html.indexOf('No, I’m OK');
  const lead=html.indexOf('During shaking, protect your head');
  assert.ok(heading>0&&heading<call119&&call119<call110&&call110<ok,'call links and OK button follow the heading');
  assert.ok(ok<lead,'explanation comes after the choices');
  assert.match(html,/class="p5-ok-next" data-action="incident-next"/);
  const bar=html.match(/<div class="p1b-emergency-bar"[\s\S]*?<\/div>/)[0];
  assert.match(bar,/open the dialer only; this app never places or confirms a call/);
  assert.doesNotMatch(bar,/dial manually|not monitored/,'long text moved into Help');
  const help=html.match(/<details class="p3a-help"[\s\S]*?<\/details>/)[0];
  assert.match(help,/if it does not open, dial manually/);
  assert.match(help,/Current hazards and routes are not monitored/);
  assert.equal((html.match(/never places or confirms a call/g)||[]).length,1,'dialer-only notice once per screen');
  h.click('incident-next');
  assert.equal(h.record().incident.step,2);
  assert.match(h.app.innerHTML,/<a href="tel:119">119<\/a> · <a href="tel:110">110<\/a> open the dialer only/);
});

test('Watch: feeds line first, then setup card, tool tiles and readiness; feeds line opens Settings › Sources',()=>{
  const h=harness(v1({tourDone:false}));
  const html=h.app.innerHTML;
  const feeds=html.indexOf('Live feeds: not connected'),setup=html.indexOf('Set up your safety companion');
  const tiles=html.indexOf('class="action-grid"'),ready=html.indexOf('p1a-readiness-strip');
  assert.ok(feeds>0&&feeds<setup&&setup<tiles&&tiles<ready);
  assert.doesNotMatch(html,/p1a-radar-art|Unknown · Not connected|Watch display layout/);
  const finished=harness();
  assert.doesNotMatch(finished.app.innerHTML,/Set up your safety companion/,'setup card hidden once finished');
  h.click('open-sources');
  assert.equal(h.record().page,'settings');
  assert.match(h.app.innerHTML,/id="p1c-sources"/);
});

test('developer wording and the storage key are not shown in the UI',()=>{
  const h=harness(v1({incident:{active:true,step:3,done:{},contacted:[],note:''}}));
  const seen=[];
  for(const page of ['watch','readiness','incident','departure','stranded','night','log','settings']){h.click('go',{page});seen.push(h.app.innerHTML);}
  h.click('incident-step',{step:'7'});h.click('go',{page:'incident'});seen.push(h.app.innerHTML);
  const all=seen.join('\n');
  assert.doesNotMatch(all,/PHASE 3B|PHASE 3C|sample three-night|30-day filter|original prototype|original design|future phase|design stage only/);
  assert.doesNotMatch(all,/disaster-management:v1/);
  assert.match(all,/MANUAL COMMUNICATION/);
  assert.match(all,/unencrypted local data/);
  assert.match(js,/const KEY = 'disaster-management:v1';/,'storage key itself is unchanged');
});

test('sub-screens get a header back arrow to the previous tab and keep Watch lit',()=>{
  const h=harness();
  h.click('go',{page:'readiness'});
  h.click('go',{page:'departure'});
  assert.match(h.app.innerHTML,/class="mobile-back" data-action="back" aria-label="Back to Ready"/);
  assert.equal(activeTab(h.app.innerHTML),'watch');
  h.click('departure-missing');
  assert.equal(h.record().page,'stranded');
  assert.match(h.app.innerHTML,/aria-label="Back to Ready"/);
  assert.equal(activeTab(h.app.innerHTML),'watch');
  h.click('back');
  assert.equal(h.record().page,'readiness');
  assert.doesNotMatch(h.app.innerHTML,/class="mobile-back"/);
  assert.equal(activeTab(h.app.innerHTML),'readiness');
  h.click('go',{page:'settings'});h.click('go',{page:'onboard'});
  assert.match(h.app.innerHTML,/aria-label="Back to Settings"/);
  assert.equal(activeTab(h.app.innerHTML),'watch');
  h.click('back');
  assert.equal(h.record().page,'settings');
});

test('Departure: no imitation lock-screen clock; items and the three actions come before the explanations',()=>{
  const h=harness();h.click('go',{page:'departure'});
  const html=h.app.innerHTML;
  assert.doesNotMatch(html,/p1b-lock-time|IN-APP PREVIEW|p1b-lock-screen/);
  const items=html.indexOf('data-action="departure-toggle"'),all=html.indexOf('data-action="departure-all"');
  const missing=html.indexOf('data-action="departure-missing"'),dismiss=html.indexOf('data-action="departure-dismiss"');
  const how=html.indexOf('HOW IT WORKS'),faster=html.indexOf('OPEN IT FASTER');
  assert.ok(items>0&&items<all&&all<missing&&missing<dismiss&&dismiss<how&&how<faster);
  assert.equal((html.match(/No geofence, Bluetooth tag or automatic departure detection/g)||[]).length,1);
  assert.doesNotMatch(html,/No tag, station, or location has been detected/,'no-monitoring notice said once');
});

test('Ready: one status line per row, one-line legend, priority gaps share the same button',()=>{
  const h=harness();h.click('go',{page:'readiness'});
  const html=h.app.innerHTML;
  assert.doesNotMatch(html,/Not yet marked as personally checked/);
  assert.match(html,/<p class="p2b-status-key">✓ Checked by you \(self-attested\) · ! Unknown: details needed · ! Expired or review due: not counted · Nothing is system-verified<\/p>/);
  const gaps=html.match(/<article class="p1a-gap-card">[\s\S]*?<\/article>/g);
  assert.equal(gaps.length,3);
  for(const g of gaps)assert.match(g,/class="p1a-gap-action" type="button" data-action="toggle-check"[^>]*>Mark checked by me/);
  h.click('toggle-check',{id:'water'});
  assert.equal(h.record().checks.water,true);
  // A checked item with a gap must never be un-checked from its gap card.
  const water=h.app.innerHTML.match(/<article class="p1a-gap-card">(?:(?!<\/article>)[\s\S])*Drinking water[\s\S]*?<\/article>/)[0];
  assert.match(water,/data-action="focus-inventory"/);
});

test('Settings: contacts and places, backups, then sources/privacy/limits/offline, matching the chips; chip scrollbar hidden',()=>{
  const h=harness();h.click('go',{page:'settings'});
  const html=h.app.innerHTML;
  const order=['p1c-details','p1c-data','p1c-sources','p1c-privacy','p1c-thresholds','p1c-offline'].map(id=>html.indexOf('id="'+id+'"'));
  assert.ok(order.every((n,k)=>n>0&&(k===0||n>order[k-1])),JSON.stringify(order));
  assert.ok(html.indexOf('id="p1c-contacts"')<html.indexOf('id="p1c-places"'));
  const chips=[...html.match(/<nav class="p1c-setting-jumps"[\s\S]*?<\/nav>/)[0].matchAll(/href="#p1c-(\w+)">([^<]+)</g)].map(m=>m[2]);
  assert.deepEqual(chips,['Contacts','Places','Backups','Sources','Privacy','Limits','Offline']);
  assert.match(css,/\.p1c-setting-jumps \{[\s\S]*?overflow-x: auto;[\s\S]*?scrollbar-width: none;/);
  assert.match(css,/\.p1c-setting-jumps::-webkit-scrollbar \{ display: none; \}/);
  assert.match(html,/without encryption/,'full privacy text stays in Settings');
});

test('stored data is untouched by the UI changes and the offline cache moved to v15',()=>{
  const h=harness(v1());h.click('go',{page:'watch'});
  const baseline=h.record(); // as normalized by the unchanged loader
  for(const page of ['watch','incident','departure','readiness','night','log','settings','stranded','onboard'])h.click('go',{page});
  h.click('back');h.click('open-sources');
  const saved=h.record();
  assert.deepEqual(Object.keys(saved).sort(),Object.keys(baseline).sort(),'no new or renamed fields');
  for(const key of Object.keys(baseline))if(key!=='page')assert.deepEqual(saved[key],baseline[key],key);
  assert.equal(saved.version,1);
  assert.match(sw,/const CACHE = 'disaster-management-app-v15';/);
});
