import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFileSync,existsSync,mkdirSync} from 'node:fs';
import {join,dirname,extname} from 'node:path';
import {fileURLToPath} from 'node:url';

let chromium;
try {({chromium}=createRequire(import.meta.url)('playwright'));}catch {/* Required by CI. */}
const root=process.env.DMA_TEST_ROOT||join(dirname(fileURLToPath(import.meta.url)),'..');
const prefix='/Disaster_management_app/';
const files=new Set(['index.html','app.js','styles.css','phase1b.css','phase1c.css','phase2a.css','phase2b.css','phase2c.css','phase3a.css','phase3b.css','phase3c.css','mobile-ux.css','phase4a.css',
  'service-worker.js','icon.svg','icon-192.png','icon-512.png','manifest.webmanifest']);
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
const KEY='disaster-management:v1';
const oldV1={version:1,page:'departure',tourStep:0,tourDone:true,
  profile:{home:'Old HOME',office:'Old workplace'},checks:{water:true},contacts:[{name:'Primary',phone:'+819011112222'}],
  incident:{active:false,step:1,done:{},contacted:[],note:'Keep prior incident note'},
  departure:{wallet:true,pass:false,phone:false,keys:false},strandedStep:3,
  night:{phase:'idle',limit:2,budget:3000,leave:'23:30',mode:'train',drinks:0,spent:0,note:'',costHistory:[]},
  logs:[{date:'Old',title:'Historical event',note:'Preserved prior history'}],rules:[]};

