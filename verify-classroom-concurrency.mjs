import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {performance} from 'node:perf_hooks';
import {randomUUID,createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const base='https://ai-sherpa-dino-classroom.yoon2566.workers.dev';
const option=(name,fallback)=>Number(process.argv.find(value=>value.startsWith('--'+name+'='))?.split('=')[1]||fallback);
const studentsPerRoom=option('students',30),durationSeconds=option('seconds',90),roomCount=4;
const withAI=process.argv.includes('--ai'),password=process.env.CLASSROOM_TEST_PASSWORD;
if(!password)throw Error('CLASSROOM_TEST_PASSWORD 환경변수가 필요합니다.');
if(!Number.isInteger(studentsPerRoom)||studentsPerRoom<1||studentsPerRoom>50||durationSeconds<30||durationSeconds>180)throw Error('수업당 1~50명, 30~180초로 제한된 검사입니다.');
const root=path.dirname(fileURLToPath(import.meta.url)),tag=randomUUID().slice(0,8),folder=path.join(root,'.feedback-qa','concurrency-'+tag);
fs.mkdirSync(folder,{recursive:true});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const records=[],created=[],cookies=[],pollResults=[],issues=[],checks={};
const result={tag,base,roomCount,studentsPerRoom,logicalStudents:roomCount*studentsPerRoom,durationSeconds,withAI,startedAt:new Date().toISOString(),checks,issues};
const percentile=(values,p)=>values.length?Math.round([...values].sort((a,b)=>a-b)[Math.min(values.length-1,Math.floor(values.length*p))]):null;
function summary(group){return {requests:group.length,failures:group.filter(row=>!row.ok).length,p50Ms:percentile(group.map(row=>row.ms),.5),p95Ms:percentile(group.map(row=>row.ms),.95),maxMs:group.length?Math.round(Math.max(...group.map(row=>row.ms))):null}}
async function api(route,{method='GET',input,cookie='',kind='control',timeout=8000}={}){
  const started=performance.now(),record={kind,method,route,status:0,ok:false};
  try{
    const headers={};if(cookie)headers.Cookie=cookie;if(method!=='GET'){headers.Origin=base;headers['Content-Type']='application/json'}
    const response=await fetch(base+route,{method,headers,cache:'no-store',signal:AbortSignal.timeout(timeout),...(input?{body:JSON.stringify(input)}:{})});
    record.status=response.status;record.ok=response.ok;const data=await response.json();
    return {status:response.status,data,cookie:response.headers.get('Set-Cookie'),record};
  }catch(error){record.error=error.name;throw error}finally{record.ms=performance.now()-started;records.push(record)}
}
const route=room=>'/api/classroom/'+room.code;
async function read(room){const response=await api(route(room));assert.equal(response.status,200);return response.data}
async function change(index,input){const response=await api(route(created[index]),{method:'PATCH',input,cookie:cookies[index]});assert.equal(response.status,200);return response.data}
async function aiFlow(index){
  const marker='Concurrent-'+tag+'-'+String.fromCharCode(65+index),started=performance.now();
  try{
    const converted=await api('/api/prompt',{method:'POST',kind:'ai-prompt',timeout:50000,input:{mode:'rules',items:[{id:'0',text:'스페이스바를 누르면 공룡이 점프한다.',context:'점프 조작'}]}});
    assert.equal(converted.status,200);assert.ok(converted.data.items?.[0]?.request);
    const requestStarted=performance.now(),response=await fetch(base+'/api/game',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({prompt:'동시 수업 연결 확인용 작은 공룡 점프 게임을 단일 HTML로 만들어 줘. HTML title과 화면 제목에 '+marker+'를 정확히 넣어 줘. '+converted.data.items[0].request+' 시작·다시 시작 버튼과 점수를 넣고 외부 이미지·라이브러리 없이 60줄 이하로 간단하게 작성해 줘.'}),signal:AbortSignal.timeout(90000)});
    assert.equal(response.status,200);const stream=await response.text();let content='',finish='',firstTokenMs=null;
    for(const line of stream.split(/\r?\n/)){if(!line.startsWith('data:'))continue;const raw=line.slice(5).trim();if(!raw||raw==='[DONE]')continue;let data;try{data=JSON.parse(raw)}catch{continue}if(data.error)throw Error('AI stream error');const text=data.choices?.[0]?.delta?.content||'';if(text&&firstTokenMs===null)firstTokenMs=performance.now()-requestStarted;content+=text;finish=data.choices?.[0]?.finish_reason||finish}
    const blocks=[...content.matchAll(/```(?:html)?\s*\n([\s\S]*?)```/gi)];const html=blocks.map(match=>match[1]).find(value=>/<html[\s>]/i.test(value)&&/<\/html\s*>/i.test(value))||content.trim();
    assert.match(html,/<html[\s>]/i);assert.match(html,/<\/html\s*>/i);assert.ok(html.includes(marker));for(let other=0;other<roomCount;other++)if(other!==index)assert.ok(!html.includes('Concurrent-'+tag+'-'+String.fromCharCode(65+other)));
    for(const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))new Function(script[1]);
    fs.writeFileSync(path.join(folder,'ai-'+index+'.html'),html);return {index,ok:true,marker,ms:Math.round(performance.now()-started),bytes:Buffer.byteLength(html),finish,sha256:createHash('sha256').update(html).digest('hex')};
  }catch(error){return {index,ok:false,ms:Math.round(performance.now()-started),error:error.message}}
}
let baseline=[],progressTimer;
try{
  const teachers=await Promise.all(Array.from({length:roomCount},()=>api('/api/classroom/login',{method:'POST',kind:'teacher-login',input:{password}})));
  teachers.forEach(value=>{assert.equal(value.status,200);cookies.push(value.cookie.split(';')[0])});checks.fourIndependentTeacherSessions=true;
  const list=await api('/api/classroom',{cookie:cookies[0]});assert.equal(list.status,200);baseline=list.data.rooms;
  for(let index=0;index<roomCount;index++){
    const response=await api('/api/classroom',{method:'POST',cookie:cookies[index],input:{name:'[동시검증 '+tag+'] '+String.fromCharCode(65+index)+'반'}});assert.equal(response.status,201);created.push(response.data);
    fs.writeFileSync(path.join(folder,'created-rooms.json'),JSON.stringify(created.map(({code,name})=>({code,name})),null,2));
  }
  assert.equal(new Set(created.map(room=>room.code)).size,roomCount);checks.uniqueClassroomCodes=true;result.createdRooms=created.map(({code,name})=>({code,name}));
  await Promise.all(created.map((_,index)=>change(index,{page:5+index*2,open:true})));
  const initial=await Promise.all(created.map(read));initial.forEach((room,index)=>assert.deepEqual(room.openPages,[1,5+index*2]));
  await change(0,{lockAll:true});const isolated=await Promise.all(created.map(read));assert.deepEqual(isolated[0].openPages,[]);for(let index=1;index<roomCount;index++)assert.deepEqual(isolated[index],initial[index]);checks.lockAllAffectsOnlyItsClassroom=true;
  await change(0,{page:5,open:true});
  await Promise.all(created.map((_,index)=>change(index,{lockAll:true})));
  await Promise.all(created.flatMap((_,index)=>[1,3,5,7].map(page=>change(index,{page,open:true}))));
  (await Promise.all(created.map(read))).forEach(room=>assert.deepEqual(room.openPages,[1,3,5,7]));checks.concurrentPageChangesRetainAllWrites=true;
  const denied=await api(route(created[0]),{method:'PATCH',kind:'expected-denial',input:{lockAll:true}});assert.equal(denied.status,403);checks.studentCannotChangeLocks=true;
  console.log(JSON.stringify({phase:'ready',tag,createdRooms:result.createdRooms,logicalStudents:result.logicalStudents,durationSeconds}));
  const loadStart=performance.now(),deadline=loadStart+durationSeconds*1000;
  progressTimer=setInterval(()=>console.log(JSON.stringify({phase:'polling',elapsedSeconds:Math.round((performance.now()-loadStart)/1000),...summary(pollResults)})),15000);
  const students=created.flatMap((room,index)=>Array.from({length:studentsPerRoom},(_,student)=>(async()=>{
    let previousRevision=0;
    while(performance.now()<deadline){
      try{const response=await api(route(room),{kind:'student-poll',timeout:5000});if(response.status!==200)throw Error('HTTP '+response.status);const data=response.data;assert.equal(data.code,room.code);assert.equal(data.name,room.name);assert.equal(data.canManage,false);assert.equal(data.totalPages,16);assert.ok(Array.isArray(data.openPages)&&data.openPages.every(page=>Number.isInteger(page)&&page>=1&&page<=16));assert.ok(data.revision>=previousRevision);previousRevision=data.revision;pollResults.push({...response.record,classroom:index,student,valid:true})}catch(error){const record=records.at(-1);pollResults.push({...record,ok:false,classroom:index,student,valid:false,error:error.message});issues.push({phase:'student-poll',classroom:index,student,error:error.message})}
      if(performance.now()<deadline)await sleep(1500);
    }
  })()));
  const controls=(async()=>{
    for(let round=0;round<12;round++){
      const states=await Promise.all(created.map((_,index)=>change(index,round%3===0?{lockAll:true}:{page:2+index,open:round%3===1})));
      const after=await Promise.all(created.map(read));for(let index=0;index<roomCount;index++)assert.deepEqual(after[index].openPages,states[index].openPages);
      await sleep(1800);
    }
    checks.fourTeachersOperateWhileStudentsPoll=true;
  })();
  const aiTask=withAI?(async()=>{await sleep(10000);return await Promise.all(Array.from({length:roomCount},(_,index)=>aiFlow(index)))})():Promise.resolve([]);
  const outcomes=await Promise.allSettled([Promise.all(students),controls,aiTask]);
  outcomes.forEach((value,index)=>{if(value.status==='rejected')issues.push({phase:['students','controls','ai'][index],error:value.reason.message})});
  result.ai=outcomes[2].status==='fulfilled'?outcomes[2].value:[];if(result.ai.some(value=>!value.ok))issues.push({phase:'ai',error:'One or more concurrent AI flows failed'});
  result.loadElapsedSeconds=Math.round((performance.now()-loadStart)/1000);result.studentPolling=summary(pollResults);result.perClassroom=created.map((room,index)=>({code:room.code,...summary(pollResults.filter(row=>row.classroom===index))}));result.controlRequests=summary(records.filter(row=>row.kind==='control'));result.teacherLogin=summary(records.filter(row=>row.kind==='teacher-login'));
  checks.noStudentPollingFailures=pollResults.every(row=>row.ok&&row.valid);checks.noCrossClassroomResponseMixing=!issues.some(issue=>issue.phase==='student-poll');
  const after=await api('/api/classroom',{cookie:cookies[0]});checks.existingClassroomsUnchanged=baseline.every(room=>JSON.stringify(after.data.rooms.find(value=>value.code===room.code))===JSON.stringify(room));if(!checks.existingClassroomsUnchanged)issues.push({phase:'baseline',error:'An existing classroom changed during the test; never overwritten'});
}catch(error){issues.push({phase:'setup-or-control',error:error.message})}finally{
  clearInterval(progressTimer);result.cleanup=[];
  for(let index=0;index<created.length;index++){
    try{const deleted=await api(route(created[index]),{method:'DELETE',cookie:cookies[index]});const check=await api(route(created[index]),{kind:'expected-deleted'});result.cleanup.push({code:created[index].code,deleted:deleted.status===200,joinRejected:check.status===404})}catch(error){result.cleanup.push({code:created[index].code,error:error.message})}
  }
  result.completedAt=new Date().toISOString();result.ok=issues.length===0&&result.cleanup.every(value=>value.deleted&&value.joinRejected);fs.writeFileSync(path.join(folder,'results.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({phase:'complete',report:path.join(folder,'results.json'),...result}));if(!result.ok)process.exitCode=1;
}
