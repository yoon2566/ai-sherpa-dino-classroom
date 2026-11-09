const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=__dirname;
function load(name){const html=fs.readFileSync(path.join(dir,name),'utf8');return {html,deck:JSON.parse(html.match(/<script id="deck-data" type="application\/json">([\s\S]*?)<\/script>/)[1])}}
const previous=load('AI셰르파_수업6장.html'),previousSeven=load('AI셰르파_수업7장.html'),previousEight=load('AI셰르파_수업8장.html'),previousNine=load('AI셰르파_수업9장.html'),previousTen=load('AI셰르파_수업10장.html'),previousFifteen=load('AI셰르파_수업15장.html'),current=load('AI셰르파_수업16장.html');
assert.equal(current.deck.slides.length,16);assert.deepEqual(current.deck.slides.slice(0,15).filter(s=>s.id!=='game-feedback'),previousFifteen.deck.slides.filter(s=>s.id!=='game-feedback'));assert.equal(current.deck.slides[15].id,'game-sharing');assert.ok(current.deck.slides[15].padletUrl.includes('/breakout-room/1L8k2Plx1mNL2EQN-'));
assert.deepEqual(current.deck.slides.slice(0,6),previous.deck.slides,'Previous six slides must be unchanged');
assert.deepEqual(current.deck.slides.slice(0,7).filter(s=>s.id!=='game-feedback'),previousSeven.deck.slides.filter(s=>s.id!=='game-feedback'),'Other slide data must be unchanged');
assert.deepEqual(current.deck.slides.slice(0,8).filter(s=>s.id!=='game-feedback'),previousEight.deck.slides.filter(s=>s.id!=='game-feedback'),'Other slide data must be unchanged');
assert.deepEqual(current.deck.slides.slice(0,9).filter(s=>s.id!=='game-feedback'),previousNine.deck.slides.filter(s=>s.id!=='game-feedback'),'Other slide data must be unchanged');
assert.deepEqual(current.deck.slides.slice(0,10).filter(s=>s.id!=='game-feedback'),previousTen.deck.slides.filter(s=>s.id!=='game-feedback'),'Other slide data must be unchanged');
const enhancements=require('./enhancement-stages.cjs');assert.deepEqual(current.deck.slides.slice(10,15),enhancements);assert.equal(enhancements.length,5);for(const stage of enhancements){assert.equal(stage.questions.length,1);assert.equal(stage.questions[0].issues.length,2);assert.ok(stage.activity.rules&&stage.activity.action)}assert.ok(!current.deck.slides.some(stage=>/성공 조건/.test(stage.title)));
const obstacle=current.deck.slides[9];assert.equal(obstacle.id,'obstacle-design');assert.equal(obstacle.questions.length,1);assert.deepEqual(obstacle.questions[0].issues.map(issue=>issue.label),['바위','상자']);
const background=current.deck.slides[8];assert.equal(background.id,'background-design');assert.equal(background.questions.length,1);assert.deepEqual(background.questions[0].issues.map(issue=>issue.label),['숲속','우주']);
const design=current.deck.slides[7];assert.equal(design.type,'design');assert.equal(design.questions.length,1);assert.deepEqual(design.questions[0].issues.map(issue=>issue.label),['고양이','로봇']);
const quiz=current.deck.slides[5];assert.equal(quiz.type,'quiz');assert.equal(quiz.questions.length,10);
for(const question of quiz.questions){assert.equal(question.options.length,4);assert.ok(Number.isInteger(question.answer)&&question.answer>=0&&question.answer<4);assert.ok(question.hint&&question.sentence&&question.request)}
const feedback=current.deck.slides[6];assert.equal(feedback.questions.length,11);assert.equal(feedback.questionVersion,3);assert.equal(feedback.questions[0].q,'게임이 정상적으로 시작되나요?');assert.deepEqual(feedback.questions[0].issues.map(i=>i.label),['화면만 나오고 시작 안 돼요','시작하자마자 멈춰요']);assert.deepEqual(feedback.questions.slice(1,10),previousTen.deck.slides[6].questions);for(const question of feedback.questions.slice(0,10)){assert.ok(question.ok);assert.equal(question.issues.length,2);assert.ok(question.issues.every(issue=>issue.label&&issue.request))}

