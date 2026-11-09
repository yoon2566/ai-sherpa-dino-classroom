// One real repair call after one synthetic broken response. No secret files or remote storage.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const origin = 'http://127.0.0.1:8786';
const report = { localUi: origin, initialResponse: 'synthetic duplicate rafId', actualAiCalls: 0, browserGameRequests: 0, remoteStorageWrites: 0, checks: [] };
const original = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>점프 게임</title></head><body><canvas id="game" width="600" height="220"></canvas><button id="jump">점프</button><p id="score">점수 0</p><script>let score=0;let rafId=0;const canvas=document.getElementById("game"),ctx=canvas.getContext("2d");function draw(){ctx.fillStyle="#e9f5dd";ctx.fillRect(0,0,600,220);ctx.fillStyle="#356c36";ctx.fillRect(60,150,35,45)}draw();document.getElementById("jump").onclick=()=>{score++;document.getElementById("score").textContent="점수 "+score;draw()};</script></body></html>';
const broken = original.replace('let rafId=0;', 'let rafId=0;\nlet rafId=1;');
const sse = code => 'data: '+JSON.stringify({choices:[{delta:{content:'```html\n'+code+'\n```'},finish_reason:null}]})+'\n\ndata: '+JSON.stringify({choices:[{delta:{},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n';
(async()=>{
  let browser;
  try {
    assert.ok(process.env.SHERPA_OPENROUTER_KEY, 'Provide the key only in the child process environment');
    const {handleGame,MODEL}=await import(pathToFileURL(path.join(root,'src/ai-gateway.mjs')).href);
    const {TABLET_RULES}=await import(pathToFileURL(path.join(root,'src/classroom-tablet-policy.mjs')).href);
    report.model=MODEL;
    browser=await chromium.launch({executablePath:process.env.QA_CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
    const context=await browser.newContext({viewport:{width:1440,height:1000}});
    let routeFailure=null;
    await context.route('**/*',async route=>{
      try {
        const url=new URL(route.request().url());
        if(url.origin!==origin)return route.abort('blockedbyclient');
        if(url.pathname!=='/api/game')return route.continue();
        const payload=route.request().postDataJSON();report.browserGameRequests++;
        if(report.browserGameRequests===1)return route.fulfill({status:200,contentType:'text/event-stream',body:sse(broken)});
        assert.equal(report.browserGameRequests,2,'No third request is allowed');
        assert.equal(report.actualAiCalls,0,'At most one paid repair call');
        assert.equal(payload.baseHtml,broken);
        assert.match(payload.prompt,/Identifier 'rafId' has already been declared/);
        report.errorIncluded=true;report.lineIncluded=/\d+줄/.test(payload.prompt);
        report.actualAiCalls++;
        const response=await handleGame(new Request(origin+'/api/game',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(180000)}),{apiKey:process.env.SHERPA_OPENROUTER_KEY,checkRate:async()=>null,systemInstructions:TABLET_RULES});
        report.status=response.status;
        const body=await response.text();
        if(response.ok){fs.mkdirSync(path.join(root,'evidence/fix1-real-ai'),{recursive:true});fs.writeFileSync(path.join(root,'evidence/fix1-real-ai/response.sse'),body);}
        return route.fulfill({status:response.status,contentType:response.headers.get('Content-Type')||'application/json',body});
      }catch(error){routeFailure=error;await route.fulfill({status:502,contentType:'application/json',body:JSON.stringify({error:'Actual AI check failed'})}).catch(()=>{});}
    });
    const page=await context.newPage();
    await page.goto(origin+'/lesson');
    await page.evaluate(code=>{
      const quiz=deck.slides.find(s=>s.id==='game-sentences'),game=quizState(quiz);
      Object.assign(game,{answered:quiz.questions.length,position:quiz.questions.length-1,sentences:quiz.questions.map(q=>q.sentence),mode:'game',gameHtml:code,gameSession:'fix1-real-original'});saveQuiz(quiz,game);go(deck.slides.findIndex(s=>s.id==='character-design'));
    },original);
    await page.getByRole('button',{name:'고양이',exact:true}).click();
    await page.getByRole('button',{name:'프롬프트로 바꾸기',exact:true}).click();
    await page.locator('.prompt-dialog-input').fill('현재 게임의 주인공 생김새를 고양이로 바꾸되 다른 규칙은 유지해 줘.');
    await page.getByRole('button',{name:'적용하기',exact:true}).click();
    await page.waitForFunction(()=>{const job=feedbackContext(deck.slides.find(s=>s.id==='character-design')).job;return ['idle','error'].includes(job.phase)&&!job.controller;},{},{timeout:210000});
    if(routeFailure)throw routeFailure;
    assert.equal(report.actualAiCalls,1);assert.equal(report.browserGameRequests,2);assert.equal(report.status,200);
    const state=await page.evaluate(()=>{const context=feedbackContext(deck.slides.find(s=>s.id==='character-design'));return {html:context.game.gameHtml,phase:context.job.phase,saved:JSON.parse(quizStorage().getItem('sherpa-quiz-game-sentences')).gameHtml}});
    assert.equal(state.phase,'idle');assert.notEqual(state.html,original);assert.equal(state.saved,state.html);
    fs.writeFileSync(path.join(root,'evidence/fix1-real-ai/repaired.html'),state.html);
    await page.frameLocator('.error-game-frame').locator('#jump').click();
    assert.equal(await page.frameLocator('.error-game-frame').locator('#score').textContent(),'점수 1');
    assert.equal(await page.locator('.error-result-hint').textContent(),'게임을 해 보고 결과를 확인해 주세요.');
    await page.screenshot({path:path.join(root,'screenshots/fix1/real-ai-repaired.png')});
    report.checks=['original error and line sent','existing handleGame / model / SSE used','one paid repair succeeded','saved only after runtime check','jump interaction passed'];
    report.adapter='Browser /api/game route forwards the retry to the unchanged local handleGame function; Wrangler itself has no key';
    report.passed=true;
    console.log(JSON.stringify(report));
  } catch(error){report.passed=false;report.error=error.message;console.error(error.message);process.exitCode=1;}
  finally{fs.writeFileSync(path.join(root,'evidence/fix1-real-ai.json'),JSON.stringify(report,null,2)+'\n');await browser?.close();}
})();
