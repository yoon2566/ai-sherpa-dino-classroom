import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {performance} from 'node:perf_hooks';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';

const base='https://ai-sherpa-dino-classroom.yoon2566.workers.dev',password=process.env.CLASSROOM_TEST_PASSWORD;
if(!password)throw Error('CLASSROOM_TEST_PASSWORD 환경변수가 필요합니다.');
const count=Number(process.argv.find(value=>value.startsWith('--students='))?.split('=')[1]||20);
if(!Number.isInteger(count)||count<1||count>50)throw Error('수업당 1~50명 범위로 실행해 주세요.');
const tag=randomUUID().slice(0,8),folder=path.join(path.dirname(fileURLToPath(import.meta.url)),'.feedback-qa','realtime-'+tag);fs.mkdirSync(folder,{recursive:true});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const rooms=[],cookies=[],clients=[],requests=[],latencies=[],issues=[],checks={};
const result={tag,base,roomCount:4,studentsPerRoom:count,logicalStudents:4*count,durationSeconds:90,startedAt:new Date().toISOString(),checks,issues};
let baseline=[],ending=false,progressTimer;
const percentile=(items,p)=>items.length?Math.round([...items].sort((a,b)=>a-b)[Math.min(items.length-1,Math.floor(items.length*p))]):null;
const stats=items=>({count:items.length,p50Ms:percentile(items,.5),p95Ms:percentile(items,.95),maxMs:items.length?Math.round(Math.max(...items)):null});
async function api(route,{method='GET',input,cookie='',kind='control'}={}){
  const before=performance.now(),record={route,method,kind,status:0};
  try{const headers={};if(cookie)headers.Cookie=cookie;if(method!=='GET'){headers.Origin=base;headers['Content-Type']='application/json'}const response=await fetch(base+route,{method,headers,signal:AbortSignal.timeout(8000),...(input?{body:JSON.stringify(input)}:{})});record.status=response.status;const data=await response.json();return {status:response.status,data,cookie:response.headers.get('Set-Cookie')}}catch(error){record.error=error.name;throw error}finally{record.ms=performance.now()-before;requests.push(record)}
}
const route=index=>'/api/classroom/'+rooms[index].code;
async function until(test,timeout=8000){const end=performance.now()+timeout;while(performance.now()<end){if(test())return;await sleep(20)}throw Error('동시 상태 전달 대기 시간 초과')}
class Student{
  constructor(classroom,index){this.classroom=classroom;this.index=index;this.state=null;this.history=[];this.expectedClose=false;this.deleted=false;this.messages=0;this.connections=0}
  accept(data){
    assert.equal(data.code,rooms[this.classroom].code,'Cross-classroom state');assert.equal(data.canManage,false,'Student received teacher permission');
    this.messages++;
    if(data.deleted){this.deleted=true;return}
    assert.equal(data.name,rooms[this.classroom].name,'Cross-classroom name');assert.ok(Array.isArray(data.openPages));
    if(this.state&&data.revision<this.state.revision)return;
    this.state=data;this.history.push({revision:data.revision,at:performance.now()});
  }
  async connect(){
    this.expectedClose=false;this.connections++;this.ws=new WebSocket(base.replace('https:','wss:')+route(this.classroom)+'/events');
    this.ws.addEventListener('message',event=>{if(event.data==='pong')return;try{this.accept(JSON.parse(event.data))}catch(error){issues.push({phase:'socket-state',classroom:this.classroom,student:this.index,error:error.message})}});
    this.ws.addEventListener('error',()=>{if(!ending&&!this.expectedClose)issues.push({phase:'socket-error',classroom:this.classroom,student:this.index})});
    this.ws.addEventListener('close',event=>{if(!ending&&!this.expectedClose&&!this.deleted)issues.push({phase:'unexpected-close',classroom:this.classroom,student:this.index,code:event.code})});
    const prior=this.history.length;await until(()=>this.history.length>prior,15000);
  }
  async close(){this.expectedClose=true;if(this.ws.readyState===3)return;const done=new Promise(resolve=>this.ws.addEventListener('close',resolve,{once:true}));this.ws.close(1000,'Verification reconnect');await Promise.race([done,sleep(2000)])}
}
async function read(index){const response=await api(route(index));assert.equal(response.status,200);return response.data}
async function change(index,input){
  const started=performance.now(),response=await api(route(index),{method:'PATCH',input,cookie:cookies[index]});assert.equal(response.status,200);
  const group=clients.filter(client=>client.classroom===index);
  await until(()=>group.every(client=>client.state?.revision>=response.data.revision));
  for(const client of group){assert.deepEqual(client.state.openPages,response.data.openPages);const event=client.history.find(frame=>frame.revision>=response.data.revision&&frame.at>=started);assert.ok(event);latencies.push(event.at-started)}
  return response.data;
}
try{
  const health=await api('/api/health');assert.equal(health.data.realtime,true);
  const login=await Promise.all(Array.from({length:4},()=>api('/api/classroom/login',{method:'POST',kind:'login',input:{password}})));
  login.forEach(value=>{assert.equal(value.status,200);cookies.push(value.cookie.split(';')[0])});assert.equal(new Set(cookies).size,4);checks.fourIndependentTeacherSessions=true;
  baseline=(await api('/api/classroom',{cookie:cookies[0]})).data.rooms;
  for(let index=0;index<4;index++){const created=await api('/api/classroom',{method:'POST',cookie:cookies[index],input:{name:'[실시간검증 '+tag+'] '+String.fromCharCode(65+index)+'반'}});assert.equal(created.status,201);rooms.push(created.data);fs.writeFileSync(path.join(folder,'created-rooms.json'),JSON.stringify(rooms.map(({code,name})=>({code,name})),null,2))}
  result.createdRooms=rooms.map(({code,name})=>({code,name}));
  const started=performance.now();
  await Promise.all(rooms.flatMap((_,classroom)=>Array.from({length:count},(_,index)=>(async()=>{const initial=await api(route(classroom),{kind:'initial-student-read'});assert.equal(initial.status,200);const student=new Student(classroom,index);clients.push(student);await student.connect();assert.deepEqual(student.state.openPages,initial.data.openPages)})())));
  result.connectionSetup=stats(clients.map(student=>student.history[0].at-started));checks.allStudentsConnected=true;
  console.log(JSON.stringify({phase:'connected',tag,students:clients.length,rooms:result.createdRooms,connectionSetup:result.connectionSetup}));
  const activeStart=performance.now(),deadline=activeStart+90000;
  progressTimer=setInterval(()=>console.log(JSON.stringify({phase:'realtime',elapsedSeconds:Math.round((performance.now()-activeStart)/1000),connected:clients.filter(student=>student.ws.readyState===1).length,frames:clients.reduce((sum,student)=>sum+student.messages,0),issues:issues.length,updateLatency:stats(latencies)})),15000);
  const heartbeats=(async()=>{for(const delay of [30000,30000]){await sleep(delay);await Promise.all(clients.map(async student=>{const response=await api(route(student.classroom),{kind:'student-heartbeat'});assert.equal(response.status,200);student.accept(response.data)}))}})();
  await change(0,{lockAll:true});assert.ok(clients.filter(student=>student.classroom!==0).every(student=>JSON.stringify(student.state.openPages)==='[1]'));checks.lockAllIsolation=true;
  await change(0,{page:5,open:true});assert.ok(clients.filter(student=>student.classroom===0).every(student=>JSON.stringify(student.state.openPages)==='[5]'));checks.singlePageReopen=true;
  for(let round=0;round<6;round++){await Promise.all(rooms.map((_,index)=>change(index,round%2?{page:index+2,open:true}:{lockAll:true})));await sleep(1200)}
  const reconnecting=clients.filter(student=>student.index<2);await Promise.all(reconnecting.map(student=>student.close()));await Promise.all(reconnecting.map(student=>student.connect()));
  const snapshots=await Promise.all(rooms.map((_,index)=>read(index)));reconnecting.forEach(student=>assert.deepEqual(student.state.openPages,snapshots[student.classroom].openPages));checks.reconnectedStudentsCatchUp=true;result.reconnections=reconnecting.length;
  await sleep(16000);
  for(let round=0;round<6;round++){await Promise.all(rooms.map((_,index)=>change(index,round%2?{page:index+6,open:true}:{lockAll:true})));await sleep(1200)}
  checks.hibernatedConnectionsReceiveUpdates=true;checks.fourTeachersOperateConcurrently=true;
  const deniedSocket=new WebSocket(base.replace('https:','wss:')+route(0)+'/events');
  const deniedClose=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Read-only socket guard timed out')),8000);deniedSocket.addEventListener('close',event=>{clearTimeout(timer);resolve(event)},{once:true});deniedSocket.addEventListener('open',()=>deniedSocket.send('{"lockAll":true}'))});assert.equal((await deniedClose).code,1008);checks.studentCannotSendCommands=true;
  if(performance.now()<deadline)await sleep(deadline-performance.now());await heartbeats;
  result.activeSeconds=Math.round((performance.now()-activeStart)/1000);result.updatePropagation=stats(latencies);result.controlRequests=stats(requests.filter(record=>record.kind==='control').map(record=>record.ms));result.studentHttpReads=requests.filter(record=>['student-heartbeat','initial-student-read'].includes(record.kind)).length;
  const remainingBefore=clients.filter(student=>student.classroom!==3).map(student=>({student,revision:student.state.revision}));
  const deleted=await api(route(3),{method:'DELETE',cookie:cookies[3]});assert.equal(deleted.status,200);await until(()=>clients.filter(student=>student.classroom===3).every(student=>student.deleted));remainingBefore.forEach(({student,revision})=>assert.equal(student.state.revision,revision));checks.deleteOnlyEndsItsClassroom=true;
  const after=(await api('/api/classroom',{cookie:cookies[0]})).data.rooms;checks.existingClassroomsUnchanged=baseline.every(room=>JSON.stringify(after.find(value=>value.code===room.code))===JSON.stringify(room));assert.ok(checks.existingClassroomsUnchanged);
  result.receivedFrames=clients.reduce((sum,student)=>sum+student.messages,0);result.transportFailures=requests.filter(record=>record.error||record.status>=500);checks.noCrossClassroomMixing=!issues.some(issue=>issue.phase==='socket-state');checks.noUnexpectedDisconnections=!issues.some(issue=>['socket-error','unexpected-close'].includes(issue.phase));
}catch(error){issues.push({phase:'verification',error:error.message})}finally{
  ending=true;clearInterval(progressTimer);await Promise.allSettled(clients.map(student=>student.close()));result.cleanup=[];
  for(let index=0;index<rooms.length;index++){try{const deleted=await api(route(index),{method:'DELETE',cookie:cookies[index]});const state=await api(route(index),{kind:'expected-deleted'});result.cleanup.push({code:rooms[index].code,deleted:[200,404].includes(deleted.status),joinRejected:state.status===404})}catch(error){result.cleanup.push({code:rooms[index].code,error:error.message})}}
  result.ok=issues.length===0&&result.cleanup.every(value=>value.deleted&&value.joinRejected);result.completedAt=new Date().toISOString();fs.writeFileSync(path.join(folder,'results.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({phase:'complete',report:path.join(folder,'results.json'),...result}));if(!result.ok)process.exitCode=1;
}
