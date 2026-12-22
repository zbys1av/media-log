const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const context=await browser.newContext();let writes=0,allow=true,putStatus=200,expectedSha=null;
  await context.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url());
   if(!['GET','HEAD'].includes(req.method()))writes++;
   if(url.origin==='http://auth.test'){
    const file=path.join(root,url.pathname==='/'?'index.html':url.pathname.slice(1));
    if(!fs.existsSync(file))return route.abort();
    return route.fulfill({body:fs.readFileSync(file),contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.json')?'application/json':'text/html'});
   }
   if(url.pathname==='/me')return route.fulfill({status:allow?200:403,json:{authorized:allow,email:'private@example.test'}});
   if(url.pathname==='/data'&&req.method()==='GET')return route.fulfill({json:{data:JSON.parse(fs.readFileSync(path.join(root,'data.json'))),sha:'fixture-sha'}});
   if(url.pathname==='/data'&&req.method()==='PUT'){expectedSha=req.postDataJSON().expectedSha;return route.fulfill({status:putStatus,json:putStatus===200?{sha:'new-sha'}:{error:'Failed'}})}
   return route.abort();
  });
  const page=await context.newPage();let confirmations=0;page.on('dialog',d=>{confirmations++;d.accept();});
  await page.addInitScript(()=>{
   localStorage.setItem('media-log-github-config-v1',JSON.stringify({apiUrl:'https://cloud.test',googleClientId:'test'}));
   window.google={accounts:{id:{initialize:o=>window.testGoogleInit=o,renderButton:(root,o)=>{window.testGoogleOptions=o;root.textContent='G';},disableAutoSelect:()=>{}}}};
  });
  await page.goto('http://auth.test');
  await page.locator('[data-go="settings"]').first().click();
  await page.locator('[data-action="settingstab"][data-tab="data"]').click();
  await page.waitForFunction(()=>window.testGoogleOptions);
  assert.equal(await page.evaluate(()=>testGoogleOptions.type),'icon');
  assert.equal(await page.evaluate(()=>testGoogleInit.auto_select),false);
  assert.equal(await page.evaluate(()=>testGoogleInit.button_auto_select),false);
  await page.evaluate(()=>testGoogleInit.callback({credential:'fake'}));
  await page.getByText('Вхід виконано',{exact:false}).first().waitFor();
  assert.equal((await page.locator('#workspace').innerText()).includes('private@example.test'),false);
  await page.locator('[data-action="cloudlogout"]').click();
  allow=false;
  await page.evaluate(()=>testGoogleInit.callback({credential:'fake'}));
  await page.waitForTimeout(100);
  assert.equal((await page.locator('body').innerText()).includes('private@example.test'),false);
  assert.equal(writes,0);
  await page.locator('#sidebarCloudSave').click();
  assert.equal(await page.locator('#googleCloudModalSignIn').count(),1);
  await page.evaluate(()=>{window.staleCallback=testGoogleInit.callback});
  await page.locator('#modalRoot [data-action="close"]').first().click();
  allow=true;await page.evaluate(()=>staleCallback({credential:'fake'}));assert.equal(writes,0);
  await page.locator('#sidebarCloudSave').click();allow=false;
  await page.evaluate(()=>testGoogleInit.callback({credential:'fake'}));assert.equal(writes,0);
  allow=true;await page.evaluate(()=>testGoogleInit.callback({credential:'fake'}));
  await page.locator('.toast-success').waitFor();assert.equal(writes,1);assert.equal(expectedSha,'fixture-sha');assert.equal(confirmations,0);
  putStatus=500;await page.locator('#sidebarCloudSave').click();await page.locator('.toast-error').last().waitFor();assert.equal(writes,2);assert.equal(confirmations,0);
  putStatus=409;await page.locator('#sidebarCloudSave').click();await page.waitForFunction(()=>document.querySelector('#toastRoot')?.textContent.includes('новіша версія'));assert.equal(writes,3);
  await page.locator('#sidebarCloudSave').click();assert.equal(confirmations,1);assert.equal(writes,4);
  console.log('PASS: neutral login, cancel/stale/denied/retry, one resumed save, SHA, direct save and success/failure toasts; mocked writes only');
  await context.close();
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