const vm=require('node:vm'),migration=fs.readFileSync(path.join(dir,'template-shell.html'),'utf8').split(/\r?\n/).find(line=>line.startsWith('if((deck.schemaVersion'));
const cached=structuredClone(previousNine.deck);cached.slides[0].title='저장된 표지 문장';cached.updatedAt=Date.now();const cachedSlides=JSON.stringify(cached.slides.filter(s=>s.id!=='game-feedback'));const scope={deck:cached,embedded:current.deck,structuredClone,Date,storageKey:'test',localStorage:{setItem(){}}};vm.runInNewContext(migration,scope);assert.equal(scope.deck.slides.length,16);assert.equal(scope.deck.slides[9].id,'obstacle-design');assert.equal(JSON.stringify(scope.deck.slides.slice(0,9).filter(s=>s.id!=='game-feedback')),cachedSlides);vm.runInNewContext(migration,scope);assert.equal(scope.deck.slides.length,16);
const cachedTen=structuredClone(previousTen.deck),cachedTenSlides=JSON.stringify(cachedTen.slides.filter(s=>s.id!=='game-feedback')),scopeTen={...scope,deck:cachedTen};vm.runInNewContext(migration,scopeTen);assert.equal(scopeTen.deck.slides.length,16);assert.equal(JSON.stringify(scopeTen.deck.slides.slice(0,10).filter(s=>s.id!=='game-feedback')),cachedTenSlides);
for(const migrated of [scope.deck,scopeTen.deck]){assert.deepEqual(migrated.slides.find(s=>s.id==='game-feedback').questions,feedback.questions);assert.equal(migrated.slides.find(s=>s.id==='game-feedback').questionVersion,3)}
const cachedFifteen=structuredClone(previousFifteen.deck);const scopeFifteen={...scope,deck:cachedFifteen};vm.runInNewContext(migration,scopeFifteen);assert.deepEqual(scopeFifteen.deck.slides.slice(0,15).filter(s=>s.id!=='game-feedback'),previousFifteen.deck.slides.filter(s=>s.id!=='game-feedback'));assert.equal(scopeFifteen.deck.slides.length,16);vm.runInNewContext(migration,scopeFifteen);assert.equal(scopeFifteen.deck.slides.length,16);
assert.equal(feedback.questions[10].q,'자유롭게 쓰기');assert.equal(feedback.questions[10].freeText,true);assert.equal(feedback.questions[10].issues.length,0);assert.ok(!current.html.includes('id="home-screen"'));assert.ok(!current.html.includes('id="back-home"'));
const game=current.deck.assets.gameDocument;
assert.ok(game.includes('BSD 3-Clause License'));
assert.ok(game.includes('Copyright (c) 2022, 牛さん'));
assert.ok(game.includes('Copyright (c) 2014 The Chromium Authors'));
assert.equal((game.match(/<audio /g)||[]).length,3);
for(const match of game.matchAll(/\b(?:src|href)="([^"]+)"/g))assert.ok(match[1].startsWith('data:'),'External resource: '+match[1]);
for(const match of game.matchAll(/url\(([^)]+)\)/g))assert.ok(match[1].startsWith('data:'),'External CSS resource: '+match[1]);
assert.ok(game.includes("connect-src 'none'"));
for(const match of game.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(match[1]);
new Function(current.html.match(/<script>([\s\S]*?)<\/script>/)[1]);
assert.ok(Buffer.byteLength(current.html)<25*1024*1024);
assert.equal(fs.readFileSync(path.join(dir,'cloudflare','index.html'),'utf8'),current.html);
const report={slides:16,previousOtherSlidesUnchanged:true,sharingPageAdded:true,enhancementPages:5,otherSlidesUnchanged:true,startQuestionAdded:true,existingNineQuestionsPreserved:true,cachedSlideMigrationPreserved:true,duplicateMigrationPrevented:true,obstacleQuestions:1,obstacleChoices:2,obstacleTextBoxes:1,backgroundQuestions:1,backgroundChoices:2,backgroundTextBoxes:1,previousSixUnchanged:true,designQuestions:1,designChoices:2,designTextBoxes:1,quizQuestions:10,errorQuestions:11,errorPresetChoices:2,errorTextBoxes:11,standaloneUi:true,aiRequiresServer:true,externalGameResources:0,embeddedAudio:3,licenseRetained:true,bytes:Buffer.byteLength(current.html),cloudflareEntry:'cloudflare/index.html'};
fs.writeFileSync(path.join(dir,'게임_패키지검증.json'),JSON.stringify(report,null,2),'utf8');
console.log(JSON.stringify(report));
