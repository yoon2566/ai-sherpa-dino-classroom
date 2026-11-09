const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createClassroomService,makePasswordHash}=require('./classroom-server.cjs');
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
const password='fixture-only-password',slides=Array.from({length:16},(_,i)=>({id:String(i),title:'수업 '+(i+1)}));
async function host(service){const server=http.createServer(async(req,res)=>{if(!await service.handle(req,res,new URL(req.url,'http://'+req.headers.host))){res.writeHead(404);res.end()}});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));return {server,base:'http://127.0.0.1:'+server.address().port}}
async function apiTests(){
  const folder=fs.mkdtempSync(path.join(__dirname,'.portal-qa-')),storeFile=path.join(folder,'rooms.json'),passwordHash=makePasswordHash(password);let time=100;
  let active=await host(createClassroomService({slides,storeFile,passwordHash,now:()=>time})),cookie='';
  async function request(route,options={}){const response=await fetch(active.base+route,options),data=await response.json(),cookieHeader=response.headers.get('set-cookie');return {status:response.status,data,cookie:cookieHeader?.split(';')[0],cookieHeader}}
  const create=(name,pw)=>request('/api/classroom',{method:'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify({name,...(pw?{password:pw}:{})})});
  const patch=(code,data,auth=cookie)=>request('/api/classroom/'+code,{method:'PATCH',headers:{'Content-Type':'application/json',...(auth?{Cookie:auth}:{})},body:JSON.stringify(data)});
  try{
    assert.equal((await create('인증 없는 수업')).status,401);assert.equal((await create('틀린 비밀번호 수업','wrong')).status,401);
    assert.equal((await request('/api/classroom/config')).data.authenticated,false);
    const first=await create('첫 수업',password);assert.equal(first.status,201);cookie=first.cookie;assert.ok(cookie);assert.ok(first.cookieHeader.includes('HttpOnly'));assert.ok(first.cookieHeader.includes('SameSite=Strict'));assert.deepEqual(first.data.openPages,[1]);
    const second=await create('두 번째 수업');assert.equal(second.status,201);
    assert.equal((await request('/api/classroom')).status,401);
    const list=await request('/api/classroom',{headers:{Cookie:cookie}});assert.deepEqual(list.data.rooms.map(room=>room.name),['두 번째 수업','첫 수업']);assert.equal(list.data.rooms[0].teacherToken,undefined);assert.equal(list.data.rooms[0].token,undefined);assert.equal(list.data.authenticated,true);
    assert.equal((await request('/api/classroom/config',{headers:{Cookie:cookie}})).data.authenticated,true);
    const code=first.data.code;
    assert.equal((await patch(code,{page:2,open:true},'')).status,403);
    assert.deepEqual((await patch(code,{page:3,open:true})).data.openPages,[1,3]);
    assert.deepEqual((await patch(code,{page:1,open:false})).data.openPages,[3]);
    assert.deepEqual((await patch(code,{page:3,open:false})).data.openPages,[]);
    for(const data of [{page:0,open:true},{page:17,open:true},{page:2,open:'yes'},{maxPage:0}])assert.equal((await patch(code,data)).status,400);
    assert.equal((await request('/api/classroom/'+code,{method:'PATCH',headers:{Cookie:cookie,Origin:'https://other.example'},body:'{"page":2,"open":true}'})).status,403);
    assert.deepEqual((await patch(code,{page:7,open:true})).data.openPages,[7]);
    assert.equal((await patch(code,{lockAll:true},'')).status,403);
    for(const lockAll of [false,'true',null])assert.equal((await patch(code,{lockAll})).status,400);
    const beforeLock=(await request('/api/classroom/'+code)).data.revision;
    const locked=await patch(code,{lockAll:true});assert.deepEqual(locked.data.openPages,[]);assert.equal(locked.data.revision,beforeLock+1);
    assert.equal((await patch(code,{maxPage:slides.length},'')).status,403);
    const opened=await patch(code,{maxPage:slides.length});assert.deepEqual(opened.data.openPages,slides.map((_,index)=>index+1));assert.equal(opened.data.revision,locked.data.revision+1);
    assert.deepEqual((await request('/api/classroom/'+second.data.code)).data.openPages,[1]);
    assert.deepEqual((await patch(code,{lockAll:true})).data.openPages,[]);
    assert.ok(!fs.readFileSync(storeFile,'utf8').includes(password));
    await new Promise(resolve=>active.server.close(resolve));active=await host(createClassroomService({slides,storeFile,passwordHash,now:()=>time}));
    assert.deepEqual((await request('/api/classroom/'+code)).data.openPages,[]);assert.equal((await request('/api/classroom')).status,401);
    assert.equal((await patch(code,{page:8,open:true})).status,403);
    const login=await request('/api/classroom/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});assert.equal(login.status,200);cookie=login.cookie;
    assert.deepEqual((await request('/api/classroom',{headers:{Cookie:cookie}})).data.rooms.map(room=>room.name),['두 번째 수업','첫 수업']);
    assert.deepEqual((await patch(code,{page:7,open:true})).data.openPages,[7]);
    assert.deepEqual((await patch(code,{page:8,open:true})).data.openPages,[7,8]);
    const disposable=await create('삭제 전용 테스트 수업');assert.equal(disposable.status,201);
    const deletePath='/api/classroom/'+disposable.data.code;
    assert.equal((await request(deletePath,{method:'DELETE'})).status,403);
    assert.equal((await request(deletePath,{method:'DELETE',headers:{Cookie:cookie,Origin:'https://other.example'}})).status,403);
    assert.equal((await request(deletePath,{method:'DELETE',headers:{Cookie:cookie}})).data.deleted,true);
    assert.equal((await request(deletePath)).status,404);assert.equal((await patch(disposable.data.code,{page:2,open:true})).status,404);
    assert.deepEqual((await request('/api/classroom',{headers:{Cookie:cookie}})).data.rooms.map(room=>room.name),['두 번째 수업','첫 수업']);
    assert.deepEqual((await request('/api/classroom/'+code)).data.openPages,[7,8]);
    await new Promise(resolve=>active.server.close(resolve));active=await host(createClassroomService({slides,storeFile,passwordHash,now:()=>time}));
    assert.equal((await request(deletePath)).status,404);
  }finally{await new Promise(resolve=>active.server.close(resolve));for(const file of ['rooms.json','rooms.json.tmp']){const target=path.join(folder,file);if(fs.existsSync(target))fs.unlinkSync(target)}fs.rmdirSync(folder)}
}
function storageTests(){
  const data=new Map(),storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,String(value)),removeItem:key=>data.delete(key)};
  const context=vm.createContext({localStorage:storage,URLSearchParams,location:{search:'',pathname:'/lesson'}});vm.runInContext(read('lesson-storage.js'),context);
  vm.runInContext('var a=createLessonStorage(localStorage,"ABCDEF"),b=createLessonStorage(localStorage,"123456");a.setItem("game","A");b.setItem("game","B");',context);
  assert.equal(context.a.getItem('game'),'A');assert.equal(context.b.getItem('game'),'B');context.a.removeItem('game');assert.equal(context.b.getItem('game'),'B');assert.equal(storage.getItem('game'),null);
}
function clientFixture(search){
  const elements={};function element(){return {style:{},hidden:false,value:'',classList:{add(){},toggle(){}},setAttribute(){},querySelector(){return this.activity||null},replaceChildren(){this.cleared=true;this.activity=null}}}
  const context=vm.createContext({URLSearchParams,Map,Set,JSON,location:{search,replace(url){context.redirect=url}},document:{body:{classList:{add(){},toggle(){}}}},$:(id)=>elements[id]??=element(),inLesson:true,index:0,deck:{slides},render(){context.renders=(context.renders||0)+1}});
  vm.runInContext(read('classroom-client.js')+'\n'+read('template-shell.html').match(/function go\(next\)\{[^\n]+\}/)[0],context);return context;
}
function navigationTests(){
  const student=clientFixture('?room=ABCDEF');student.state={name:'수업',openPages:[1,4],canManage:true};vm.runInContext('applyClassroomState(state)',student);
  assert.equal(vm.runInContext('classroom.isTeacher',student),false);assert.equal(vm.runInContext('classroomNeighbor(1)',student),3);assert.equal(vm.runInContext('go(2)',student),false);assert.equal(vm.runInContext('stepPage(1)',student),true);assert.equal(student.index,3);
  student.state.openPages=[1];vm.runInContext('applyClassroomState(state)',student);assert.equal(student.index,0);
  let disposed=0;student.$('slide-content').activity={dispose(){disposed++}};
  student.state.openPages=[];vm.runInContext('applyClassroomState(state)',student);assert.equal(vm.runInContext('classroom.waiting',student),true);assert.equal(student.$('slide-content').cleared,true);assert.equal(disposed,1);assert.equal(student.$('classroom-lock-controls').hidden,true);assert.equal(student.$('page-number').disabled,true);assert.equal(vm.runInContext('go(1)',student),false);
  vm.runInContext('applyClassroomState(state)',student);assert.equal(disposed,1);
  student.state.openPages=[4];vm.runInContext('applyClassroomState(state)',student);assert.equal(student.index,3);assert.equal(vm.runInContext('classroom.waiting',student),false);
  const spoof=clientFixture('?room=ABCDEF&role=teacher');spoof.state={name:'수업',openPages:[1],canManage:false};vm.runInContext('applyClassroomState(state)',spoof);assert.equal(spoof.redirect,'/classes?teach=ABCDEF');assert.equal(vm.runInContext('go(15)',spoof),false);
  const teacher=clientFixture('?room=ABCDEF&role=teacher');teacher.state={name:'수업',openPages:[1],canManage:true};vm.runInContext('applyClassroomState(state)',teacher);assert.equal(vm.runInContext('go(15)',teacher),true);
  teacher.state.openPages=[];vm.runInContext('applyClassroomState(state)',teacher);assert.equal(vm.runInContext('classroom.waiting',teacher),false);assert.equal(teacher.$('classroom-lock-controls').hidden,false);assert.equal(teacher.$('classroom-lock-all').disabled,true);assert.equal(vm.runInContext('go(4)',teacher),true);
  assert.equal(teacher.$('classroom-open-all').disabled,false);teacher.state.openPages=slides.map((_,index)=>index+1);vm.runInContext('applyClassroomState(state)',teacher);assert.equal(teacher.$('classroom-open-all').disabled,true);
}
async function realtimeClientTests(){
  function fixture(teacher=false){
    const context=clientFixture('?room=ABCDEF'+(teacher?'&role=teacher':'')),timers=new Map(),sockets=[],events={},visibility={};let nextTimer=1;
    Object.assign(context,{URL,AbortSignal,location:{search:'?room=ABCDEF',href:'https://lesson.test/lesson?room=ABCDEF',protocol:'https:',replace(url){context.redirect=url}},window:{addEventListener(name,callback){events[name]=callback}},navigator:{clipboard:{writeText:async()=>{}}},setTimeout(callback,delay){const id=nextTimer++;timers.set(id,{callback,delay});return id},clearTimeout(id){timers.delete(id)}});
    context.document.addEventListener=(name,callback)=>visibility[name]=callback;
    context.serverState={code:'ABCDEF',name:'실시간 수업',openPages:[1],revision:1,canManage:teacher,events:true};
    context.reads=0;context.fetch=async(url,options={})=>{if(options.method==='PATCH')return context.patchResponse;context.reads++;return {ok:true,json:async()=>structuredClone(context.serverState)}};
    context.WebSocket=class{
      constructor(){this.readyState=0;sockets.push(this)}
      open(){this.readyState=1;this.onopen?.()}
      message(data){this.onmessage?.({data:JSON.stringify(data)})}
      close(){if(this.readyState===3)return;this.readyState=3;this.onclose?.()}
    };
    return {context,timers,sockets,events,visibility};
  }
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  const student=fixture(),c=student.context;
  await vm.runInContext('connectClassroom()',c);assert.equal(student.sockets.length,1);
  student.sockets[0].open();await tick();assert.equal(c.reads,2,'Opening the socket must reconcile with D1');
  assert.ok([...student.timers.values()].some(timer=>timer.delay>=30000));
  let disposed=0;c.$('slide-content').activity={dispose(){disposed++}};
  c.serverState={...c.serverState,openPages:[],revision:2};student.sockets[0].message(c.serverState);
  assert.equal(vm.runInContext('classroom.waiting',c),true);assert.equal(disposed,1);assert.equal(c.$('slide-content').cleared,true);
  c.serverState={...c.serverState,openPages:[5],revision:3};student.sockets[0].close();await tick();
  assert.equal(c.index,4,'HTTP fallback must work while waiting to reconnect');assert.equal(student.sockets.length,1,'Polling must respect reconnect backoff');
  const retry=[...student.timers].find(([,timer])=>timer.delay>=1000&&timer.delay<1500);assert.ok(retry);student.timers.delete(retry[0]);retry[1].callback();assert.equal(student.sockets.length,2);
  student.sockets[1].open();await tick();student.sockets[1].message({...c.serverState,openPages:[1],revision:1});assert.equal(c.index,4,'A delayed snapshot must not reopen an old page');
  student.sockets[1].close();await tick();student.events.pagehide();assert.equal(student.timers.size,0);student.events.pageshow({persisted:true});await tick();assert.equal(student.sockets.length,3,'A restored page must reconnect');
  student.sockets[2].open();await tick();student.sockets[2].message({code:'ABCDEF',canManage:false,deleted:true});
  student.sockets[2].message({...c.serverState,revision:99});assert.equal(vm.runInContext('classroom.unavailable&&classroom.waiting',c),true,'Late frames must not restore a deleted room');assert.equal(student.timers.size,0);
  const teacher=fixture(true),t=teacher.context;await vm.runInContext('connectClassroom()',t);teacher.sockets[0].open();await tick();
  let finishPatch;t.patchResponse=new Promise(resolve=>finishPatch=resolve);
  const mutation=vm.runInContext('changeClassroomPages({page:5,open:true})',t);
  teacher.sockets[0].message({...t.serverState,openPages:[7],revision:3});
  finishPatch({ok:true,json:async()=>({...t.serverState,openPages:[5],revision:2})});await mutation;
  assert.equal(vm.runInContext('classroom.revision',t),3);assert.deepEqual(Array.from(vm.runInContext('classroom.openPages',t)),[7],'A busy teacher must apply the newest queued broadcast');
  teacher.events.pagehide();
}
(async()=>{await apiTests();storageTests();navigationTests();await realtimeClientTests();console.log(JSON.stringify({ok:true,passwordRequired:true,authenticatedListRequired:true,authenticatedDeletion:true,deletedCodeCannotJoin:true,deletionSurvivesRestart:true,otherRoomsPreserved:true,httpOnlyTeacherSession:true,newestFirst:true,roomsAndLocksSurviveRestart:true,independentPageLocks:true,atomicLockAll:true,lockAllSurvivesRestart:true,unauthorizedChangesRejected:true,teacherRoleVerifiedByServer:true,studentSkipsLockedPages:true,allLockedWaitingState:true,waitingDisposesAndRemovesSlide:true,teacherCanBrowseWhileAllLocked:true,studentProgressIsolatedPerRoom:true,realtimeOpenReconcilesState:true,reconnectBackoffAndPollingFallback:true,bfcacheReconnect:true,lateDeletionFramesIgnored:true,busyTeacherUsesNewestBroadcast:true,paidCalls:0}))})().catch(error=>{console.error(error);process.exitCode=1});
