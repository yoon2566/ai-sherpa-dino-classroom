const fs=require('node:fs'),path=require('node:path');
const previousMode=process.env.LOUNGE_BUILD_MODE;
let source;
try{process.env.LOUNGE_BUILD_MODE='classroom';source=require('./build.cjs')}
finally{if(previousMode===undefined)delete process.env.LOUNGE_BUILD_MODE;else process.env.LOUNGE_BUILD_MODE=previousMode}
// Touch controls belong to Dino 2; keep the shared Dino 1 template unchanged.
function replaceControlAnchor(from,to){
  if(source.split(from).length!==2)throw Error('Classroom control anchor missing: '+from);
  source=source.replace(from,()=>to);
}
// 덱과 게임을 복원하기 전에 예전 수업 자료를 정리하며, 샘플 모드는 제외한다.
const storageCleanupAnchor='const $=id=>document.getElementById(id),embedded=';
replaceControlAnchor(storageCleanupAnchor,fs.readFileSync(path.join(__dirname,'classroom-storage-cleanup.js'),'utf8')+"\ntry{if(location.pathname!=='/feedback-test'){startClassroomStorageLease(localStorage,new URLSearchParams(location.search).get('room')||'');runClassroomStorageCleanup(localStorage,new URLSearchParams(location.search).get('room')||'',Date.now())}}catch{}\n"+storageCleanupAnchor);
// Add the classroom-only QR without changing the shared shell or server.
const classroomQrCodeButton='<button id="classroom-code" type="button" title="참여 코드 복사"></button>';
replaceControlAnchor(classroomQrCodeButton,'<span class="classroom-qr-code-group"><button id="classroom-survey-qr-open" class="classroom-header-action" type="button" aria-haspopup="dialog" aria-controls="classroom-qr-dialog" aria-expanded="false" hidden>만족도 QR</button><button id="classroom-qr-open" class="classroom-header-action" type="button" aria-haspopup="dialog" aria-controls="classroom-qr-dialog" aria-expanded="false" hidden>입장 QR</button>'+classroomQrCodeButton+'</span>');
replaceControlAnchor('</header>','</header>\n'+fs.readFileSync(path.join(__dirname,'classroom-qr.html'),'utf8'));
replaceControlAnchor('</style>',fs.readFileSync(path.join(__dirname,'classroom-qr.css'),'utf8')+'\n</style>');
replaceControlAnchor('const labels=',fs.readFileSync(path.join(__dirname,'classroom-qr.js'),'utf8')+'\n'+fs.readFileSync(path.join(__dirname,'classroom-error-report.js'),'utf8')+'\nconst labels=');
replaceControlAnchor('function updateClassroomNavigation(){','function updateClassroomNavigation(){\n  classroomQr.update();');
// The screen lock is specific to Dino 2; the shared shell remains reusable.
replaceControlAnchor('<body>',`<body><dialog id="classroom-screen-overlay" class="classroom-screen-overlay" role="alertdialog" aria-label="화면 잠금" tabindex="-1"><svg width="120" height="120" viewBox="0 0 120 120" fill="none" aria-hidden="true"><rect x="23" y="52" width="74" height="55" rx="8" stroke="#ffffff" stroke-width="8"/><path d="M39 52V36a21 21 0 0 1 42 0v16" stroke="#ffffff" stroke-width="8" stroke-linecap="round"/><path d="M60 74v12" stroke="#ffffff" stroke-width="8" stroke-linecap="round"/></svg><strong>선생님을 봐 주세요</strong></dialog><script>if(new URLSearchParams(location.search).has('room')&&new URLSearchParams(location.search).get('role')!=='teacher'){const cover=document.getElementById('classroom-screen-overlay');cover.showModal();cover.classList.add('is-visible');cover.focus({preventScroll:true})}</script>`);
replaceControlAnchor('</style>',`
.classroom-screen-overlay{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:#14213d;color:#ffffff;opacity:0;transition:opacity .2s;overflow:hidden}
.classroom-screen-overlay[open]{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px}
.classroom-screen-overlay.is-visible{opacity:1}
.classroom-screen-overlay::backdrop{background:transparent}
.classroom-screen-overlay strong{font-family:inherit;font-size:clamp(32px,6vw,48px);font-weight:700;text-align:center}
.classroom-lock-controls{max-width:100%;flex-wrap:wrap;justify-content:flex-end;gap:6px 8px;white-space:normal;bottom:calc(100% + 8px)}
.classroom-lock-button{white-space:nowrap}
.classroom-open-all{border-color:#2f9e44;background:#2f9e44;color:#ffffff}
.classroom-open-all:hover:enabled{filter:brightness(.92)}
.classroom-lock-all{margin-left:0;border-color:#e5484d;background:#e5484d;color:#ffffff}
.classroom-lock-all:hover:enabled{filter:brightness(.92)}
.classroom-screen-lock{background:#111111;border-color:#111111;color:#ffd400}
.classroom-screen-lock.is-locked{background:#111111;border-color:#111111;color:#ffffff}
.classroom-screen-status{flex:0 0 100%;text-align:right;font-size:12px;line-height:16px;font-weight:600;color:#69745f;white-space:normal}
</style>`);
replaceControlAnchor('<button id="classroom-page-lock"', '<span id="classroom-screen-status" class="classroom-screen-status" role="status">현재 페이지는 학생에게 보이며, 전체 화면은 해제되어 있습니다</span><button id="classroom-page-lock"');
replaceControlAnchor('</button></div><article class="slide-wrap"', '</button><button id="classroom-screen-lock" class="classroom-lock-button classroom-screen-lock" type="button">전체 화면 잠금</button></div><article class="slide-wrap"');
// Use page-specific guidance only in the classroom lesson.
replaceControlAnchor("design?'6쪽에서 게임을 만든 뒤 디자인을 바꿔 보세요.'", "design?({'background-design':'6쪽에서 게임을 만든 뒤 배경을 바꿔 보세요.','obstacle-design':'6쪽에서 게임을 만든 뒤 장애물을 바꿔 보세요.','difficulty-tuning':'6쪽에서 게임을 만든 뒤 난이도를 조절해 보세요.','lives-setting':'6쪽에서 게임을 만든 뒤 목숨을 추가해 보세요.','item-collection':'6쪽에서 게임을 만든 뒤 아이템을 추가해 보세요.','player-ability':'6쪽에서 게임을 만든 뒤 주인공에게 능력을 추가해 보세요.','jump-sound':'6쪽에서 게임을 만든 뒤 효과음을 추가해 보세요.'}[slide.id]||'6쪽에서 게임을 만든 뒤 디자인을 바꿔 보세요.')");
// Dino 2 uses text-only feedback; the shared lesson template retains its own UI.
replaceControlAnchor(fs.readFileSync(path.join(__dirname,'speech-input.js'),'utf8'),'');
replaceControlAnchor('  const speech=design?null:createFeedbackSpeech(root,()=>update());','');
replaceControlAnchor('고칠 부분을 고르거나 말로 입력해 주세요. 입력한 글은 확인하고 수정할 수 있어요.','고칠 부분을 고르거나 직접 적어 주세요.');
replaceControlAnchor("const inputField=speech?speech.attach(input,q.freeText?'자유롭게 쓰기':(i+1)+'번 오류'):input;",'const inputField=input;');
replaceControlAnchor('    speech?.setBusy(busy);','');
replaceControlAnchor('speech?.dispose();','');
source=source.replaceAll('||!!speech?.listening','');
source=source.replace(/^\.speech-input[^\r\n]*/m,'');
replaceControlAnchor('</style>',`
.feedback .error-choices{grid-template-columns:1fr 1fr 1.15fr;align-items:start;gap:12px}
.feedback .error-choices button{min-height:64px;padding:12px 16px;font-size:22px;border-color:#c5ccc2;border-radius:10px;background:#fffefb}
.feedback .error-choices button:hover{border-color:var(--accent);background:#fff0e5}
.feedback .error-choices button[aria-pressed=true]{background:var(--accent);border-color:var(--accent);color:white}
.feedback .error-choices .error-custom{height:66px;min-height:64px;border-color:#c5ccc2;border-radius:10px;font-size:22px}
.feedback .error-row{padding-bottom:18px}
.feedback .error-question{font-size:27px;margin-bottom:11px}
.feedback .error-actions button{min-height:60px;padding:10px 16px;font-size:22px;border-radius:10px}
</style>`);
replaceControlAnchor('</style>',fs.readFileSync(path.join(__dirname,'classroom-students.css'),'utf8')+'\n</style>');
replaceControlAnchor('const labels=',fs.readFileSync(path.join(__dirname,'game-history.js'),'utf8')+'\nconst labels=');
const inputGuard=fs.readFileSync(path.join(__dirname,'classroom-input-guard.js'),'utf8');
replaceControlAnchor('function generatedPreview(html,token){',inputGuard+'\nfunction generatedPreview(html,token){html=html.replace(/<head(?:\\s[^>]*)?>/i,tag=>tag+\"<script>(\"+classroomGameInputGuard.toString()+\")();<\\/script>\");');
const expandJs=fs.readFileSync(path.join(__dirname,'classroom-expand.js'),'utf8');
const expandCss=fs.readFileSync(path.join(__dirname,'classroom-expand.css'),'utf8');
replaceControlAnchor('const labels=',expandJs+'\n'+fs.readFileSync(path.join(__dirname,'classroom-game-controls.js'),'utf8')+'\nconst labels=');
replaceControlAnchor('</style>',expandCss+'\n</style>');
replaceControlAnchor("buttons.append(quizButton('HTML 다운로드',()=>downloadGameHtml(html)));", "buttons.append(classroomExpandButton(element),quizButton('HTML 다운로드',()=>downloadGameHtml(html)));");
replaceControlAnchor("actions.append(node('game-hint','게임 화면을 눌러 시작해도 됩니다.'));", "attachClassroomDuckControl(actions,frame,editing);actions.append(node('game-hint','숙이기는 버튼을 누르고 있는 동안 유지됩니다.'));");
replaceControlAnchor("function render(){", "function render(){$('slide-content').querySelector('.game-actions')?.dispose?.();");
const originalSharing=fs.readFileSync(path.join(__dirname,'sharing-activity.js'),'utf8');
if(!source.includes(originalSharing))throw Error('공유 코드 연결을 확인해 주세요.');
source=source.replace(originalSharing,()=>fs.readFileSync(path.join(__dirname,'classroom-work-client.js'),'utf8')+'\n'+fs.readFileSync(path.join(__dirname,'classroom-sharing-activity.js'),'utf8'));
const dataTag=/<script id="deck-data" type="application\/json">([\s\S]*?)<\/script>/;
const deck=JSON.parse(source.match(dataTag)[1]);
const tabletContent=require('./classroom-tablet-content.cjs');
const oldSlides=structuredClone(deck.slides);
deck.slides=tabletContent.update(deck.slides);deck.presets=tabletContent.update(deck.presets);
const tabletRules=fs.readFileSync(path.join(__dirname,'classroom-tablet-policy.mjs'),'utf8').match(/TABLET_RULES=`([\s\S]*?)`;/)[1];
source=source.replaceAll('조작 키,','키보드·클릭·터치 조작,');
const tabletRuntime=`
const classroomTabletRules=${JSON.stringify(tabletRules)};
const classroomPriorSlides=${JSON.stringify(oldSlides)};
const classroomLegacyTabletChanges=${JSON.stringify(tabletContent.legacyChanges)};
function refreshTabletDefaults(current,prior,fresh){
 if(!current||!prior||!fresh||typeof current!=='object')return;
 for(const key of Object.keys(prior)){
  if(!(key in fresh))continue;
  if(typeof prior[key]==='string'&&typeof current[key]==='string'){
   const legacy=classroomLegacyTabletChanges.reduce((text,[from,to])=>text.replaceAll(from,to),current[key]);
   if(current[key]===prior[key]||legacy===fresh[key])current[key]=fresh[key];
  }
  else if(current[key]&&typeof current[key]==='object')refreshTabletDefaults(current[key],prior[key],fresh[key]);
 }
}
for(const slide of [...deck.slides,...Object.values(deck.presets||{})])refreshTabletDefaults(slide,classroomPriorSlides.find(s=>s.id===slide.id),embedded.slides.find(s=>s.id===slide.id));
function makeGamePrompt(...args){return classroomBaseGamePrompt(...args)+'\\n\\n'+classroomTabletRules}
function changePrompt(...args){return classroomBaseChangePrompt(...args)+'\\n\\n'+classroomTabletRules}
`;
replaceControlAnchor('function makeGamePrompt(', 'function classroomBaseGamePrompt(');
replaceControlAnchor('function changePrompt(', 'function classroomBaseChangePrompt(');
replaceControlAnchor('const labels=',tabletRuntime+'\nconst labels=');
replaceControlAnchor('quizStates.set(slide.id,state);', `const previous=classroomPriorSlides.find(s=>s.id===slide.id);if(previous)state.sentences=state.sentences.map((text,i)=>text===previous.questions?.[i]?.sentence?slide.questions[i].sentence:text);quizStates.set(slide.id,state);`);
fs.writeFileSync(path.join(__dirname,'classroom-deck.mjs'),'export const slides='+JSON.stringify(deck.slides.map(({id,title})=>({id,title})))+';\n');
const output=path.join(__dirname,'.classroom-build');fs.mkdirSync(output,{recursive:true});
const classroomQrVendor=path.join(output,'vendor','qrcode-generator');
fs.mkdirSync(classroomQrVendor,{recursive:true});
for(const file of ['qrcode.js','LICENSE','README.md'])fs.copyFileSync(path.join(__dirname,'vendor','qrcode-generator',file),path.join(classroomQrVendor,file));
const font=source.match(/src:url\(data:font\/ttf;base64,([A-Za-z0-9+/=]+)\)/);
if(!font)throw Error('내장 글꼴을 찾지 못했습니다.');
const webFont=path.join(__dirname,'assets','Lounge-Korean.woff2');
if(fs.existsSync(webFont)){
  fs.copyFileSync(webFont,path.join(output,'lesson-font.woff2'));source=source.replace(font[0]+" format('truetype')","src:url(/lesson-font.woff2) format('woff2')");
  const unused=path.join(output,'lesson-font.ttf');if(fs.existsSync(unused))fs.unlinkSync(unused);
}else{fs.writeFileSync(path.join(output,'lesson-font.ttf'),Buffer.from(font[1],'base64'));source=source.replace(font[0],'src:url(/lesson-font.ttf)')}
for(const name of ['cover','practice','chromeDino']){
  const optimized={cover:'cover-art.webp',practice:'practice-example.webp'}[name];
  if(optimized&&fs.existsSync(path.join(__dirname,'assets',optimized))){const file='lesson-'+name+'.webp';fs.copyFileSync(path.join(__dirname,'assets',optimized),path.join(output,file));deck.assets[name]='/'+file;continue}
  const image=/^data:image\/(\w+);base64,([\s\S]+)$/.exec(deck.assets[name]);if(!image)throw Error('내장 이미지를 찾지 못했습니다: '+name);
  const file='lesson-'+name+'.'+image[1];fs.writeFileSync(path.join(output,file),Buffer.from(image[2],'base64'));deck.assets[name]='/'+file;
}
source=source.replace(dataTag,()=>'<script id="deck-data" type="application/json">'+JSON.stringify(deck).replace(/</g,'\\u003c')+'</script>');
// Adopt browser-local legacy work before the classic lesson runtime reads it.
const runtimeStart=source.indexOf("<script>\n'use strict';");
if(runtimeStart<0)throw Error('Lesson runtime anchor missing');
source=source.slice(0,runtimeStart)+source.slice(runtimeStart).replace('<script>','<script id="classroom-lesson-runtime" type="text/plain">');
source=source.replace('</body>',()=>'<script>'+fs.readFileSync(path.join(__dirname,'classroom-storage-migration.js'),'utf8')+'\n'+
  "migrateNumberedLessonStorage().catch(()=>{}).then(()=>{const script=document.createElement('script');script.textContent=document.getElementById('classroom-lesson-runtime').textContent;document.body.append(script)});"+'<'+ '/script></body>');
