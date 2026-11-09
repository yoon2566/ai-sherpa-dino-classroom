// Local Wrangler browser checks with synthetic SSE responses; never calls a model.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const fixture = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixture.json'), 'utf8'));
const origin = fixture.origin;
assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const shots = path.join(root, 'screenshots/fix1');
fs.mkdirSync(shots, { recursive: true });
const report = { startedAt: new Date().toISOString(), origin, localOnly: true, mockedAi: true, checks: [], scenarios: [] };
const html = (name, script = '') => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${name}</title><style>body{font:24px sans-serif;margin:24px;background:#f4f7ee;color:#243425}button{font:24px sans-serif;padding:15px;margin:10px}canvas{background:#dfefc9;border:2px solid #597c3a;width:90%;height:200px}</style></head><body><h1 id="game-name">${name}</h1><canvas width="800" height="200"></canvas><button id="start">게임 시작</button><button id="late">늦은 오류 발생</button><p id="score">점수 0</p><script>document.querySelector('canvas').getContext('2d').fillRect(50,125,35,45);document.querySelector('#start').onclick=()=>document.querySelector('#score').textContent='점수 1';${script}</script></body></html>`;
const original = html('수정 직전 게임');
const good = html('수정 성공 게임');
const syntaxError = html('중복 선언 게임', 'let rafId=0;\nlet rafId=1;');
const runtimeError = html('시작할 때 오류 게임', "document.querySelector('#start').onclick=()=>{let player;document.querySelector('#score').textContent=player.x};");
const lateError = html('늦은 오류 게임', "document.querySelector('#late').onclick=()=>{let player;document.querySelector('#score').textContent=player.x};");
function sse(code) {
  return 'data: ' + JSON.stringify({ choices: [{ delta: { content: '```html\n' + code + '\n```' }, finish_reason: null }] }) + '\n\n' +
    'data: ' + JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n';
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
function passed(name, detail = {}) { report.checks.push({ name, status: 'pass', ...detail }); console.log('PASS ' + name); }
async function screenshot(page, name) {
  const file = name + '.png';
  await page.screenshot({ path: path.join(shots, file) });
  return 'screenshots/fix1/' + file;
}
async function state(page) {
  return page.evaluate(() => {
    const quiz = deck.slides.find(s => s.id === 'game-sentences');
    const game = quizState(quiz);
    return { gameHtml: game.gameHtml, gameSession: game.gameSession, saved: JSON.parse(quizStorage().getItem('sherpa-quiz-game-sentences')), generationHtml: generatedGame(quiz, game).html };
  });
}
async function waitHtml(page, value) {
  await page.waitForFunction(value => quizState(deck.slides.find(s => s.id === 'game-sentences')).gameHtml === value, value, { timeout: 12000 });
}
async function verifyOriginal(page) {
  await waitHtml(page, original);
  const saved = await state(page);
  assert.equal(saved.saved.gameHtml, original);
  assert.equal(saved.generationHtml, original);
  assert.equal(saved.gameSession, 'fix1-runtime-original');
  assert.equal(saved.saved.gameSession, 'fix1-runtime-original');
  return { currentAndSavedRestored: true, sessionPreserved: true };
}
async function openCase(browser, name, responses) {
  const result = { name, requests: [], errors: [], externalRequests: [], screenshots: [] };
  report.scenarios.push(result);
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  await context.route('**/*', async route => {
    const request = route.request(), url = request.url();
    if (/^(data:|about:|blob:)/.test(url)) return route.continue();
    if (new URL(url).origin !== origin) { result.externalRequests.push(url); return route.abort('blockedbyclient'); }
    if (new URL(url).pathname === '/api/game') {
      const payload = request.postDataJSON();
      result.requests.push({ method: request.method(), prompt: payload.prompt, baseHtml: payload.baseHtml });
      const response = responses[result.requests.length - 1];
      if (!response) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'TEST: unexpected third AI request' }) });
      if (response.delay) await sleep(response.delay);
      try {
        return await route.fulfill(response.error ? { status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'TEST: synthetic retry failure' }) } : { status: 200, contentType: 'text/event-stream; charset=utf-8', body: sse(response.html) });
      } catch (error) { if (!context.pages().length || /closed|intercepted|canceled/i.test(error.message)) return; throw error; }
    }
    if (new URL(url).pathname === '/api/prompt') return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"Unexpected prompt conversion in preset test"}' });
    return route.continue();
  });
  const page = await context.newPage();
  page.on('pageerror', error => result.errors.push(error.message));
  // Roomless lesson avoids interference from concurrent teacher lock regression checks.
  await page.goto(origin + '/lesson');
  await page.waitForFunction(() => typeof deck !== 'undefined' && (!classroom.room || classroom.loaded));
  await page.evaluate(code => {
    const slide = deck.slides.find(s => s.id === 'game-sentences'), game = quizState(slide);
    Object.assign(game, { answered: slide.questions.length, position: slide.questions.length - 1, mode: 'game', sentences: slide.questions.map(q => q.sentence), gameHtml: code, gameSession: 'fix1-runtime-original' });
    saveQuiz(slide, game);
    const generation = generatedGame(slide, game); generation.html = code; generation.phase = 'ready';
    go(deck.slides.findIndex(s => s.id === 'character-design'));
  }, original);
  await page.getByRole('button', { name: '고양이', exact: true }).click();
  await page.getByRole('button', { name: '프롬프트로 바꾸기', exact: true }).click();
  await page.locator('.prompt-dialog-input').waitFor();
  result.studentPrompt = await page.locator('.prompt-dialog-input').inputValue();
  await page.getByRole('button', { name: '적용하기', exact: true }).click();
  return { context, page, result };
}
async function finishCase(context, result, expectedCount) {
  await sleep(150);
  assert.equal(result.requests.length, expectedCount, result.name + ': AI request count');
  assert.deepEqual(result.externalRequests, []);
  result.aiRequestCount = result.requests.length;
  result.status = 'pass';
  await context.close();
}
function verifyRetry(result, expression, failedHtml = syntaxError) {
  assert.equal(result.requests[0].baseHtml, original);
  assert.ok(result.requests[1].prompt.includes(result.studentPrompt), 'Retry preserves the original student prompt');
  assert.match(result.requests[1].prompt, expression, 'Retry includes browser error');
  assert.match(result.requests[1].prompt, /오류|고쳐|수정/);
  assert.equal(result.requests[1].baseHtml, failedHtml);
}

