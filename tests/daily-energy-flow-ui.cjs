/* Optional phone/browser verification, using isolated local IndexedDB only. */
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EDGE_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 try{for(const width of [320,390,768,1440]){
  const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>new URL(r.request().url()).hostname==='localhost'?r.continue():r.abort());
  await page.goto((process.env.HYDRO_QA_URL||'http://localhost:8765/')+'#daily',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>App._pageReady);
  await page.addScriptTag({path:path.resolve('output/qa/chart-library.js')});
  await page.evaluate(async()=>{
   FirebaseSync.getUser=()=>({uid:'qa',isAnonymous:true});FirebaseSync.onDailyReadingSaved=()=>{};
   FirebaseSync.watchDailyReadings=fn=>{window.qaReload=fn;return ()=>{};};
   const plant=Store.defaultSettings.plantName;
   const rows=[
    {id:'baseline',date:'2026-11-21',time:'13:41:01',readings:{cebImport:'0',cebExport:'0',gen1:'0',gen2:'0',transformer:'0',lt:'0'}},
    {id:'review-period',date:'2026-11-24',time:'14:14:22',readings:{cebImport:'116370',cebExport:'12',gen1:'56.01',gen2:'38.79',transformer:'116.6',lt:'270'}},
    {id:'latest',date:'2026-12-02',time:'09:10:02',readings:{cebImport:'455946',cebExport:'48',gen1:'220.08',gen2:'221.90',transformer:'460.4',lt:'937'}}
   ];
   for(const row of rows)await Store.saveDailyReading({...row,plant,operator:'Athula',draft:false,_shared:true},{silent:true});
   await App.navigate('daily',{history:'none',refresh:true});
  });
  assert.equal(await page.locator('[data-table="Record-to-record energy"]').getAttribute('open'),null);
  await page.click('[data-daily-jump="daily-energy-flow"]');
  await page.waitForFunction(()=>DailyEnergyFlow.chart?.width>0);
  assert.match(await page.textContent('.energy-total-gap'),/7,604/);assert.match(await page.textContent('.energy-total-gap'),/40.68/);
  assert.equal(await page.locator('.energy-flow-node').count(),3);assert.equal(await page.locator('.energy-gap-card').count(),2);
  assert.equal(await page.locator('.energy-balance-warning').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'No page overflow at '+width);
  if(width===390||width===1440)await page.locator('#daily-energy-flow').screenshot({path:`output/qa/energy-flow-${width}.png`,style:'.header,.bottom-nav{visibility:hidden!important}'});
  await page.selectOption('#energy-flow-period','review-period');assert.match(await page.textContent('.energy-gap-card.needs-review'),/-21,800/);
  assert.match(await page.textContent('.energy-balance-warning'),/downstream meter/);
  assert.equal(await page.locator('.energy-gap-share').count(),0,'Do not render a positive-only loss allocation for an abnormal interval');
  const chart=await page.evaluate(()=>({rates:DailyEnergyFlow.chart.data.datasets[0].data,labels:DailyEnergyFlow.chart.data.labels}));
  assert.ok(chart.rates[0]<0);assert.match(chart.labels[0].join(' '),/From.*To/);
  await page.fill('[data-daily="cebImport"]','999');
  await page.evaluate(()=>window.qaReload());
  assert.equal(await page.inputValue('[data-daily="cebImport"]'),'999');
  assert.equal(await page.inputValue('#energy-flow-period'),'review-period','Live refresh preserves selected period');
  assert.ok(await page.locator('[data-table="Record-to-record energy"]').getAttribute('open')!==null);
  await page.locator('[data-table="Period energy source table"]>summary').click();
  assert.match(await page.textContent('[data-table="Period energy source table"]'),/Generator total kWh/);
  await page.click('[data-flow-step="-1"]');assert.equal(await page.inputValue('#energy-flow-period'),'latest');
  await page.evaluate(()=>App.navigate('records'));assert.equal(await page.evaluate(()=>DailyEnergyFlow.chart),null);
  assert.deepEqual(errors,[]);await page.close();console.log(`Energy flow ${width}px: chart, signed review, native units, source table, live refresh and disposal pass.`);
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