fs.writeFileSync(path.join(output,'lesson.html'),source);
const assets={'index.html':'lounge-portal.html','lounge-portal.css':'lounge-portal.css','lounge-portal.js':'lounge-portal.js','classroom-students-client.js':'classroom-students-client.js','board.html':'classroom-board.html','board.js':'classroom-board.js'};
for(const [name,file] of Object.entries(assets))fs.copyFileSync(path.join(__dirname,file),path.join(output,name));
fs.writeFileSync(path.join(output,'board.js'),inputGuard+'\n'+fs.readFileSync(path.join(output,'board.js'),'utf8'));
fs.appendFileSync(path.join(output,'lounge-portal.css'),'\n'+fs.readFileSync(path.join(__dirname,'classroom-students.css'),'utf8'));
const boardPath=path.join(output,'board.html');
let board=fs.readFileSync(boardPath,'utf8');
board=board.replace('</style>',expandCss+'\n</style>').replace('<script src="/board.js" defer></script>','<script>'+expandJs+'</script><script src="/board.js" defer></script>');
// Preserve the audited production board output, including CSS order and CRLF.
// The copied authoring file puts survey styles before expansion styles.
board=board.replace(/\r\n/g,'\n');
const surveyStart=board.indexOf('\n/* Survey link:');
const surveyEnd=board.indexOf('.classroom-expand-button',surveyStart);
if(surveyStart<0||surveyEnd<surveyStart)throw Error('Production board style anchor missing');
const surveyStyles=board.slice(surveyStart,surveyEnd);
board=board.slice(0,surveyStart)+board.slice(surveyEnd);
board=board.replace('</style>',surveyStyles+'</style>').replace(/\n/g,'\r\n');
fs.writeFileSync(boardPath,board);
fs.appendFileSync(path.join(output,'board.js'),"\n$('viewer').querySelector('.viewer-actions').prepend(classroomExpandButton($('viewer')));\n");
for(const file of ['board.html','board.js']){const p=path.join(output,file);fs.writeFileSync(p,fs.readFileSync(p,'utf8').replaceAll('게임 화면을 클릭한 뒤 조작해 보세요.','게임 화면을 클릭하거나 터치해서 조작해 보세요.'));}
// 정적 파일 보관 설정: 글꼴은 길게, 그림·QR 라이브러리는 하루. HTML/JS/CSS와 /api/는 건드리지 않는다.
fs.writeFileSync(path.join(output,'_headers'),['/lesson-font.woff2','  Cache-Control: public, max-age=31536000, immutable','/lesson-*.webp','  Cache-Control: public, max-age=86400','/lesson-*.png','  Cache-Control: public, max-age=86400','/lesson-*.gif','  Cache-Control: public, max-age=86400','/vendor/qrcode-generator/*','  Cache-Control: public, max-age=86400',''].join('\n'));
console.log(JSON.stringify({classroomAssets:output,slides:deck.slides.length,lessonHtmlBytes:Buffer.byteLength(source),files:fs.readdirSync(output)}));
