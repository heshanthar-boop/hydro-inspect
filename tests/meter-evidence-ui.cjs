/* Run from repo root with Playwright and EDGE_PATH set. No network or customer data needed. */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EDGE_PATH,headless:true});
 try{for(const width of [320,390,768,1440]){
  const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block',acceptDownloads:true}),errors=[];
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  const dir=width===768?'Hydro Inspect clean-html-only':'.';
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.hostname==='cdn.jsdelivr.net')return route.fulfill({path:'android/vendor/chart.umd.js',contentType:'text/javascript'});
   if(url.hostname!=='localhost')return route.abort();
   const local=path.resolve(dir,url.pathname==='/'?'index.html':url.pathname.slice(1));
   return local.startsWith(path.resolve(dir)+path.sep)&&fs.existsSync(local)?route.fulfill({path:local}):route.abort();
  });
  await page.goto('http://localhost/#daily',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>App._pageReady);
  await page.evaluate(async()=>{
   FirebaseSync.getUser=()=>({uid:'QA-user',isAnonymous:true});
   FirebaseSync.onDailyReadingSaved=()=>{};FirebaseSync.watchDailyReadings=()=>()=>{};
   const plant='Example Plant · DEMO';
   const base={plant,operator:'QA-private',notes:'QA-confidential',draft:false,_shared:true};
   const reading=(gen1,gen2,transformer,cebImport,cebExport,lt)=>({gen1,gen2,transformer,cebImport,cebExport,lt});
   for(const row of [
    {id:'first',date:'2026-12-10',time:'17:38:00',readings:reading(114.21,106.42,214.70,200000,500,100)},
    {id:'draft',date:'2026-12-10',time:'19:00:00',draft:true,readings:reading(117.21,110.42,217.70,204000,501,100)},
    {id:'other',plant:'Second Plant',date:'2026-12-11',time:'09:00:00',readings:reading(999,999,999,999999,999,999)},
    {id:'legacy',date:'2026-12-11',time:'',readings:reading(900,900,900,900000,900,900)},
    {id:'current',date:'2026-12-12',time:'07:14:00',readings:reading(120.21,111.42,225.50,210500,510,125)},
    {id:'missing',date:'2026-12-12',time:'08:00:00',readings:reading(119,112,226,211000,512,126)}
   ])await Store.saveDailyReading({...base,...row},{silent:true});
   await App.navigate('daily',{history:'none',refresh:true});
  });
  await page.fill('#daily-plant','Example Plant · DEMO');
  await page.locator('#daily-plant').dispatchEvent('change');
  await page.click('[data-daily-jump="daily-energy-flow"]');
  await page.click('.meter-evidence > summary');
  assert.equal(await page.locator('#energy-flow-period option').count(),2);
  assert.match(await page.innerText('.meter-proof'),/Counter decreased/);
  await page.selectOption('#energy-flow-period','current');
  await page.click('.meter-evidence > summary');
  const txt=await page.innerText('.meter-proof');
  assert.match(txt,/11,000 kWh/);assert.match(txt,/37.6 hours/);
  assert.doesNotMatch(txt,/QA-private|QA-confidential|Second Plant/);
  assert.equal(await page.locator('.proof-grid article').count(),6);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'No overflow at '+width);
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#energy-evidence-download')]);
  const source=fs.readFileSync(await download.path(),'utf8');
  assert.doesNotMatch(source,/QA-private|QA-confidential|QA-user|Second Plant|<script/i);
  assert.match(source,/11,000 kWh/);
  const report=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});
  await report.context().setOffline(true);await report.setContent(source);
  assert.equal(await report.locator('.proof-grid article').count(),6);
  assert.equal(await report.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(width===390&&process.env.DEMO_DIR){
    fs.mkdirSync(process.env.DEMO_DIR,{recursive:true});
    await download.saveAs(path.join(process.env.DEMO_DIR,'HydroInspect-Meter-Evidence-DEMO.html'));
    await report.pdf({path:path.join(process.env.DEMO_DIR,'HydroInspect-Meter-Evidence-DEMO.pdf'),preferCSSPageSize:true});
    await page.locator('.meter-evidence').screenshot({path:path.join(process.env.DEMO_DIR,'HydroInspect-Meter-Evidence-DEMO.png'),style:'.header,.bottom-nav{visibility:hidden!important}'});
  }
  await report.close();
  const [csv]=await Promise.all([page.waitForEvent('download'),page.click('#daily-csv')]);
  const data=fs.readFileSync(await csv.path(),'utf8');
  assert.doesNotMatch(data,/Second Plant/);const draft=data.split('\r\n').find(line=>line.includes('"Draft"')).split('","');
  assert.equal(draft[5],'');assert.deepEqual(draft.slice(12,20),Array(8).fill(''));
  assert.match(data,/Reading time unavailable/);
  assert.deepEqual(errors,[]);await page.close();
  console.log(width+' px: #daily → selected meter evidence, offline HTML, CSV, plant isolation, malformed dates, drafts and privacy passed.');
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