test('Phase 4A: personal departure items, history, battery report, shortcut links and offline launch', {timeout:160000},async t=>{
  if(!chromium){if(process.env.REQUIRE_BROWSER==='1')throw new Error('Playwright required in CI.');return t.skip('Playwright unavailable.');}
  const server=createServer((req,res)=>{
    const path=new URL(req.url,'http://localhost').pathname;
    const name=path===prefix?'index.html':path.startsWith(prefix)?path.slice(prefix.length):'';
    if(!files.has(name)){res.writeHead(404);res.end('Not found');return;}
    try {res.writeHead(200,{'Content-Type':types[extname(name)]||'application/octet-stream','Cache-Control':'no-store'});res.end(readFileSync(join(root,name)));}
    catch {res.writeHead(404);res.end('Not found');}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  let browser;
  try{
    const opts={headless:true,args:['--no-sandbox']};
    if(!existsSync(chromium.executablePath())&&existsSync('/usr/bin/chromium'))opts.executablePath='/usr/bin/chromium';
    browser=await chromium.launch(opts);
  }catch(err){
    if(process.env.REQUIRE_BROWSER!=='1'&&/socket\(\) failed: Operation not permitted|process_singleton_posix|Executable doesn't exist/i.test(String(err)))return t.skip('Local Chromium unavailable.');
    throw err;
  }
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:375,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  t.after(()=>context.close());
  await context.grantPermissions(['clipboard-read','clipboard-write']).catch(()=>{});
  const page=await context.newPage(),errors=[],externalRequests=[];
  page.on('pageerror',err=>errors.push(String(err)));
  page.on('request',req=>{if(!req.url().startsWith('http://127.0.0.1:')&&!req.url().startsWith('data:')&&!req.url().startsWith('blob:'))externalRequests.push(req.url());});
  const origin='http://127.0.0.1:'+server.address().port,url=origin+prefix;
  const record=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),KEY);
  const shot=async filename=>{
    if(!process.env.DMA_SCREENSHOT_DIR)return;
    mkdirSync(process.env.DMA_SCREENSHOT_DIR,{recursive:true});
    await page.screenshot({path:join(process.env.DMA_SCREENSHOT_DIR,filename),fullPage:true});
  };
  const noOverflow=async()=>{
    for(const width of [320,375,412,768]){
      await page.setViewportSize({width,height:844});
      const d=await page.evaluate(()=>({visible:document.documentElement.clientWidth,content:document.documentElement.scrollWidth}));
      assert.ok(d.content<=d.visible+1,'Horizontal overflow at '+width+': '+JSON.stringify(d));
    }
    await page.setViewportSize({width:375,height:844});
  };
  await page.addInitScript(({key,entry})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(entry));},{key:KEY,entry:oldV1});
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.getByRole('heading',{name:'A last check before leaving.'}).waitFor();
  assert.equal(await page.locator('[data-action="departure-toggle"][data-id="wallet"]').getAttribute('aria-pressed'),'true');
  // Real Chromium supplies a Battery Status report; whatever it says is shown
  // as a browser report, never as an estimate or as a missing-item claim.
  await page.waitForFunction(()=>!/Checking browser battery/.test(document.querySelector('[data-battery-status]')?.textContent||''));
  assert.match(await page.locator('[data-battery-status]').innerText(),/^(Browser reports \d{1,3}%( · (not )?charging)?|Battery not reported by this browser)$/);
  assert.match(await page.locator('.p4a-history').innerText(),/No departure checks saved yet/);
  await shot('departure-default-375.png');await noOverflow();

  // Personal item editor with real keyboard input.
  await page.getByRole('button',{name:'Edit my items'}).click();
  await page.locator('#departure-new-item').fill('Office ID card');
  await page.locator('[data-action="departure-add"]').click();
  await page.locator('[data-action="departure-hide"][data-id="keys"]').click();
  let saved=await record();
  assert.deepEqual(saved.departureSetup.custom,[{id:'d-1',title:'Office ID card',checked:false}]);
  assert.deepEqual(saved.departureSetup.hidden,['keys']);
  assert.equal(await page.locator('[data-action="departure-toggle"][data-id="keys"]').count(),0);
  await shot('departure-editor-375.png');await noOverflow();
  await page.getByRole('button',{name:'Done editing'}).click();
  await page.locator('[data-action="departure-toggle"][data-id="d-1"]').click();
  assert.equal(await page.locator('[data-action="departure-toggle"][data-id="d-1"]').getAttribute('aria-pressed'),'true');
  await page.reload({waitUntil:'domcontentloaded'});
  assert.equal(await page.locator('[data-action="departure-toggle"][data-id="d-1"]').getAttribute('aria-pressed'),'true');

  // Something's missing records exactly what was not confirmed.
  await page.locator('[data-action="departure-missing"]').click();
  await page.getByRole('heading',{name:'No pass or cash? Take one next step.'}).waitFor();
  saved=await record();
  assert.equal(saved.departureHistory[0].outcome,'missing');
  assert.deepEqual(saved.departureHistory[0].unconfirmed,['Transit pass','Phone']);
  assert.deepEqual(saved.departureHistory[0].confirmed,['Wallet','Office ID card']);
  assert.equal(saved.logs.at(-1).note,'Preserved prior history');

  // Copy link for phone automations.
  await page.locator('.bottom-nav [data-page="departure"], button[data-action="go"][data-page="departure"]').first().evaluate(el=>el.click());
  await page.locator('[data-action="copy-departure-link"]').click();
  const copied=await page.evaluate(()=>navigator.clipboard.readText().catch(()=>''));
  if(copied)assert.equal(copied,url+'?open=departure');

  // Home-screen shortcut launch: labelled, URL cleaned, then confirmed.
  await page.goto(url+'?open=departure',{waitUntil:'domcontentloaded'});
  await page.locator('.p4a-shortcut-band').waitFor();
  assert.equal(new URL(page.url()).search,'');
  await shot('departure-shortcut-375.png');
  await page.locator('[data-action="departure-all"]').click();
  saved=await record();
  assert.equal(saved.page,'watch');
  assert.equal(saved.departureHistory[0].outcome,'confirmed');
  assert.equal(saved.departureHistory[0].source,'shortcut');
  assert.equal(saved.departureHistory.length,2);
  await page.reload({waitUntil:'domcontentloaded'});
  assert.equal((await record()).page,'watch','a reload is not treated as another shortcut launch');
  await page.evaluate(()=>document.querySelector('button[data-action="go"][data-page="departure"]')?.click());
  const history=await page.locator('.p4a-history-list').innerText();
  assert.match(history,/Confirmed by you/);
  assert.match(history,/Opened from shortcut link/);
  assert.match(history,/Not confirmed: Transit pass, Phone/);
  await shot('departure-history-375.png');await noOverflow();

  // Manifest shortcuts are installable-app metadata, served from this scope.
  const manifest=await page.evaluate(async()=>(await fetch('./manifest.webmanifest')).json());
  assert.deepEqual(manifest.shortcuts.map(s=>s.url),['./?open=departure','./?open=incident','./?open=stranded']);

  // Offline: a shortcut link must still open the cached app, including the guide.
  await page.evaluate(async()=>{const other=await caches.open('kg-chart-offline-v1');await other.put(location.origin+'/KG_chart_new/index.html',new Response('other app'));});
  await page.evaluate(async()=>navigator.serviceWorker.ready);
  if(!await page.evaluate(()=>!!navigator.serviceWorker.controller))await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!!navigator.serviceWorker?.controller,null,{timeout:20000});
  await context.setOffline(true);
  await page.goto(url+'?open=incident',{waitUntil:'domcontentloaded',timeout:15000});
  await page.getByText('Are you hurt?').first().waitFor();
  assert.equal(await page.locator('.p1b-call-primary').first().getAttribute('href'),'tel:119');
  const keys=await page.evaluate(()=>caches.keys());
  assert.ok(keys.includes('disaster-management-app-v14'));
  assert.ok(keys.includes('kg-chart-offline-v1'));
  await page.goto(url+'?open=departure',{waitUntil:'domcontentloaded',timeout:15000});
  await page.locator('.p4a-shortcut-band').waitFor();
  assert.equal((await record()).departureSetup.custom[0].title,'Office ID card');
  await shot('departure-offline-375.png');await noOverflow();
  await context.setOffline(false);
  assert.deepEqual(errors,[]);
  assert.deepEqual(externalRequests,[]);
});
