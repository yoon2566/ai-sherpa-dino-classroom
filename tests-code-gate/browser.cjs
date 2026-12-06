const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const origin='http://127.0.0.1:8796',message='선생님이 알려 준 수업 코드로 들어와야 해요.';
const shots=path.resolve(__dirname,'../../screenshots/code-gate');fs.mkdirSync(shots,{recursive:true});
const report={localOnly:true,paidAiCalls:0,api:[],browser:[]};
const game={prompt:'점프 게임'},prompt={mode:'rules',items:[{id:'1',text:'점프',context:''}]};
const api=async(endpoint,room,data)=>fetch(origin+endpoint+(room===null?'':'?room='+room),{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(data)});
const metrics=async()=> (await fetch(origin+'/__test/metrics')).json();
async function prepare(page){await page.waitForFunction(()=>typeof deck!=='undefined'&&typeof quizState==='function');}
async function quizReview(page){await page.evaluate(()=>{const slide=deck.slides.find(s=>s.id==='game-sentences'),state=quizState(slide);Object.assign(state,{mode:'review',answered:slide.questions.length,sentences:slide.questions.map(q=>q.sentence),prompt:'',gameHtml:''});state.sentences[0]='점프';saveQuiz(slide,state);go(deck.slides.indexOf(slide));});}
async function generate(page){await page.evaluate(()=>{const slide=deck.slides.find(s=>s.id==='game-sentences'),state=quizState(slide);state.prompt='점프 게임';state.mode='prompt';const conversion=promptConversions.get(slide.id);conversion.promptSource=JSON.stringify(state.sentences);saveQuiz(slide,state);go(deck.slides.indexOf(slide));});await page.getByRole('button',{name:'프롬프트로 바꾸기',exact:true}).click();await page.locator('.prompt-dialog-input').waitFor();await page.getByRole('button',{name:'게임 만들기',exact:true}).click();}
async function patch(data){const r=await fetch(origin+'/api/classroom/123456',{method:'PATCH',headers:{Origin:origin,'Content-Type':'application/json',Cookie:'lounge_teacher='+'a'.repeat(64)},body:JSON.stringify(data)});assert.equal(r.status,200);}
(async()=>{
 let browser;
 try{
  const before=await metrics();
  for(const room of [null,'','999999','654321','bad'])for(const [endpoint,data] of [['/api/game',game],['/api/prompt',prompt]]){const r=await api(endpoint,room,data);assert.equal(r.status,403);assert.deepEqual(await r.json(),{error:message});report.api.push({room,endpoint,status:r.status});}
  assert.deepEqual(await metrics(),before);
  for(const room of ['123456','ABCDEF'])for(const [endpoint,data] of [['/api/game',game],['/api/prompt',prompt]]){const r=await api(endpoint,room,data);assert.equal(r.status,200);await r.text();report.api.push({room,endpoint,status:r.status});}
  browser=await chromium.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
  for(const role of ['anonymous','student','teacher']){
   const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage(),requests=[];
   page.on('response',r=>{if(/\/api\/(game|prompt)\?/.test(r.url()))requests.push({url:r.url(),status:r.status()});});
   await context.route('**/*',route=>route.request().url().startsWith(origin)||route.request().url().startsWith('data:')?route.continue():route.abort());
   if(role==='teacher')await context.addCookies([{name:'lounge_teacher',value:'a'.repeat(64),domain:'127.0.0.1',path:'/api/classroom',httpOnly:true,sameSite:'Strict'}]);
   const url=origin+'/lesson'+(role==='anonymous'?'':'?room=123456'+(role==='teacher'?'&role=teacher':''));
   assert.equal((await page.goto(url)).status(),200);await prepare(page);
   if(role!=='anonymous')await page.waitForFunction(()=>classroom.loaded&&classroom.connected);
   if(role==='teacher')assert.equal(await page.evaluate(()=>classroom.isTeacher),true);
   await quizReview(page);await page.getByRole('button',{name:'프롬프트로 바꾸기',exact:true}).click();
   if(role==='anonymous'){
    await page.waitForFunction(message=>document.querySelector('.quiz-instruction')?.textContent===message,message);
    await page.screenshot({path:path.join(shots,'anonymous-prompt-403.png')});
    await generate(page);await page.waitForFunction(message=>document.querySelector('.prompt-dialog-status')?.textContent.includes(message),message);
    await page.screenshot({path:path.join(shots,'anonymous-game-403.png')});
    await page.getByRole('button',{name:'닫기',exact:true}).click();
    // The real repair flow must stop at its first 403 and preserve the old game.
    await page.evaluate(()=>{const quiz=deck.slides.find(s=>s.id==='game-sentences'),state=quizState(quiz);state.gameHtml='<!doctype html><html><body>기존 게임</body></html>';state.gameSession='original';saveQuiz(quiz,state);go(deck.slides.findIndex(s=>s.id==='character-design'));});
    await page.getByRole('button',{name:'고양이',exact:true}).click();await page.getByRole('button',{name:'프롬프트로 바꾸기',exact:true}).click();
    await page.locator('.prompt-dialog-input').waitFor();const count=requests.length;
    await page.getByRole('button',{name:'적용하기',exact:true}).click();
    await page.waitForFunction(message=>document.querySelector('.prompt-dialog-status')?.textContent.includes(message),message);
    await page.waitForTimeout(500);assert.equal(requests.length-count,1);
    assert.match(await page.evaluate(()=>quizState(deck.slides.find(s=>s.id==='game-sentences')).gameHtml),/기존 게임/);
    await page.screenshot({path:path.join(shots,'anonymous-repair-403-no-retry.png')});
   }else{
    await page.locator('.prompt-dialog-input').waitFor();await page.getByRole('button',{name:'게임 만들기',exact:true}).click();
    await page.frameLocator('.error-game-frame').getByRole('button',{name:'점프',exact:true}).click();
    await page.frameLocator('.error-game-frame').getByRole('button',{name:'점프 성공',exact:true}).waitFor();
    await page.screenshot({path:path.join(shots,role+'-game-200.png')});
    // Readiness after screen/page locking and reload; same real client request functions.
    await page.getByRole('button',{name:'다음 단계',exact:true}).click();
    await patch({screenLock:true});
    if(role==='student')await page.waitForFunction(()=>classroom.screenLocked&&document.querySelector('#classroom-screen-overlay').open);
    await page.screenshot({path:path.join(shots,role+'-locked.png')});
    await patch({screenLock:false});await patch({page:6,open:false});await patch({page:6,open:true});
    await page.reload();await prepare(page);await page.waitForFunction(()=>classroom.connected&&!classroom.screenLocked);
    const after=await page.evaluate(async()=>({game:(await receiveGameHtml({prompt:'새로고침 테스트'})).html,prompt:await receivePromptRequests([{id:'1',text:'점프',context:''}],'rules')}));assert.match(after.game,/로컬 테스트 게임/);assert.equal(after.prompt.length,1);
    assert.ok(requests.every(r=>new URL(r.url).searchParams.get('room')==='123456'&&r.status===200));
   }
   report.browser.push({role,requests,status:'pass'});await context.close();console.log('PASS browser '+role);
  }
  // Fresh tablet-like browser, QR canonical URL, legacy bookmark, and absent rooms.
  for(const room of ['123456','ABCDEF','999999','654321']){
   const context=await browser.newContext({viewport:{width:1024,height:768},isMobile:true,hasTouch:true}),page=await context.newPage();
   await page.goto(origin+'/lesson?room='+room);await prepare(page);
   if(['123456','ABCDEF'].includes(room)){await page.waitForFunction(()=>classroom.connected);assert.equal(new URL(page.url()).searchParams.get('room'),'123456');assert.match(await page.evaluate(async()=>(await receiveGameHtml({prompt:'태블릿 재입장'})).html),/로컬 테스트 게임/);assert.equal((await page.evaluate(()=>receivePromptRequests([{id:'1',text:'점프',context:''}],'rules'))).length,1);}
   else {await page.waitForFunction(()=>classroom.unavailable);const errors=await page.evaluate(async()=>{const results=[];for(const fn of [()=>receiveGameHtml({prompt:'테스트'}),()=>receivePromptRequests([{id:'1',text:'점프',context:''}],'rules')]){try{await fn()}catch(e){results.push(e.message)}}return results;});assert.deepEqual(errors,[message,message]);}
   await page.screenshot({path:path.join(shots,'tablet-room-'+room+'.png')});report.browser.push({room,tablet:true,status:'pass'});await context.close();
  }
  report.metrics=await metrics();report.status='pass';
 }catch(error){report.status='fail';report.error=error.stack;throw error;}
 finally{await browser?.close();fs.writeFileSync(path.join(shots,'results.json'),JSON.stringify(report,null,2));}
})().catch(error=>{console.error(error);process.exitCode=1;});
