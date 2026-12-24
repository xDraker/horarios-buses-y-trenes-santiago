const {chromium}=require('playwright');
const fs=require('node:fs');
const origin=process.argv[2];
(async()=>{
 const b=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{});
 const c=await b.newContext({viewport:{width:390,height:844},timezoneId:'America/Santiago',serviceWorkers:'block'});
 await c.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const p=await c.newPage();
 await p.clock.install({time:new Date('2026-12-24T15:30Z')});
 await p.goto(origin,{waitUntil:'domcontentloaded'});
 await p.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
 const go=m=>p.locator('.mode-button[data-mode="'+m+'"]').click();
 const audit=async name=>{
  const r=await p.evaluate(()=>axe.run({runOnly:{type:'rule',values:['color-contrast']}}));
  console.log(JSON.stringify({name,violations:r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:r.incomplete.map(v=>({id:v.id,count:v.nodes.length}))}));
 };
 await audit('home');
 await go('planner');await p.locator('#originInput').fill('Los Héroes');await p.locator('#destinationInput').fill('Inés de Suárez');await p.locator('#plannerDate').fill('2026-12-24');await p.locator('#plannerTime').fill('12:00');await p.locator('#searchRoute').click();await p.locator('.route-leg').first().waitFor();await audit('planner');
 await go('last');await p.locator('#lastStationInput').fill('Los Héroes');await p.locator('#lastDate').fill('2026-12-24');await p.locator('#showLastTrains').click();await p.waitForFunction(()=>document.querySelector('#lastStatus').textContent.includes('Consulta completada'));await audit('last');
 await go('sheets');await p.locator('#tableWrap table').waitFor();await p.locator('#searchInput').fill('Héroes');await audit('metro excel');
 await go('redts');await p.locator('#redtsTableWrap table').waitFor();await p.locator('#redtsSearchInput').fill('211');await audit('red excel');
 await b.close();
})().catch(e=>{console.error(e);process.exitCode=1;})
