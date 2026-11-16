// Teacher permission is confirmed by the server. Students can only visit open pages.
const classroomParams=new URLSearchParams(location.search);
const classroom={room:classroomParams.get('room')?.toUpperCase()||null,teacherRequested:classroomParams.get('role')==='teacher',isTeacher:false,screenLocked:false,openPages:[1],maxPage:1,revision:0,connected:false,message:'',loaded:false,busy:false,waiting:false,name:'',events:false,unavailable:false};
let pendingClassroomState=null;
if(classroom.room)document.body.classList.add('with-classroom');
let classroomScreenLockTimer;
function updateClassroomScreenLock(){
  const overlay=$('classroom-screen-overlay');if(!overlay)return;
  const locked=Boolean(classroom.room&&!classroom.isTeacher&&classroom.screenLocked);
  clearTimeout(classroomScreenLockTimer);
  if(locked){
    if(!overlay.open){document.activeElement?.blur?.();overlay.showModal();overlay.focus({preventScroll:true})}
    requestAnimationFrame(()=>{if(classroom.screenLocked&&!classroom.isTeacher)overlay.classList.add('is-visible')});
  }else if(overlay.open){
    overlay.classList.remove('is-visible');
    classroomScreenLockTimer=setTimeout(()=>{if(!classroom.screenLocked||classroom.isTeacher)overlay.close()},200);
  }
}
for(const type of ['keydown','keyup','keypress'])document.addEventListener(type,event=>{if($('classroom-screen-overlay')&&classroom.room&&!classroom.isTeacher&&(classroom.screenLocked||!classroom.loaded)){event.preventDefault();event.stopPropagation()}},true);
document.addEventListener('cancel',event=>{if(event.target?.id==='classroom-screen-overlay'&&(classroom.screenLocked||!classroom.loaded))event.preventDefault()},true);
document.addEventListener('focusin',event=>{const overlay=$('classroom-screen-overlay');if(overlay?.open&&(classroom.screenLocked||!classroom.loaded)&&event.target!==overlay)overlay.focus({preventScroll:true})},true);
window.addEventListener('blur',()=>{const overlay=$('classroom-screen-overlay');if(overlay?.open&&(classroom.screenLocked||!classroom.loaded))setTimeout(()=>{if(document.activeElement?.tagName==='IFRAME')overlay.focus({preventScroll:true})},0)});
function canVisitPage(next){return !classroom.room||classroom.isTeacher||classroom.openPages.includes(next+1)}
function classroomNeighbor(direction){
  if(!classroom.room||classroom.isTeacher)return index+direction;
  const pages=classroom.openPages.map(page=>page-1).filter(page=>direction>0?page>index:page<index).sort((a,b)=>direction>0?a-b:b-a);return pages[0]??-1;
}
function stepPage(direction){const next=classroomNeighbor(direction);if(next<0||next>=deck.slides.length){if(classroom.room)showClassroomBrake();return false}return go(next)}
function edgePage(last){const pages=classroom.room&&!classroom.isTeacher?classroom.openPages:deck.slides.map((_,i)=>i+1);if(!pages.length)return;go((last?pages.at(-1):pages[0])-1)}
function updateClassroomNavigation(){
  const banner=$('classroom-banner');if(!banner)return;
  $('classroom-header').hidden=!classroom.room;
  $('classroom-lock-controls').hidden=!classroom.room||!classroom.isTeacher;
  document.body.classList.toggle('classroom-teacher',Boolean(classroom.room&&classroom.isTeacher));
  if(!classroom.room)return;
  banner.hidden=false;banner.textContent=classroom.message||(classroom.connected?(classroom.name+' · 열린 페이지 '+classroom.openPages.length+'/'+deck.slides.length):'수업 연결 중…');
  banner.classList.toggle('is-waiting',!classroom.connected);
  $('classroom-role').textContent=classroom.isTeacher?'선생님':'학생';
  $('classroom-back').href=classroom.teacherRequested?'/classes':'/';$('classroom-back').textContent=classroom.teacherRequested?(classroom.isTeacher?'← 수업 목록':'← 다시 로그인'):'← 홈으로';
  $('classroom-code').textContent='코드 '+classroom.room;
  const next=classroomNeighbor(1),previous=classroomNeighbor(-1);
  $('next').disabled=next<0||next>=deck.slides.length;$('previous').disabled=previous<0||previous>=deck.slides.length;
  $('slide-next').disabled=$('next').disabled;$('cover-start').disabled=$('next').disabled;
  $('page-number').max=deck.slides.length;$('page-number').disabled=classroom.waiting;
  const lock=$('classroom-page-lock'),open=classroom.openPages.includes(index+1);lock.hidden=!classroom.isTeacher;
  lock.textContent=open?'이 페이지 숨기기':'이 페이지 보이기';lock.disabled=classroom.busy;
  lock.setAttribute('aria-pressed',String(open));lock.setAttribute('aria-label',(index+1)+'쪽 '+(open?'열림 · 눌러 잠그기':'잠김 · 눌러 열기'));
  lock.title=open?'이 페이지를 학생에게 숨깁니다':'이 페이지를 학생에게 엽니다';
  $('classroom-lock-all').disabled=classroom.busy||!classroom.openPages.length;
  $('classroom-open-all').disabled=classroom.busy||classroom.openPages.length===deck.slides.length;
  const screenButton=$('classroom-screen-lock');if(screenButton){screenButton.disabled=classroom.busy;screenButton.textContent=classroom.screenLocked?'전체 화면 해제':'전체 화면 잠금';screenButton.classList.toggle('is-locked',classroom.screenLocked);screenButton.setAttribute('aria-pressed',String(classroom.screenLocked));$('classroom-screen-status').textContent='현재 페이지는 학생에게 '+(open?'보이며':'숨겨져 있으며')+', 전체 화면은 '+(classroom.screenLocked?'잠겨 있습니다':'해제되어 있습니다')}
  const waitingPanel=$('classroom-waiting');
  if(classroom.waiting&&!classroom.unavailable&&typeof document.createElement==='function'){
    waitingPanel.replaceChildren();const title=document.createElement('strong');title.textContent=(index+1)+'쪽은 잠겨 있어요';const help=document.createElement('span');help.textContent=classroom.openPages.length?'선생님을 기다리거나 열린 페이지를 골라 주세요.':'선생님이 페이지를 열면 이어서 할 수 있어요.';const choices=document.createElement('div');choices.className='open-page-choices';
    for(const page of classroom.openPages){const b=document.createElement('button');b.type='button';b.textContent=page+'쪽으로 이동';b.onclick=()=>{classroom.waiting=false;go(page-1);updateClassroomNavigation()};choices.append(b)}waitingPanel.append(title,help,choices)
  }
  $('classroom-waiting').hidden=!classroom.waiting;document.body.classList.toggle('classroom-waiting',classroom.waiting);
  for(const button of [$('next'),$('slide-next'),$('cover-start')])button.title=button.disabled?'선생님이 다음 페이지를 열면 이동할 수 있어요':'';
}
function showClassroomBrake(){classroom.message='아직 잠긴 페이지예요. 선생님이 열어 주시면 이동할 수 있어요.';$('page-number').value=index+1;updateClassroomNavigation()}
function suspendClassroomSlide(){
  const content=$('slide-content');content.querySelector('.error-stage,.quiz-stage,.sharing-stage')?.dispose?.();content.replaceChildren();
}
function classroomUnavailable(){suspendClassroomSlide();pendingClassroomState=null;classroom.unavailable=true;classroom.connected=false;classroom.isTeacher=false;classroom.openPages=[];classroom.waiting=true;classroom.message='삭제되었거나 찾을 수 없는 수업이에요. 참여 코드를 확인해 주세요.';updateClassroomNavigation()}
function receiveClassroomState(data){
  if(classroom.unavailable)return;
  if(data.deleted){classroomUnavailable();return}
  if(classroom.busy){if(!pendingClassroomState||data.revision>=pendingClassroomState.revision)pendingClassroomState=data;return}
  applyClassroomState(data);
}
function applyClassroomState(data){
  if(classroom.unavailable)return;
  if(Number.isInteger(data.revision)&&data.revision<classroom.revision)return;
  if(!Array.isArray(data.openPages)||data.openPages.some(page=>!Number.isInteger(page)||page<1||page>deck.slides.length))throw Error('수업 정보를 확인하지 못했어요.');
  const wasWaiting=classroom.waiting,changed=JSON.stringify(classroom.openPages)!==JSON.stringify(data.openPages);
  classroom.openPages=[...new Set(data.openPages)].sort((a,b)=>a-b);classroom.maxPage=Math.max(0,...classroom.openPages);classroom.revision=data.revision||classroom.revision;classroom.name=data.name||'공룡게임 수업';
  classroom.isTeacher=classroom.teacherRequested&&data.canManage===true;classroom.connected=true;classroom.loaded=true;
  classroom.events=data.events===true;
  classroom.screenLocked=data.screenLocked===true;
  updateClassroomScreenLock();
  if(classroom.teacherRequested&&!classroom.isTeacher){classroom.message='선생님 로그인이 만료됐어요. 입력은 저장돼 있어요. 수업 목록에서 다시 로그인해 주세요.';classroom.waiting=true;updateClassroomNavigation();return}
  classroom.waiting=!classroom.isTeacher&&!canVisitPage(index);
  if(changed||classroom.message.startsWith('연결')||classroom.message.startsWith('수업'))classroom.message='';
  if(classroom.waiting&&!wasWaiting)suspendClassroomSlide();
  if(!classroom.isTeacher&&!classroom.waiting&&wasWaiting)render();
  updateClassroomNavigation();
}
async function changeClassroomPages(change){
  if(!classroom.isTeacher||classroom.busy)return;
  classroom.busy=true;classroom.message='';updateClassroomNavigation();
  try{
    const response=await fetch('/api/classroom/'+classroom.room,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(change),signal:AbortSignal.timeout(6000)}),data=await response.json();
    if(!response.ok)throw Error(data.error||'페이지 상태를 바꾸지 못했어요.');applyClassroomState(data);
  }catch(error){classroom.message=error.message}finally{classroom.busy=false;if(pendingClassroomState){const latest=pendingClassroomState;pendingClassroomState=null;applyClassroomState(latest)}updateClassroomNavigation()}
}
function toggleClassroomPage(){const page=index+1;return changeClassroomPages({page,open:!classroom.openPages.includes(page)})}
function lockAllClassroomPages(){if(classroom.openPages.length)return changeClassroomPages({lockAll:true})}
function openAllClassroomPages(){if(classroom.openPages.length<deck.slides.length)return changeClassroomPages({maxPage:deck.slides.length})}
async function connectClassroom(){
  if(!classroom.room)return;
  $('classroom-back').onclick=event=>{
    if(classroom.isTeacher||classroom.teacherRequested)return;
    event.preventDefault();
    const dialog=document.createElement('dialog');dialog.className='lesson-leave-dialog';dialog.setAttribute('aria-label','수업 나가기 확인');
    const text=document.createElement('p');text.textContent='홈으로 나갈까요? 저장된 게임과 보던 페이지는 다시 입장하면 이어서 할 수 있어요.';
    if(typeof lessonSaveFailures!=='undefined'&&lessonSaveFailures.size)text.textContent='이 컴퓨터에 저장되지 않은 내용이 있어요. 게시판에 올리거나 HTML을 내려받은 뒤 나가 주세요.';
    const stay=document.createElement('button');stay.type='button';stay.textContent='계속 수업하기';stay.onclick=()=>dialog.close();
    const leave=document.createElement('button');leave.type='button';leave.textContent='홈으로 나가기';leave.onclick=()=>{location.href='/'};
    dialog.append(text,stay,leave);dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();stay.focus();
  };
  $('classroom-page-lock').onclick=toggleClassroomPage;
  $('classroom-lock-all').onclick=lockAllClassroomPages;
  $('classroom-open-all').onclick=openAllClassroomPages;
  if($('classroom-screen-lock'))$('classroom-screen-lock').onclick=()=>changeClassroomPages({screenLock:!classroom.screenLocked});
  $('classroom-code').onclick=async()=>{try{await navigator.clipboard.writeText(classroom.room);classroom.message='참여 코드를 복사했어요.'}catch{classroom.message='참여 코드: '+classroom.room}updateClassroomNavigation()};
  let stopped=false,pending=false,timer,socket=null,socketReady=false,reconnectTimer,reconnectDelay=1000;
  function connectEvents(){
    if(stopped||classroom.unavailable||!classroom.events||reconnectTimer||typeof WebSocket==='undefined'||socket&&socket.readyState<2)return;
    const url=new URL('/api/classroom/'+classroom.room+'/events',location.href);url.protocol=location.protocol==='https:'?'wss:':'ws:';
    let current;try{current=new WebSocket(url)}catch{return}
    socket=current;
    current.onopen=()=>{if(socket!==current)return;socketReady=true;reconnectDelay=1000;clearTimeout(timer);poll()};
    current.onmessage=event=>{
      if(socket!==current||event.data==='pong')return;
      try{const data=JSON.parse(event.data);if(data.code!==classroom.room)throw Error('Wrong classroom');receiveClassroomState(data);if(classroom.unavailable){clearTimeout(timer);clearTimeout(reconnectTimer);current.close(1000,'Classroom deleted')}}catch{current.close(1008,'Invalid classroom state')}
    };
    current.onerror=()=>current.close();
    current.onclose=()=>{if(socket!==current)return;socket=null;socketReady=false;if(stopped||classroom.unavailable)return;clearTimeout(timer);poll();clearTimeout(reconnectTimer);reconnectTimer=setTimeout(()=>{reconnectTimer=null;connectEvents()},reconnectDelay+Math.random()*250);reconnectDelay=Math.min(15000,reconnectDelay*2)};
  }
  async function poll(){
    if(stopped||pending||classroom.unavailable)return;pending=true;
    try{
      const response=await fetch('/api/classroom/'+encodeURIComponent(classroom.room),{cache:'no-store',signal:AbortSignal.timeout(8000)}),data=await response.json();
      if(!response.ok)throw Object.assign(Error(data.error||'수업 연결을 확인해 주세요.'),{status:response.status});
      receiveClassroomState(data);
    }catch(error){
      if(error.status===404||error.status===410)classroomUnavailable();
      else if(!socketReady){classroom.connected=false;classroom.message='연결을 확인해 주세요. 마지막으로 열린 페이지만 이동할 수 있어요.'}
    }finally{pending=false;updateClassroomNavigation();if(!stopped&&!classroom.unavailable){connectEvents();clearTimeout(timer);timer=setTimeout(poll,socketReady?30000+Math.random()*5000:1500+Math.random()*250)}}
  }
  window.addEventListener('pagehide',()=>{stopped=true;clearTimeout(timer);clearTimeout(reconnectTimer);reconnectTimer=null;socket?.close()},{once:true});
  window.addEventListener('pageshow',event=>{if(event.persisted){stopped=false;poll()}});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){clearTimeout(timer);poll()}});
  await poll();
}
