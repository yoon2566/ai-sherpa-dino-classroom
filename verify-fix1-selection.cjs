// Real local Wrangler UI; both AI endpoints are intercepted with deterministic responses.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const origin = 'http://127.0.0.1:8786';
const output = path.join(root, 'evidence/fix1-selection.json');
const screenshots = path.join(root, 'screenshots/fix1');
fs.mkdirSync(screenshots, { recursive: true });
const report = { origin, startedAt: new Date().toISOString(), checks: [], screenshots: [], paidAiCalls: 0, blockedExternalRequests: [], pageErrors: [] };
const goodHtml = '<!doctype html><html lang="ko"><head><meta charset="utf-8"></head><body><h1>선택 검증용 게임</h1><button onclick="this.textContent=\'시작됨\'">시작</button></body></html>';
const pass = (name, detail) => { report.checks.push({ name, status: 'pass', detail }); console.log('PASS ' + name); };
let browser;
async function fixture(slideId = 'character-design') {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const requests = { prompt: [], game: [] };
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (['data:', 'about:', 'blob:'].includes(url.protocol)) return route.continue();
    if (url.origin !== origin) { report.blockedExternalRequests.push(url.href); return route.abort('blockedbyclient'); }
    if (url.pathname === '/api/prompt') {
      const payload = request.postDataJSON(); requests.prompt.push(payload);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: payload.items.map(item => ({ id: item.id, request: item.text })) }) });
    }
    if (url.pathname === '/api/game') {
      requests.game.push(request.postDataJSON());
      const response = { choices: [{ delta: { content: '```html\n' + goodHtml + '\n```' }, finish_reason: 'stop' }] };
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body: 'data: ' + JSON.stringify(response) + '\n\ndata: [DONE]\n\n' });
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.on('pageerror', error => report.pageErrors.push(error.message));
  await page.goto(origin + '/lesson');
  await page.waitForFunction(() => typeof deck !== 'undefined' && typeof quizState === 'function');
  const pageNumber = await page.evaluate(({ html, id }) => {
    const quiz = deck.slides.find(slide => slide.id === 'game-sentences');
    const state = quizState(quiz);
    Object.assign(state, { gameHtml: html, gameSession: 'fix1-selection', answered: quiz.questions.length, position: quiz.questions.length - 1, mode: 'game', sentences: quiz.questions.map(q => q.sentence) });
    saveQuiz(quiz, state);
    return deck.slides.findIndex(slide => slide.id === id) + 1;
  }, { html: goodHtml, id: slideId });
  await page.locator('#page-number').fill(String(pageNumber));
  await page.locator('#page-number').press('Tab');
  await page.locator('.error-custom').first().waitFor();
  return { page, context, requests, input: page.locator('.error-custom').first(), choices: page.locator('.error-choices').first().locator('button'), submit: page.getByRole('button', { name: '프롬프트로 바꾸기', exact: true }) };
}
async function selected(page) {
  return page.evaluate(() => {
    const slide = deck.slides[index], context = feedbackContext(slide);
    return { selections: context.state.selections, customEntries: context.state.customEntries, values: selectedErrors(slide, context.state) };
  });
}
async function shot(page, name) {
  const relative = 'screenshots/fix1/' + name + '.png';
  await page.mouse.move(10, 10);
  await page.screenshot({ path: path.join(root, relative) });
  report.screenshots.push(relative);
}
async function apply(f) {
  await f.submit.click();
  await f.page.locator('.prompt-dialog-input').waitFor();
  await f.page.getByRole('button', { name: '적용하기', exact: true }).click();
  await f.page.locator('.error-game-frame').waitFor();
  await f.page.waitForTimeout(3500);
  assert.equal(f.requests.game.length, 1, 'A valid mock result must use exactly one game request');
}
(async () => {
  try {
    browser = await chromium.launch({ executablePath: process.env.QA_CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
    report.browser = browser.version();
    {
      const f = await fixture();
      await f.choices.nth(0).click();
      assert.equal(await f.choices.nth(0).getAttribute('aria-pressed'), 'true');
      await f.input.evaluate(input => {
        input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        input.value = '우';
        input.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, data: '우' }));
      });
      assert.equal(await f.choices.locator('[aria-pressed="true"]').count(), 0);
      assert.equal(await f.page.locator('.error-choices button[aria-pressed="true"]').count(), 0, 'IME first input clears the preset immediately');
      await f.input.evaluate(input => input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
      const custom = '우주 탐험 강아지';
      await f.input.fill(custom);
      assert.equal(await f.page.locator('.error-choices button[aria-pressed="true"]').count(), 0);
      assert.equal(await f.input.evaluate(input => input.classList.contains('has-text')), true);
      const state = await selected(f.page);
      assert.equal(state.values[0].choice, ''); assert.equal(state.values[0].preset, ''); assert.equal(state.values[0].custom, custom);
      await shot(f.page, 'selection-button-to-input');
      await apply(f);
      assert.equal(f.requests.prompt.length, 1);
      assert.equal(f.requests.prompt[0].items[0].text, custom);
      assert.ok(f.requests.game[0].prompt.includes(custom));
      assert.ok(!f.requests.game[0].prompt.includes('고양이'));
      pass('button to custom input and Korean IME: only custom value is sent', { state, promptRequest: f.requests.prompt[0], gamePrompt: f.requests.game[0].prompt, gameRequestCount: f.requests.game.length });
      await f.context.close();
    }
    {
      const f = await fixture(), custom = '초록색 용';
      await f.input.fill(custom); await f.choices.nth(1).click();
      assert.equal(await f.input.inputValue(), '');
      assert.equal(await f.input.evaluate(input => input.classList.contains('has-text')), false);
      assert.equal(await f.choices.nth(1).getAttribute('aria-pressed'), 'true');
      const state = await selected(f.page);
      assert.equal(state.values[0].choice, '로봇'); assert.equal(state.values[0].custom, '');
      await shot(f.page, 'selection-input-to-button');
      await apply(f);
      assert.equal(f.requests.prompt.length, 0);
      assert.ok(f.requests.game[0].prompt.includes('로봇'));
      assert.ok(!f.requests.game[0].prompt.includes(custom));
      pass('custom input to button: input clears and only preset is sent', { state, gamePrompt: f.requests.game[0].prompt, gameRequestCount: f.requests.game.length });
      await f.context.close();
    }
    {
      const f = await fixture();
      await f.choices.nth(0).click(); await f.input.fill('사슴'); await f.input.fill('');
      assert.equal(await f.page.locator('.error-choices button[aria-pressed="true"]').count(), 0);
      assert.equal(await f.input.evaluate(input => input.classList.contains('has-text')), false);
      assert.equal(await f.submit.isDisabled(), true);
      const state = await selected(f.page); assert.deepEqual(state.values, []);
      await f.page.locator('.error-question').first().click();
      await shot(f.page, 'selection-input-cleared');
      assert.equal(f.requests.prompt.length + f.requests.game.length, 0);
      pass('clearing input leaves no selection and disables submit without sending requests', { state, requestCount: 0 });
      await f.context.close();
    }
    for (const id of ['game-feedback', 'background-design', 'obstacle-design', 'difficulty-tuning', 'lives-setting', 'item-collection', 'player-ability', 'jump-sound']) {
      const f = await fixture(id);
      await f.choices.nth(0).click(); await f.input.fill('직접 입력 검증');
      assert.equal(await f.page.locator('.error-choices button[aria-pressed="true"]').count(), 0);
      assert.equal((await selected(f.page)).values[0].custom, '직접 입력 검증');
      await f.choices.nth(1).click(); assert.equal(await f.input.inputValue(), '');
      assert.equal(await f.input.evaluate(input => input.classList.contains('has-text')), false);
      await f.input.fill('다른 내용'); await f.input.fill('');
      assert.equal(await f.submit.isDisabled(), true); assert.deepEqual((await selected(f.page)).values, []);
      pass(id + ': all three exclusive-selection transitions', { requests: f.requests.prompt.length + f.requests.game.length });
      await f.context.close();
    }
    {
      const f = await fixture();
      await f.page.evaluate(() => {
        const slide = deck.slides[index], context = feedbackContext(slide);
        context.state.selections[0] = 1; context.state.customEntries[0] = '저장된 직접 입력'; saveFeedback(context);
      });
      await f.page.reload();
      await f.page.locator('#page-number').fill('8'); await f.page.locator('#page-number').press('Tab');
      assert.equal(await f.page.locator('.error-custom').first().inputValue(), '저장된 직접 입력');
      assert.equal(await f.page.locator('.error-choices button[aria-pressed="true"]').count(), 0);
      assert.equal((await selected(f.page)).values[0].choice, '');
      pass('legacy saved double selection is normalized on reload', await selected(f.page));
      await f.context.close();
    }
    assert.deepEqual(report.pageErrors, []);
    report.status = 'pass';
  } catch (error) { report.status = 'fail'; report.error = error.stack; process.exitCode = 1; console.error(error); }
  finally { await browser?.close(); fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); }
})();
