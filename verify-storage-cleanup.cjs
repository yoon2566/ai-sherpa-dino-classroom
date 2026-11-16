// 외부 서버·브라우저·실제 키 없이 저장 정리와 실제 게시 클라이언트를 검증한다.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {webcrypto}=require('node:crypto'),{planClassroomStorageCleanup:plan,runClassroomStorageCleanup:run}=require('./classroom-storage-cleanup.js');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8'),big=['sherpa-quiz-game-sentences','sherpa-feedback-game-feedback-session','vibe-lesson-intro-three-pages-20261023'],small=['sherpa-board-work-v1','lesson-page','lesson-page:teacher','code-migrated-from-invalid','best-score','hearts','ranking-player','example-game-high-score','unknown','sherpa-quiz-game-sentences-extra','vibe-lesson-intro-three-pages-20261023-extra'];
const codes=['111111','222222','333333','444444','555555'],key=(code,suffix)=>'sherpa-room-'+code+':'+suffix,visits={'222222':20,'333333':30,'444444':40,'555555':50},warning='이 기기에 저장할 자리가 부족해요. 새로고침하면 고치기가 안 될 수 있어요.';
class Storage{
  constructor(entries=[]){this.values=new Map(entries);this.fail=false;this.silent=false;this.calls=[];this.blockedRemove=null}
  get length(){this.calls.push(['length']);return this.values.size}key(i){this.calls.push(['key',i]);return [...this.values.keys()][i]??null}
  getItem(k){this.calls.push(['get',k]);return this.values.get(k)??null}
  setItem(k,v){this.calls.push(['set',k]);if(this.fail)throw Object.assign(Error('저장 용량 초과'),{name:'QuotaExceededError'});if(!this.silent)this.values.set(k,String(v))}
  removeItem(k){this.calls.push(['remove',k]);if(k===this.blockedRemove)throw Error('삭제 불가');this.values.delete(k)}
}
function fixture(){return new Storage(codes.flatMap(code=>[...big,...small].map(suffix=>[key(code,suffix),code+suffix])))}
function builtCleanup(){const html=read('.classroom-build/lesson.html'),start=html.indexOf('function planClassroomStorageCleanup('),end=html.indexOf('const $=id=>document.getElementById(id),embedded=');assert.ok(start>=0&&end>start);return {html,script:html.slice(start,end)}}
function clientFixture({fail=false,silent=false,recover=false}={}){
  const storage=new Storage(),calls=[],events=[];storage.fail=fail;storage.silent=silent;let server=null,serial=0,deletion=false,serverError=false;
  const scope={URL,URLSearchParams,AbortSignal,AbortController,Response,crypto:webcrypto,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail}},location:{search:'?room=123456',origin:'https://fixture.test',protocol:'https:'},localStorage:storage,navigator:{locks:{request:async(name,options,fn)=>typeof options==='function'?undefined:fn()}},
    fetch:async(url,options)=>{
      const body=JSON.parse(options.body);calls.push({url,method:options.method,body});
      if(serverError)return Response.json({error:'서버 저장 실패'},{status:503});
      if(deletion){deletion=false;server=null;return Response.json({code:'WORK_DELETED'},{status:410})}
      if(url.startsWith('/api/board/session'))return Response.json({registered:!!server,item:server});
      if(options.method==='POST'){assert.equal(server,null);server={id:(++serial).toString(16).padStart(32,'0'),revision:1,title:body.title};assert.match(body.workKey,/^[a-f0-9]{32}$/);assert.match(body.editSecret,/^[a-f0-9]{64}$/)}
      else{assert.equal(options.method,'PATCH');assert.ok(url.includes(server.id));assert.equal(body.expectedRevision,server.revision);server={...server,revision:server.revision+1,title:body.title}}
      if(recover){storage.fail=false;storage.silent=false}return Response.json({item:{...server}});
    }};
  scope.window=scope;scope.addEventListener=()=>{};scope.dispatchEvent=e=>events.push(e);vm.createContext(scope);vm.runInContext(read('classroom-work-client.js'),scope);
  return {scope,client:scope.classroomWorkClient,storage,calls,events,deleteWork(){deletion=true},failServer(){serverError=true},restoreServer(){serverError=false}};
}
class Element{
  constructor(tag='div',cls='',text=''){this.tagName=tag.toUpperCase();this.className=cls;this.textContent=text;this.children=[];this.style={};this.attrs={};this.events={};this.value='';this.isConnected=true}
  append(...items){this.children.push(...items)}setAttribute(k,v){this.attrs[k]=v}addEventListener(k,fn){this.events[k]=fn}showModal(){this.open=true}close(){this.open=false}remove(){this.isConnected=false}focus(){}reportValidity(){return true}
}
function find(root,predicate){if(predicate(root))return root;for(const child of root.children){const result=find(child,predicate);if(result)return result}return null}
function sharingFixture(options={}){
  const f=clientFixture(options),body=new Element('body'),game={gameHtml:'<html><head><title>공룡 작품</title></head><body>게임</body></html>'},gameStorage=new Storage();gameStorage.fail=!!options.gameFail;gameStorage.silent=!!options.gameSilent;
  Object.assign(f.scope,{deck:{slides:[{id:'game-sentences'}]},quizState:()=>game,quizStorage:()=>gameStorage,node:(cls,text)=>new Element('div',cls,text),quizButton:(text,onclick)=>Object.assign(new Element('button','',text),{onclick}),document:{body,createElement:tag=>new Element(tag)},DOMParser:class{parseFromString(){return {title:'공룡 작품'}}},setTimeout,clearTimeout});
  vm.runInContext(read('classroom-sharing-activity.js'),f.scope);const panel=f.scope.buildSharingActivity({}),share=panel.children[1].children[1],status=panel.children[2];
  return {...f,status,gameStorage,async submit(){share.onclick();const dialog=body.children.findLast(child=>child.tagName==='DIALOG'&&child.isConnected);assert.ok(dialog);const form=find(dialog,child=>child.tagName==='FORM');await form.events.submit({preventDefault(){}});return dialog}};
}
const tests=[
  ['1. 다섯 수업 중 현재 수업과 최근 두 수업의 큰 자료 보존',()=>{
    const storage=fixture(),keys=[...storage.values.keys()],original=JSON.stringify(visits),expected=['222222','333333'].flatMap(code=>big.map(suffix=>key(code,suffix)));assert.deepEqual(plan(keys,visits,'111111'),expected);assert.equal(JSON.stringify(visits),original);assert.deepEqual([...storage.values.keys()],keys);
    storage.setItem('sherpa-room-visits-v1',JSON.stringify(visits));storage.calls=[];run(storage,'111111',100);assert.equal(storage.calls[0][0],'get');assert.equal(storage.calls[1][0],'set');assert.equal(storage.calls[2][0],'length');assert.equal(JSON.parse(storage.getItem('sherpa-room-visits-v1'))['111111'],100);
    for(const code of codes)for(const suffix of big)assert.equal(storage.values.has(key(code,suffix)),!['222222','333333'].includes(code));
    const many=Object.fromEntries(Array.from({length:35},(_,i)=>[String(200000+i),i]));storage.setItem('sherpa-room-visits-v1',JSON.stringify(many));run(storage,'111111',100);const saved=JSON.parse(storage.getItem('sherpa-room-visits-v1'));assert.equal(Object.keys(saved).length,30);assert.equal(saved['200005'],undefined);assert.equal(saved['200006'],6);assert.equal(saved['111111'],100);
  }],
  ['2. 소유권·쪽 번호·최고점·하트·순위·이전 표시와 나머지 키 보존',()=>{
    const storage=fixture();storage.setItem('sherpa-room-visits-v1',JSON.stringify(visits));run(storage,'111111',100);for(const code of codes)for(const suffix of small)assert.equal(storage.getItem(key(code,suffix)),code+suffix);
    storage.blockedRemove=key('222222',big[0]);for(const suffix of big)storage.setItem(key('222222',suffix),'복원');run(storage,'111111',101);assert.ok(storage.getItem(storage.blockedRemove));assert.equal(storage.getItem(key('222222',big[1])),null);
  }],
  ['3. 방문 기록 없는 수업은 가장 오래됨, 동점은 결정적 순서',()=>{
    const keys=fixture().values.keys();assert.deepEqual(plan([...keys],{'222222':2,'333333':3},'111111'),['444444','555555'].flatMap(code=>big.map(suffix=>key(code,suffix))));
    const all=[...fixture().values.keys()],a=plan(all,{},'111111').sort(),b=plan([...all].reverse(),{},'111111').sort();assert.deepEqual(a,b);assert.deepEqual(a,['444444','555555'].flatMap(code=>big.map(suffix=>key(code,suffix))).sort());
    // 큰 자료가 없는 수업은 최근 두 묶음의 자리를 차지하지 않는다.
    assert.deepEqual(plan([...all,key('999999','lesson-page')],{'222222':2,'333333':3,'999999':999},'111111').sort(),a);
  }],
  ['4. 기록 쓰기 실패·잘못된 기록·저장소 예외에도 현재 수업 보존',()=>{
    const storage=fixture();storage.fail=true;run(storage,'111111',100);for(const suffix of big)assert.ok(storage.getItem(key('111111',suffix)));assert.equal(storage.values.size,5*(big.length+small.length)-2*big.length);
    for(const raw of ['깨진 JSON','[]','null','4','{"222222":"잘못된 시각"}']){const s=fixture();s.setItem('sherpa-room-visits-v1',raw);run(s,'111111',100);assert.deepEqual(JSON.parse(s.getItem('sherpa-room-visits-v1')),{'111111':100})}
    assert.doesNotThrow(()=>run({get length(){throw Error('차단')},getItem(){throw Error('차단')},setItem(){throw Error('차단')}},'111111',100));
  }],
  ['5. 같은 코드 재입장 자료·쪽 번호 보존, 덱 복원 전 실행',()=>{
    const storage=fixture(),before=big.concat('lesson-page','lesson-page:teacher').map(suffix=>storage.getItem(key('111111',suffix)));run(storage,'111111',100);run(storage,'111111',101);assert.deepEqual(big.concat('lesson-page','lesson-page:teacher').map(suffix=>storage.getItem(key('111111',suffix))),before);
    const {html,script}=builtCleanup(),call="runClassroomStorageCleanup(localStorage,new URLSearchParams(location.search).get('room')||'',Date.now())";assert.ok(html.indexOf(call)>0&&html.indexOf(call)<html.indexOf('lessonStorage.getItem(storageKey)'));
    for(const role of ['', '&role=teacher']){const s=fixture();vm.runInNewContext(script,{localStorage:s,location:{pathname:'/lesson',search:'?room=111111'+role},URLSearchParams});assert.ok(s.getItem('sherpa-room-visits-v1'));assert.ok(s.getItem(key('111111',big[0])))}
    const scope={location:{pathname:'/lesson',search:'?room=111111'},URLSearchParams};Object.defineProperty(scope,'localStorage',{get(){throw Error('저장소 접근 차단')}});assert.doesNotThrow(()=>vm.runInNewContext(script,scope));
    // 저장 덱이 없는 경우 실제 템플릿 복원 부분이 내장 기본 덱을 유지한다.
    const shell=read('template-shell.html'),start=shell.indexOf('const editing=false;'),end=shell.indexOf('index=Math.max',start),embedded={id:'vibe-lesson-intro-three-pages-20261023',schemaVersion:13,slides:[{id:'cover'}]};
    const restored=vm.runInNewContext(shell.slice(start,end)+';deck',{embedded,storageKey:embedded.id,lessonStorage:{getItem:()=>null,setItem(){throw Error('기본 덱 저장 불필요')}},structuredClone});assert.deepEqual(restored,embedded);
  }],
  ['6. 잘못된 코드·코드 없는 키·샘플 저장소는 정리 제외',()=>{
    for(const room of ['', '12345','1234567','ABCDEF','abcdef',' 111111']){const s=fixture();run(s,room,100);assert.equal(s.calls.length,0);assert.deepEqual(plan([...s.values.keys()],visits,room),[])}
    const s=fixture(),others=[...big,'sherpa-room-12345:'+big[0],'sherpa-room-1234567:'+big[0],'sherpa-room-abcdef:'+big[0],'dino-local-feedback:'+key('222222',big[0]),'dino-local-feedback:'+big[0]];for(const k of others)s.setItem(k,'유지');run(s,'111111',100);for(const k of others)assert.equal(s.getItem(k),'유지');
    const sample=fixture();vm.runInNewContext(builtCleanup().script,{localStorage:sample,location:{pathname:'/feedback-test',search:'?room=111111'},URLSearchParams});assert.equal(sample.calls.length,0);
  }],
  ['7. 코드 이전 연쇄 묶음 보존·묶음의 최신 시각 적용',()=>{
    const keys=[...fixture().values.keys(),key('111111','code-migrated-from-OLD001'),key('OLD001','code-migrated-from-OLD002'),...big.map(suffix=>key('OLD001',suffix)),...big.map(suffix=>key('OLD002',suffix)),key('222222','code-migrated-from-OLD003'),...big.map(suffix=>key('OLD003',suffix))];
    const result=plan(keys,{...visits,OLD003:999},'111111');assert.deepEqual(result,['333333','444444'].flatMap(code=>big.map(suffix=>key(code,suffix))));
    assert.deepEqual(plan([...keys,key('OLD002','code-migrated-from-111111')],{...visits,OLD003:999},'111111'),result);const s=new Storage(keys.map(k=>[k,'유지']));s.setItem('sherpa-room-visits-v1',JSON.stringify({...visits,OLD003:999}));run(s,'111111',100);for(const k of keys)assert.equal(s.values.has(k),!result.includes(k));
    const reverse=plan(keys,visits,'222222');for(const k of [...big.map(suffix=>key('222222',suffix)),...big.map(suffix=>key('OLD003',suffix))])assert.ok(!reverse.includes(k));
  }],
  ['8. 용량 초과에도 실제 게시·수정·재등록 성공 및 안내 한 줄',async()=>{
    const f=clientFixture({fail:true});const first=await f.client.save('첫 작품','<html>게임</html>',{target:null});assert.equal(first.storageFailed,true);assert.equal(f.client.storageFailed,true);assert.deepEqual(f.calls.map(call=>call.method),['POST','POST']);const owner=f.calls[1].body;
    const updated=await f.client.save('수정 작품','<html>수정</html>',{target:f.client.current()});assert.equal(updated.updated,true);assert.equal(updated.storageFailed,true);assert.equal(f.calls.at(-1).method,'PATCH');assert.equal(f.calls.at(-1).body.editSecret,owner.editSecret);assert.equal(f.client.current().revision,2);
    f.deleteWork();const reposted=await f.client.save('다시 게시','<html>다시</html>',{target:f.client.current()});assert.equal(reposted.reposted,true);assert.equal(reposted.storageFailed,true);assert.equal(f.calls.at(-1).method,'POST');
    f.storage.fail=false;const recovered=await f.client.save('복구','<html>복구</html>',{target:f.client.current()});assert.equal('storageFailed' in recovered,false);assert.equal(f.client.storageFailed,false);assert.equal(JSON.parse(f.storage.getItem(key('123456','sherpa-board-work-v1'))).active.id,recovered.item.id);
    const silent=clientFixture({silent:true});assert.equal((await silent.client.save('확인 실패','<html/>')).storageFailed,true);
    for(const options of [{fail:true,gameFail:true},{fail:true},{gameFail:true},{gameSilent:true}]){const s=sharingFixture(options);let dialog=await s.submit();assert.equal(dialog.isConnected,false);assert.equal(s.status.textContent,'게시했어요! 다음부터는 이 게시물만 업데이트할 수 있어요.\n'+warning);assert.equal(s.status.className,'sharing-hint');assert.equal(s.status.style.whiteSpace,'pre-line');dialog=await s.submit();assert.equal(dialog.isConnected,false);assert.equal(s.calls.at(-1).method,'PATCH');assert.equal(s.status.textContent,'수정 내용을 같은 게시물에 업데이트했어요!\n'+warning)}
    const retry=clientFixture({fail:true,recover:true});assert.equal('storageFailed' in await retry.client.save('응답 후 저장','<html/>'),false);assert.equal(retry.client.storageFailed,false);
    const s=sharingFixture({fail:true,gameFail:true});s.failServer();const dialog=await s.submit();assert.equal(dialog.isConnected,true);assert.equal(find(dialog,child=>child.className==='sharing-dialog-message').textContent,'서버 저장 실패');assert.ok(!s.status.textContent.includes(warning));
  }],
  ['9. 정상 저장의 POST·PATCH·410 재등록 반환값과 성공 문구 유지',async()=>{
    const f=clientFixture(),first=await f.client.save('첫 작품','<html/>',{target:null});assert.deepEqual(Object.keys(first).sort(),['item','updated']);assert.equal(first.updated,false);assert.equal(f.client.storageFailed,false);
    const second=await f.client.save('수정','<html/>',{target:f.client.current()});assert.deepEqual(Object.keys(second).sort(),['item','updated']);assert.equal(second.updated,true);assert.equal(second.item.id,first.item.id);assert.equal(second.item.revision,2);assert.equal(f.calls.at(-1).method,'PATCH');
    f.deleteWork();const third=await f.client.save('재등록','<html/>',{target:f.client.current()});assert.deepEqual(Object.keys(third).sort(),['item','reposted','updated']);assert.equal(third.reposted,true);assert.equal(third.updated,false);assert.notEqual(third.item.id,first.item.id);assert.equal(f.events.at(-1).type,'classroom-work-deleted');assert.equal(f.calls.at(-1).method,'POST');
    const s=sharingFixture();await s.submit();assert.equal(s.status.textContent,'게시했어요! 다음부터는 이 게시물만 업데이트할 수 있어요.');await s.submit();assert.equal(s.status.textContent,'수정 내용을 같은 게시물에 업데이트했어요!');assert.ok(!s.status.textContent.includes(warning));
  }]
];
(async()=>{let failed=0;for(const [name,test] of tests){try{await test();console.log('PASS '+name)}catch(error){failed++;console.error('FAIL '+name);console.error(error)}}console.log('합계 '+(tests.length-failed)+'/'+tests.length+' PASS');if(failed)process.exitCode=1})();