(async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.QA_CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
    report.browser = browser.version();
    {
      const { context, page, result } = await openCase(browser, 'a-normal', [{ html: good }]);
      await waitHtml(page, good);
      await page.frameLocator('.error-game-frame').locator('#start').click();
      await sleep(3400);
      assert.equal(await page.frameLocator('.error-game-frame').locator('#score').textContent(), '점수 1');
      assert.equal((await state(page)).saved.gameHtml, good);
      result.screenshots.push(await screenshot(page, result.name));
      await finishCase(context, result, 1);
      passed('a: normal game completes with exactly one AI request');
    }
    {
      const { context, page, result } = await openCase(browser, 'b-syntax-repaired', [{ html: syntaxError }, { html: good, delay: 700 }]);
      await page.getByText('오류를 고치는 중…', { exact: true }).first().waitFor();
      result.screenshots.push(await screenshot(page, result.name + '-progress'));
      await waitHtml(page, good);
      await page.frameLocator('.error-game-frame').locator('#start').click();
      await sleep(3400);
      verifyRetry(result, /Identifier 'rafId' has already been declared/);
      assert.equal((await state(page)).saved.gameHtml, good);
      result.screenshots.push(await screenshot(page, result.name));
      await finishCase(context, result, 2);
      passed('b: duplicate let declaration triggers one repair with error and original prompt');
    }
    {
      const { context, page, result } = await openCase(browser, 'c-double-error-restored', [{ html: syntaxError }, { html: syntaxError }]);
      await page.getByText('잘 안 됐어요. 다른 말로 다시 해봐요.', { exact: true }).first().waitFor();
      Object.assign(result, await verifyOriginal(page));
      await sleep(3400);
      verifyRetry(result, /Identifier 'rafId' has already been declared/);
      assert.equal(await page.frameLocator('.error-game-frame').locator('#game-name').textContent(), '수정 직전 게임');
      result.screenshots.push(await screenshot(page, result.name));
      await page.reload();
      await page.waitForFunction(() => typeof deck !== 'undefined' && (!classroom.room || classroom.loaded));
      await verifyOriginal(page);
      await finishCase(context, result, 2);
      passed('c: repeated error restores pre-request game, local save, generation and reload state');
    }
    {
      const { context, page, result } = await openCase(browser, 'd-start-type-error-repaired', [{ html: runtimeError }, { html: good, delay: 500 }]);
      await page.frameLocator('.error-game-frame').locator('#start').click();
      await waitHtml(page, good);
      await sleep(3400);
      verifyRetry(result, /Cannot read properties of undefined.*reading 'x'/, runtimeError);
      result.screenshots.push(await screenshot(page, result.name));
      await finishCase(context, result, 2);
      passed('d: click-to-start TypeError triggers one repair');
    }
    {
      const { context, page, result } = await openCase(browser, 'e-late-error-no-retry', [{ html: lateError }]);
      await waitHtml(page, lateError);
      await sleep(3600);
      await page.frameLocator('.error-game-frame').locator('#late').click();
      await page.getByText(/게임 실행 오류:.*Cannot read properties of undefined/).waitFor();
      assert.equal((await state(page)).saved.gameHtml, lateError);
      result.screenshots.push(await screenshot(page, result.name));
      await page.getByRole('button', { name: '프롬프트 고치기', exact: true }).click();
      await page.getByRole('button', { name: '닫기', exact: true }).click();
      await page.getByRole('button', { name: '내 게임 보기', exact: true }).click();
      await page.frameLocator('.error-game-frame').locator('#late').click();
      await page.getByText(/게임 실행 오류:.*Cannot read properties of undefined/).waitFor();
      await finishCase(context, result, 1);
      passed('e: late errors remain text only; reopening preview does not reset automatic repair');
    }
    {
      const { context, page, result } = await openCase(browser, 'f-retry-network-failure-restored', [{ html: syntaxError }, { error: true }]);
      await page.getByText('잘 안 됐어요. 다른 말로 다시 해봐요.', { exact: true }).first().waitFor();
      Object.assign(result, await verifyOriginal(page));
      result.screenshots.push(await screenshot(page, result.name));
      await finishCase(context, result, 2);
      passed('f: failed automatic request restores the pre-request game');
    }
    {
      const { context, page, result } = await openCase(browser, 'g-stop-retry-restored', [{ html: syntaxError }, { html: good, delay: 5000 }]);
      await page.getByText('오류를 고치는 중…', { exact: true }).first().waitFor();
      await page.getByRole('button', { name: '중지', exact: true }).click();
      Object.assign(result, await verifyOriginal(page));
      result.screenshots.push(await screenshot(page, result.name));
      await sleep(5100);
      await verifyOriginal(page);
      await finishCase(context, result, 2);
      passed('g: stopping automatic repair restores old game and ignores late response');
    }
    {
      const { context, page, result } = await openCase(browser, 'h-reopen-does-not-reset-retry', [{ html: syntaxError }, { html: lateError }]);
      await waitHtml(page, lateError);
      await page.frameLocator('.error-game-frame').locator('#late').waitFor();
      await page.getByRole('button', { name: '프롬프트 고치기', exact: true }).click();
      await page.getByRole('button', { name: '닫기', exact: true }).click();
      await page.getByRole('button', { name: '내 게임 보기', exact: true }).click();
      await page.frameLocator('.error-game-frame').locator('#late').click();
      await page.getByText(/게임 실행 오류:.*Cannot read properties of undefined/).waitFor();
      assert.equal((await state(page)).saved.gameHtml, lateError);
      result.screenshots.push(await screenshot(page, result.name));
      await finishCase(context, result, 2);
      passed('h: reopening repaired preview cannot grant a third AI request');
    }
    report.status = 'pass';
  } catch (error) {
    report.status = 'fail'; report.error = { message: error.message, stack: error.stack };
    const page = browser?.contexts().flatMap(c => c.pages()).at(-1);
    if (page) await screenshot(page, 'runtime-failure').catch(() => {});
    console.error(error); process.exitCode = 1;
  } finally {
    report.completedAt = new Date().toISOString();
    fs.writeFileSync(path.join(root, 'evidence/fix1-runtime.json'), JSON.stringify(report, null, 2) + '\n');
    await browser?.close();
    console.log(JSON.stringify({ status: report.status, checks: report.checks.length, evidence: 'evidence/fix1-runtime.json' }));
  }
})();
