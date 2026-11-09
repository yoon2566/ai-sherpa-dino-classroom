// Local-only regression: real Worker/D1/WebSocket, mocked AI response only.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { PNG } = require('pngjs');
const jsQR = require('jsqr');
const root = path.resolve(__dirname, '..');
const fixture = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixture.json'), 'utf8'));
const origin = fixture.origin;
assert.match(origin, /^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/);
const report = { startedAt: new Date().toISOString(), origin, checks: [], screenshots: [], errors: [], external: [], aiRequests: 0 };
const output = path.join(root, 'evidence/fix1-regression.json');
const shots = path.join(root, 'screenshots/fix1');
fs.mkdirSync(shots, { recursive: true });
const gameHtml = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>로컬 회귀 확인 게임</title></head><body style="font-family:sans-serif;text-align:center;background:#f5f7ed"><h1>로컬 회귀 확인 게임</h1><canvas id="game" width="600" height="220"></canvas><p id="score">점수 0</p><button id="jump">점프</button><script>let score=0;const ctx=document.getElementById("game").getContext("2d");ctx.fillStyle="#fafafa";ctx.fillRect(0,0,600,220);ctx.fillStyle="#4c7031";ctx.fillRect(60,150,50,50);document.getElementById("jump").onclick=()=>document.getElementById("score").textContent="점수 "+(++score);<\/script></body></html>';
function pass(name, detail) { report.checks.push({ name, status: 'pass', detail }); console.log('PASS ' + name); }
async function screenshot(page, name) { const file = 'regression-' + name + '.png'; await page.screenshot({ path: path.join(shots, file) }); report.screenshots.push('screenshots/fix1/' + file); }
async function contextFor(browser, teacher = false) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  await context.route('**/*', route => {
    const url = route.request().url();
    if (/^(?:about:|data:|blob:)/.test(url)) return route.continue();
    if (new URL(url).origin !== origin) { report.external.push(url); return route.abort(); }
    if (new URL(url).pathname === '/api/game') {
      report.aiRequests++;
      return route.fulfill({ contentType: 'text/event-stream', body: 'data: ' + JSON.stringify({ choices: [{ delta: { content: '```html\n' + gameHtml + '\n```' }, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n' });
    }
    if (new URL(url).pathname.startsWith('/api/prompt')) throw Error('Unexpected real prompt API request');
    return route.continue();
  });
  if (teacher) await context.addCookies([{ name: 'lounge_teacher', value: fixture.teacherToken, domain: new URL(origin).hostname, path: '/api/classroom', httpOnly: true, sameSite: 'Strict' }]);
  context.on('page', page => page.on('pageerror', error => report.errors.push(error.message)));
  return context;
}
async function pageTo(page, number) {
  await page.bringToFront();
  await page.waitForFunction(() => !document.getElementById('classroom-screen-overlay').open);
  await page.locator('#page-number').fill(String(number));
  await page.locator('#page-number').press('Tab');
  await page.waitForFunction(n => document.getElementById('page-number').value === String(n) && index === n - 1, number);
}
async function patchButton(page, selector, verify) {
  const pending = page.waitForResponse(response => response.url() === origin + '/api/classroom/' + fixture.room && response.request().method() === 'PATCH');
  await page.locator(selector).click();
  const response = await pending;
  assert.equal(response.status(), 200);
  verify(await response.json());
  await page.waitForFunction(() => !classroom.busy);
}
async function downloaded(page, button, name) {
  const pending = page.waitForEvent('download');
  await button.click();
  const file = await pending;
  const filename = path.join(root, 'evidence', name);
  await file.saveAs(filename);
  assert.equal(fs.readFileSync(filename, 'utf8').replace(/^\uFEFF/, ''), gameHtml);
  return { suggestedName: file.suggestedFilename(), bytes: fs.statSync(filename).size };
}

(async () => {
  let browser, teacherContext, initial;
  try {
    browser = await chromium.launch({ executablePath: process.env.QA_CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
    report.browser = browser.version();
    teacherContext = await contextFor(browser, true);
    initial = await teacherContext.request.get(origin + '/api/classroom/' + fixture.room).then(r => r.json());
    assert.equal(initial.canManage, true);
    assert.equal(initial.totalPages, 16);
    for (const data of [{ maxPage: 16 }, { screenLock: false }]) assert.equal((await teacherContext.request.patch(origin + '/api/classroom/' + fixture.room, { headers: { Origin: origin }, data })).status(), 200);
    const teacher = await teacherContext.newPage();
    await teacher.goto(origin + '/lesson?room=' + fixture.room + '&role=teacher');
    await teacher.waitForFunction(() => classroom.loaded && classroom.isTeacher && !classroom.busy);
    const studentContext = await contextFor(browser);
    const student = await studentContext.newPage();
    await student.goto(origin + '/lesson?room=' + fixture.room);
    await student.waitForFunction(() => classroom.loaded && classroom.connected && !classroom.isTeacher && !document.getElementById('classroom-screen-overlay').open);
    await screenshot(student, 'student-first-page');
    for (let page = 1; page <= 16; page++) {
      await pageTo(student, page);
      assert.equal(await student.locator('.slide-wrap').isVisible(), true);
    }
    pass('학생 1~16쪽 실제 이동', { pages: 16 });
    for (let page = 16; page >= 1; page--) await pageTo(teacher, page);
    pass('선생님 1~16쪽 실제 이동', { pages: 16 });
    await pageTo(student, 1);
    await patchButton(teacher, '#classroom-page-lock', s => assert.equal(s.openPages.includes(1), false));
    await student.waitForFunction(() => !classroom.openPages.includes(1));
    await patchButton(teacher, '#classroom-page-lock', s => assert.equal(s.openPages.includes(1), true));
    await student.waitForFunction(() => classroom.openPages.includes(1));
    pass('이 페이지 숨기기/보이기', { studentWebSocket: true });
    await patchButton(teacher, '#classroom-lock-all', s => assert.equal(s.openPages.length, 0));
    await student.waitForFunction(() => classroom.waiting && !document.getElementById('classroom-waiting').hidden);
    await screenshot(student, 'all-hidden');
    await patchButton(teacher, '#classroom-open-all', s => assert.equal(s.openPages.length, 16));
    await student.waitForFunction(() => !classroom.waiting && classroom.openPages.length === 16);
    pass('전체 페이지 숨기기/보이기', { studentWaitingScreen: true });
    await patchButton(teacher, '#classroom-screen-lock', s => assert.equal(s.screenLocked, true));
    await student.waitForFunction(() => classroom.screenLocked && document.getElementById('classroom-screen-overlay').open);
    await student.keyboard.press('Escape');
    assert.equal(await student.locator('#classroom-screen-overlay').evaluate(el => el.open), true);
    await screenshot(student, 'screen-locked');
    await patchButton(teacher, '#classroom-screen-lock', s => assert.equal(s.screenLocked, false));
    await student.waitForFunction(() => !classroom.screenLocked && !document.getElementById('classroom-screen-overlay').open);
    pass('전체 화면 잠금/해제 및 학생 Escape 방지');
    await teacher.locator('#classroom-qr-open').click();
    await teacher.locator('#classroom-qr-image svg').waitFor();
    const qrBytes = await teacher.locator('#classroom-qr-image svg').screenshot();
    const png = PNG.sync.read(qrBytes), qr = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
    assert.equal(qr?.data, origin + '/lesson?room=' + fixture.room);
    await screenshot(teacher, 'qr-large');
    await teacher.keyboard.press('Escape');
    assert.equal(await teacher.locator('#classroom-qr-dialog').evaluate(el => el.open), false);
    pass('QR 크게 보기와 실제 QR 해독', { url: qr.data });

    await pageTo(student, 5);
    const builtIn = student.frameLocator('.game-frame');
    await builtIn.locator('canvas').waitFor();
    const canvasBefore = await builtIn.locator('canvas').evaluate(el => el.toDataURL());
    await student.getByRole('button', { name: '시작 / 점프', exact: true }).click();
    await student.waitForFunction(before => document.querySelector('.game-frame').contentDocument.querySelector('canvas').toDataURL() !== before, canvasBefore);
    await screenshot(student, 'default-game-running');
    await student.getByRole('button', { name: '다시 시작', exact: true }).click();
    await student.getByRole('button', { name: '크게 보기', exact: true }).click();
    assert.equal(await student.locator('.classroom-expanded .game-frame').count(), 1);
    await screenshot(student, 'default-game-expanded');
    await student.getByRole('button', { name: '작게 보기', exact: true }).click();
    assert.equal(await student.locator('.classroom-expanded').count(), 0);
    pass('학생 기본 게임 시작/재시작 및 크게 보기/작게 보기');

    await pageTo(student, 6);
    const answers = await student.evaluate(() => deck.slides.find(s => s.id === 'game-sentences').questions.map(q => q.answer));
    for (let i = 0; i < answers.length; i++) {
      await student.locator('.quiz-option').nth(answers[i]).click();
      await student.locator('.quiz-footer .quiz-primary').click();
    }
    await student.getByRole('button', { name: '프롬프트로 바꾸기', exact: true }).click();
    await student.locator('.prompt-dialog').getByRole('button', { name: '게임 만들기', exact: true }).click();
    await student.locator('.prompt-game-result').waitFor();
    await student.frameLocator('.error-game-frame').getByRole('button', { name: '점프', exact: true }).click();
    assert.equal(await student.frameLocator('.error-game-frame').locator('#score').textContent(), '점수 1');
    await student.getByRole('button', { name: '크게 보기', exact: true }).click();
    assert.equal(await student.locator('.prompt-dialog.classroom-expanded').count(), 1);
    await screenshot(student, 'generated-game-expanded');
    await student.getByRole('button', { name: '작게 보기', exact: true }).click();
    const resultDownload = await downloaded(student, student.getByRole('button', { name: 'HTML 다운로드', exact: true }), 'fix1-result-download.html');
    pass('문장 수집부터 목 AI 생성, 미리보기 조작, 크게 보기, HTML 다운로드', { questions: answers.length, aiRequests: report.aiRequests, download: resultDownload });
    await student.getByRole('button', { name: '다음 단계', exact: true }).click();
    await pageTo(student, 16);
    const shareDownload = await downloaded(student, student.getByRole('button', { name: '완성한 게임 다운로드', exact: true }), 'fix1-sharing-download.html');
    pass('공유 화면 HTML 다운로드', shareDownload);
    await student.getByRole('button', { name: '게시판에 저장하기', exact: true }).click();
    const title = '로컬 회귀 확인 ' + Date.now();
    await student.locator('.sharing-dialog input[name=title]').fill(title);
    const posted = student.waitForResponse(r => new URL(r.url()).pathname === '/api/board' && r.request().method() === 'POST');
    await student.locator('.sharing-dialog').getByRole('button', { name: '게시판에 저장하기', exact: true }).click();
    const post = await posted, postData = await post.json();
    assert.equal(post.status(), 201, JSON.stringify(postData));
    await student.locator('.sharing-dialog').waitFor({ state: 'detached' });
    await screenshot(student, 'local-post-complete');
    const htmlResponse = await studentContext.request.get(origin + '/api/board/' + postData.item.id + '/download?room=' + fixture.room);
    assert.equal(htmlResponse.status(), 200);
    assert.equal((await htmlResponse.text()).replace(/^\uFEFF/, ''), gameHtml);
    pass('실제 로컬 D1 게시 및 저장 HTML 확인', { status: post.status(), id: postData.item.id, title });
    const boardPage = await studentContext.newPage();
    await boardPage.goto(origin + '/board?room=' + fixture.room);
    await boardPage.getByRole('heading', { name: title, exact: true }).waitFor();
    await boardPage.locator('.card').filter({ hasText: title }).click();
    await boardPage.frameLocator('#play iframe').getByRole('button', { name: '점프', exact: true }).click();
    assert.equal(await boardPage.frameLocator('#play iframe').locator('#score').textContent(), '점수 1');
    await screenshot(boardPage, 'board-post-play');
    pass('게시판 화면 목록과 게시 게임 실행');
    await boardPage.close();
    await student.reload();
    await student.waitForFunction(() => classroom.loaded && classroom.connected && !document.getElementById('classroom-screen-overlay').open);
    await pageTo(student, 16);
    assert.equal(await student.getByRole('button', { name: '수정 내용 업데이트', exact: true }).isEnabled(), true);
    assert.equal(await student.evaluate(() => quizState(deck.slides.find(s => s.id === 'game-sentences')).gameHtml), gameHtml);
    pass('새로고침 이어하기와 게시 소유 정보 유지');
    assert.deepEqual(report.external, []);
    assert.deepEqual(report.errors, []);
    assert.equal(report.aiRequests, 1);
    pass('외부 요청 및 브라우저 오류 없음');
    report.status = 'pass';
  } catch (error) {
    report.status = 'fail'; report.error = { message: error.message, stack: error.stack };
    const last = browser?.contexts().flatMap(c => c.pages()).at(-1);
    if (last) await screenshot(last, 'failure').catch(() => {});
    console.error(error); process.exitCode = 1;
  } finally {
    if (teacherContext && initial?.canManage) {
      try {
        const current = await teacherContext.request.get(origin + '/api/classroom/' + fixture.room).then(r => r.json());
        for (const n of Array.from({ length: 16 }, (_, i) => i + 1)) if (initial.openPages.includes(n) !== current.openPages.includes(n)) {
          const restored = await teacherContext.request.patch(origin + '/api/classroom/' + fixture.room, { headers: { Origin: origin }, data: { page: n, open: initial.openPages.includes(n) } });
          assert.equal(restored.status(), 200);
        }
        const restored = await teacherContext.request.patch(origin + '/api/classroom/' + fixture.room, { headers: { Origin: origin }, data: { screenLock: initial.screenLocked } });
        assert.equal(restored.status(), 200);
        report.teacherControlsRestored = true;
      } catch (error) { report.restoreError = error.message; report.status = 'fail'; process.exitCode = 1; }
    }
    report.completedAt = new Date().toISOString();
    fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
    await browser?.close();
    console.log(JSON.stringify({ status: report.status, checks: report.checks.length, report: output }));
  }
})();
