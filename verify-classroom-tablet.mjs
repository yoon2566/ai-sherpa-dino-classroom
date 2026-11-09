import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {handleGame,gameRequest,SYSTEM} from './ai-gateway.mjs';
import {TABLET_RULES} from './classroom-tablet-policy.mjs';
const html=fs.readFileSync(new URL('./.classroom-build/lesson.html',import.meta.url),'utf8');
for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)){if(!m[0].includes('application/json'))new Function(m[1]);}
const embedded=JSON.parse(html.match(/<script id="deck-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const q=embedded.slides.find(s=>s.id==='game-sentences').questions;
assert.match(q[1].q,/조작/);assert.match(q[1].options[2],/클릭.*터치/);assert.match(q[1].request,/손가락/);assert.equal(q[1].answer,2);
assert.match(q[9].request,/게임 화면이나 종료 안내를 클릭·터치/);
assert.match(q[9].request,/스페이스바·Enter/);
const restart=embedded.slides.find(s=>s.id==='game-feedback').questions[8];
assert.match(restart.q,/화면 클릭·터치/);
assert.match(restart.issues[0].request,/종료 안내를 새로 클릭·터치/);
assert.match(restart.issues[0].request,/입력을 무시/);
assert.match(restart.issues[1].request,/루프가 중복되지/);
const runtime=html.slice(html.indexOf('const classroomTabletRules='),html.indexOf('const labels='));
const context={embedded,deck:structuredClone(embedded),structuredClone,localStorage:{getItem(){return null},setItem(){}}};vm.createContext(context);
vm.runInContext(fs.readFileSync(new URL('./quiz-activity.js',import.meta.url),'utf8').replace('function makeGamePrompt(','function classroomBaseGamePrompt('),context);
vm.runInContext(fs.readFileSync(new URL('./error-activity.js',import.meta.url),'utf8').replace('function changePrompt(','function classroomBaseChangePrompt('),context);
vm.runInContext(runtime,context);
const prompt=vm.runInContext("makeGamePrompt(embedded.slides[5].questions,embedded.slides[5].questions.map(q=>q.sentence))",context);
assert.ok(prompt.includes(TABLET_RULES));
for(const slide of embedded.slides.filter(s=>['feedback','design'].includes(s.type))){context.testSlide=slide;const p=vm.runInContext("changePrompt(testSlide,[{request:'색만 바꿔 줘.'}])",context);assert.ok(p.includes(TABLET_RULES),slide.id);}
vm.runInContext(`const prior=structuredClone(classroomPriorSlides.find(s=>s.id==='game-sentences'));const custom=structuredClone(prior);custom.questions[0].q='학생이 바꾼 질문';refreshTabletDefaults(custom,prior,embedded.slides[5]);if(custom.questions[0].q!=='학생이 바꾼 질문'||!custom.questions[1].q.includes('조작'))throw Error('default migration');`,context);
// A previously saved tablet default upgrades; custom teacher requests survive.
context.legacyQuizRequest='게임이 끝나면 화면의 다시 시작 버튼을 클릭·터치해 다시 시작할 수 있게 하고, 다시 시작할 때 공룡과 장애물의 위치, 현재 점수를 초기화해 줘.';
context.legacyRepairRequest='게임 종료 후 다시 시작되지 않는 오류를 고쳐 줘. 안내된 키 또는 화면의 다시 시작 버튼을 클릭·터치해 새 게임을 시작하게 해 줘.';
vm.runInContext(`for(const [id,index,text] of [['game-sentences',9,legacyQuizRequest],['game-feedback',8,legacyRepairRequest]]){
 const old=classroomPriorSlides.find(s=>s.id===id),fresh=embedded.slides.find(s=>s.id===id),saved=structuredClone(fresh);
 const field=id==='game-sentences'?saved.questions[index]:saved.questions[index].issues[0];
 field.request=text;refreshTabletDefaults(saved,old,fresh);
 if(field.request!==(id==='game-sentences'?fresh.questions[index].request:fresh.questions[index].issues[0].request))throw Error('legacy restart migration');
 field.request=text+' 선생님이 추가한 요청';refreshTabletDefaults(saved,old,fresh);
 if(field.request!==text+' 선생님이 추가한 요청')throw Error('custom restart request changed');
}`,context);
assert.equal(gameRequest('test').messages[0].content,SYSTEM);
let calls=0;
for(const baseHtml of [undefined,'<html><body>기존 작품</body></html>']){
 const req=new Request('https://example.com/api/game',{method:'POST',headers:{Origin:'https://example.com','Content-Type':'application/json'},body:JSON.stringify({prompt:'색만 바꿔 줘.',baseHtml})});
 const res=await handleGame(req,{apiKey:'test-only',systemInstructions:TABLET_RULES,checkRate:async()=>null,fetchImpl:async(_url,options)=>{calls++;const body=JSON.parse(options.body);assert.ok(body.messages[0].content.endsWith(TABLET_RULES));if(baseHtml)assert.ok(body.messages[2].content.includes(baseHtml));return new Response('data: [DONE]\n\n')}});assert.equal(res.status,200);
}
assert.equal(calls,2);
console.log('PASS: quiz choices, script syntax, initial + all edit prompts, saved defaults/custom preservation, server initial/edit policy; paid calls 0');
