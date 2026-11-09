const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),http=require('node:http');
const {createClassroomService,makePasswordHash}=require('./classroom-server.cjs');
const read=file=>fs.readFileSync(require('node:path').join(__dirname,file),'utf8');
class Element{
  constructor(cls='',text=''){this.className=cls;this.textContent=text;this.children=[];this.attrs={};this.events={};this.style={};this.isConnected=true;this.value='';this.maxLength=500;this.classList={add(){},toggle(){}}}
  append(...items){this.children.push(...items)}setAttribute(k,v){this.attrs[k]=v}
  addEventListener(k,v){(this.events[k]??=[]).push(v)}
  dispatchEvent(e){for(const handler of this.events[e.type]||[])handler(e)}
}
function speechFixture(supported=true,secure=true){
  const instances=[],timers=new Map();let timer=0;
  class Recognition{constructor(){instances.push(this)}start(){this.started=true;this.onstart?.()}stop(){this.stopped=true}abort(){this.aborted=true}}
  const context=vm.createContext({Map,Set,Event,window:{SpeechRecognition:supported?Recognition:undefined,isSecureContext:secure},document:{createElement:()=>new Element()},node:(cls,text)=>new Element(cls,text),setTimeout(fn){timers.set(++timer,fn);return timer},clearTimeout(id){timers.delete(id)}});
  vm.runInContext(read('speech-input.js')+'\n'+read('error-activity.js'),context);
  context.root=new Element();context.context={state:{customEntries:{},completed:true},key:'draft',job:{phase:'idle'}};context.commits=0;context.localStorage={setItem(){}};
  vm.runInContext('var speech=createFeedbackSpeech(root,()=>{});var input=document.createElement("textarea");bindErrorTextInput(input,context,0,()=>commits++);var field=speech.attach(input,"1번 오류");var input2=document.createElement("textarea");var field2=speech.attach(input2,"2번 오류")',context);
  return {context,instances,timers,input:context.input,button:context.field.children[1].children[0],status:context.field.children[1].children[1]};
}
function result(text,final){const item=[{transcript:text}];item.isFinal=final;return item}
function speechTests(){
  const f=speechFixture();f.input.value='기존 입력';f.button.onclick();const recognition=f.instances[0];assert.equal(recognition.lang,'ko-KR');assert.equal(f.input.readOnly,true);assert.equal(f.context.field2.children[1].children[0].disabled,true);
  recognition.onresult({resultIndex:0,results:[result('점프가',false)]});assert.equal(f.input.value,'기존 입력');assert.equal(f.context.commits,0);
  recognition.onresult({resultIndex:0,results:[result('점프가 느려요.',true)]});assert.equal(f.input.value,'기존 입력 점프가 느려요.');assert.equal(f.context.context.state.customEntries[0],f.input.value);assert.equal(f.context.context.state.completed,false);
  recognition.onresult({resultIndex:0,results:[result('점프가 느려요.',true)]});assert.equal(f.context.commits,1);
  recognition.onresult({resultIndex:1,results:[result('점프가 느려요.',true),result('높이 뛰게 해 주세요.',true)]});assert.equal(f.context.commits,2);assert.ok(f.input.value.endsWith('높이 뛰게 해 주세요.'));
  f.button.onclick();assert.equal(recognition.stopped,true);recognition.onend();assert.equal(f.input.readOnly,false);assert.equal(f.timers.size,0);
  f.input.value+=' 직접 수정';f.input.dispatchEvent(new Event('input'));assert.equal(f.context.context.state.customEntries[0],f.input.value);
  f.button.onclick();f.instances[1].onerror({error:'not-allowed'});assert.ok(f.status.textContent.includes('허용되지'));assert.ok(f.input.value.endsWith('직접 수정'));assert.equal(f.input.readOnly,false);
  f.button.onclick();f.instances[2].onerror({error:'network'});assert.ok(f.status.textContent.includes('연결이 끊겼'));
  f.button.onclick();f.input.value='가'.repeat(499);f.instances[3].onresult({resultIndex:0,results:[result('길이가 넘는 문장',true)]});assert.equal(f.input.value.length,500);assert.equal(f.instances[3].stopped,true);f.instances[3].onend();
  f.button.onclick();const late=f.instances[4],prior=f.input.value;vm.runInContext('speech.dispose()',f.context);assert.equal(late.aborted,true);late.onresult({resultIndex:0,results:[result('늦게 도착한 결과',true)]});assert.equal(f.input.value,prior);assert.equal(f.timers.size,0);
  for(const [supported,secure] of [[false,true],[true,false]]){const fallback=speechFixture(supported,secure);assert.equal(fallback.button.disabled,true);assert.notEqual(fallback.input.readOnly,true);fallback.input.value='직접 입력';fallback.input.dispatchEvent(new Event('input'));assert.equal(fallback.context.context.state.customEntries[0],'직접 입력')}
}
async function classroomTests(){
  let time=0;const slides=Array.from({length:16},(_,i)=>({id:String(i),title:'수업 '+(i+1)}));
  const service=createClassroomService({slides,now:()=>time,ttl:10000,passwordHash:makePasswordHash('local-test-password')});
  const server=http.createServer(async(req,res)=>{if(!await service.handle(req,res,new URL(req.url,'http://'+req.headers.host))){res.writeHead(404);res.end()}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
  const request=async(path,options)=>{const response=await fetch(base+path,options);return {status:response.status,data:await response.json()}};
  try{
    const config=await request('/api/classroom/config');assert.equal(config.data.slides.length,16);
    const created=await request('/api/classroom',{method:'POST',body:JSON.stringify({name:'로컬 검증 수업',password:'local-test-password'})});assert.equal(created.status,201);assert.equal(created.data.maxPage,1);
    const {code,teacherToken}=created.data,path='/api/classroom/'+code;
    const publicState=await request(path);assert.equal(publicState.data.teacherToken,undefined);assert.equal(publicState.data.token,undefined);
    const patch=(value,token=teacherToken,extra={})=>request(path,{method:'PATCH',headers:{Authorization:'Bearer '+token,...extra},body:JSON.stringify({maxPage:value})});
    assert.equal((await patch(7,'')).status,403);assert.equal((await patch(7,'0'.repeat(48))).status,403);
    assert.equal((await patch(7,teacherToken,{Origin:'https://other.example'})).status,403);
    for(const invalid of [0,17,2.5,'7',null])assert.equal((await patch(invalid)).status,400);
    assert.equal((await patch(7)).data.maxPage,7);assert.equal((await request(path)).data.maxPage,7);
    assert.equal((await patch(2)).data.maxPage,2);assert.equal((await patch(16)).data.maxPage,16);
    const other=await request('/api/classroom',{method:'POST',body:JSON.stringify({name:'두 번째 검증 수업',password:'local-test-password'})});assert.equal(other.data.maxPage,1);assert.notEqual(other.data.code,code);
    assert.equal((await request('/api/classroom/'+other.data.code,{method:'PATCH',headers:{Authorization:'Bearer '+teacherToken},body:'{"maxPage":7}'})).status,403);
    assert.equal((await request(path,{method:'PATCH',headers:{Authorization:'Bearer '+teacherToken},body:'not json'})).status,400);
    assert.equal((await request(path,{method:'PATCH',headers:{Authorization:'Bearer '+teacherToken},body:'x'.repeat(5000)})).status,413);
    time=10001;assert.equal((await request(path)).status,404);
  }finally{await new Promise(resolve=>server.close(resolve))}
}
function navigationTests(){
  const elements={};const context=vm.createContext({URLSearchParams,location:{search:'?room=ABCDEF'},document:{body:{classList:{add(){},toggle(){}}}},inLesson:true,index:0,deck:{slides:Array(16).fill({})},$:(id)=>elements[id]??=new Element(),render(){}});
  const go=read('template-shell.html').match(/function go\(next\)\{[^\n]+\}/)[0];
  vm.runInContext(read('classroom-client.js')+'\n'+go,context);
  assert.equal(vm.runInContext('go(1)',context),false);assert.equal(context.index,0);
  vm.runInContext('classroom.openPages=[1,2,3,4,5,6,7];classroom.maxPage=7',context);assert.equal(vm.runInContext('go(6)',context),true);assert.equal(context.index,6);
  assert.equal(vm.runInContext('go(15)',context),false);assert.equal(context.index,6);assert.equal(vm.runInContext('go(5)',context),true);
  vm.runInContext('classroom.room=null',context);assert.equal(vm.runInContext('go(15)',context),true);
}
async function controllerTests(){
  const elements={},calls=[];
  const context=vm.createContext({URL,AbortSignal,location:{href:'http://localhost:8877/teacher'},document:{getElementById:id=>elements[id]??=new Element(),createElement:()=>new Element()},sessionStorage:{getItem:()=>null,setItem(){}},fetch:async(url,options)=>{
    calls.push({url,options});let data;
    if(url.endsWith('/config'))data={slides:[{title:'표지'},{title:'목표'},{title:'설명'}]};
    else if(options.method==='POST')data={code:'ABCDEF',teacherToken:'private',maxPage:1,totalPages:3};
    else data={code:'ABCDEF',maxPage:JSON.parse(options.body).maxPage,totalPages:3};
    return {ok:true,json:async()=>data};
  }});
  vm.runInContext(read('classroom-controller.js'),context);await new Promise(resolve=>setImmediate(resolve));
  await elements.create.onclick();await elements.advance.onclick();assert.equal(elements.limit.value,2);
  assert.equal(elements['current-title'].textContent,'목표');assert.equal(elements['open-all'].attrs['aria-checked'],'true');
  await elements['open-all'].onclick();assert.equal(elements.limit.value,3);assert.equal(elements['open-all'].attrs['aria-checked'],'false');assert.equal(elements.advance.disabled,true);
  await elements['open-all'].onclick();assert.equal(elements.limit.value,2);assert.equal(elements['open-all'].attrs['aria-checked'],'true');
  await elements['back-limit'].onclick();assert.equal(elements.limit.value,1);assert.equal(elements['back-limit'].disabled,true);
  await elements.advance.onclick();assert.equal(elements.limit.value,2);
  elements.limit.value='1';await elements['set-limit'].onclick();assert.equal(JSON.parse(calls.at(-1).options.body).maxPage,1);assert.equal(elements.limit.value,1);
}
(async()=>{speechTests();navigationTests();await controllerTests();await classroomTests();console.log(JSON.stringify({ok:true,speech:{mockRecognition:true,korean:true,interimNotSubmitted:true,finalsSavedOnce:true,manualEditsSaved:true,permissionAndNetworkFallback:true,maxLength:true,lateResultsIgnored:true,noAutoApply:true},classroom:{httpApi:true,teacherAuthorization:true,roomIsolation:true,pageRangeValidation:true,openAndRelock:true,controllerKeepsSelectedLimit:true,expiredRoomsRejected:true,centralNavigationGuard:true},paidCalls:0}))})().catch(error=>{console.error(error);process.exitCode=1});
