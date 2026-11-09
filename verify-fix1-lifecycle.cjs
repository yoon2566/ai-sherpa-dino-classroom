// Local-only checks for preview cancellation and repeated HTML; no real AI calls.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..'), origin = 'http://127.0.0.1:8786';
const original = '<!doctype html><html><head><meta charset="utf-8"></head><body><h1>직전 정상 게임</h1></body></html>';
const candidate = original.replace('직전 정상 게임', '새 수정 결과');
const report = { origin, checks: [], paidAiCalls: 0, blockedExternalRequests: [], pageErrors: [] };
let browser;
async function fixture(html) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } }), requests = [];
  await context.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (['data:', 'about:', 'blob:'].includes(url.protocol)) return route.continue();
    if (url.origin !== origin) { report.blockedExternalRequests.push(url.href); return route.abort(); }
    if (url.pathname === '/api/game') {
      requests.push(request.postDataJSON());
      return route.fulfill({ contentType: 'text/event-stream', body: 'data: ' + JSON.stringify({ choices: [{ delta: { content: '```html\n' + html + '\n```' }, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n' });
    }
    if (url.pathname === '/api/prompt') return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"unexpected prompt conversion"}' });
    return route.continue();
  });
  const page = await context.newPage(); page.on('pageerror', error => report.pageErrors.push(error.message));
  await page.goto(origin + '/lesson');
  await page.evaluate(html => {
    const quiz = deck.slides.find(s => s.id === 'game-sentences'), state = quizState(quiz);
    Object.assign(state, { gameHtml: html, gameSession: 'fix1-lifecycle', mode: 'game', answered: quiz.questions.length, position: quiz.questions.length - 1, sentences: quiz.questions.map(q => q.sentence) }); saveQuiz(quiz, state);
  }, original);
  await page.locator('#page-number').fill('8'); await page.locator('#page-number').press('Tab');
  await page.getByRole('button', { name: '고양이', exact: true }).click();
  await page.getByRole('button', { name: '프롬프트로 바꾸기', exact: true }).click();
  await page.getByRole('button', { name: '적용하기', exact: true }).click();
  await page.waitForFunction(() => feedbackContext(deck.slides[7]).job.phase === 'checking');
  return { context, page, requests };
}
async function snapshot(page) {
  return page.evaluate(() => {
    const context = feedbackContext(deck.slides[7]);
    return { phase: context.job.phase, html: context.game.gameHtml, savedHtml: JSON.parse(quizStorage().getItem('sherpa-quiz-game-sentences')).gameHtml, revisions: context.state.revisions, previewCheck: !!context.job.previewCheck, controller: !!context.job.controller };
  });
}
function pass(name, detail) { report.checks.push({ name, status: 'pass', detail }); console.log('PASS ' + name); }
(async () => {
  try {
    browser = await chromium.launch({ executablePath: process.env.QA_CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
    {
      const f = await fixture(candidate);
      assert.equal((await snapshot(f.page)).savedHtml, original, 'Candidate is not saved during the check');
      // This is the same central navigation handler used for a teacher-driven page change.
      await f.page.evaluate(() => go(8));
      await f.page.waitForFunction(() => feedbackContext(deck.slides[7]).job.phase === 'error');
      await f.page.waitForTimeout(3300);
      const state = await snapshot(f.page);
      assert.equal(state.html, original); assert.equal(state.savedHtml, original); assert.equal(state.revisions, 0);
      assert.equal(state.previewCheck, false); assert.equal(state.controller, false); assert.equal(f.requests.length, 1);
      assert.equal(await f.page.locator('.prompt-dialog').count(), 0);
      pass('navigation during preview check aborts and preserves previous game and storage', state);
      await f.context.close();
    }
    {
      const f = await fixture(original);
      const frame = await f.page.locator('.error-game-frame').elementHandle();
      await f.page.keyboard.press('Escape');
      assert.equal(await f.page.locator('.prompt-dialog[open]').count(), 1, 'Escape cannot dismiss an in-progress validation');
      assert.equal((await snapshot(f.page)).revisions, 0);
      await f.page.waitForFunction(() => feedbackContext(deck.slides[7]).job.phase === 'idle');
      const state = await snapshot(f.page);
      assert.equal(state.html, original); assert.equal(state.savedHtml, original); assert.equal(state.revisions, 1);
      assert.equal(await frame.evaluate(el => el === document.querySelector('.error-game-frame')), true, 'Finishing checks must not restart the game iframe');
      assert.equal(await f.page.getByRole('button', { name: '다음 단계', exact: true }).isEnabled(), true);
      assert.equal(await f.page.locator('.prompt-dialog').getAttribute('aria-busy'), 'false');
      assert.equal(f.requests.length, 1);
      pass('identical HTML and Escape during check finish once without restarting the iframe', state);
      await f.context.close();
    }
    assert.deepEqual(report.pageErrors, []); report.status = 'pass';
  } catch (error) { report.status = 'fail'; report.error = error.stack; process.exitCode = 1; console.error(error); }
  finally { await browser?.close(); fs.writeFileSync(path.join(root, 'evidence/fix1-lifecycle.json'), JSON.stringify(report, null, 2) + '\n'); }
})();
