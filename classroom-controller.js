'use strict';
const $=id=>document.getElementById(id);let room=null,teacherToken='',busy=false,slides=[],lastLimitedPage=1;
const key='dino-local-teacher-room';
function rememberSession(){try{sessionStorage.setItem(key,JSON.stringify({room:room.code,teacherToken,lastLimitedPage}))}catch{}}
async function request(url,options={}){
  const response=await fetch(url,{...options,cache:'no-store',signal:AbortSignal.timeout(5000)}),data=await response.json();
  if(!response.ok)throw Object.assign(Error(data.error||'연결을 확인해 주세요.'),{status:response.status});return data;
}
function show(){
  $('start').hidden=!!room;$('room').hidden=!room;$('control').hidden=!room;
  for(const id of ['create','set-limit','advance','back-limit','open-all'])$(id).disabled=busy;
  if(!room)return;
  const allOpen=room.maxPage===room.totalPages,title=slides[room.maxPage-1]?.title.replace(/\n/g,' ')||'';
  $('code').textContent=room.code;$('range').textContent=allOpen?'전체 열림':'다음 페이지 잠김';$('range').classList.toggle('is-free',allOpen);
  $('current-page').textContent=room.maxPage;$('page-total').textContent='/ '+room.totalPages+'쪽';$('current-title').textContent=title;
  $('progress-fill').style.width=(room.maxPage/room.totalPages*100)+'%';
  $('advance-label').textContent=allOpen?'마지막 페이지':'다음 페이지';
  $('next-title').textContent=allOpen?'모든 페이지가 열려 있어요.':'다음 · '+(room.maxPage+1)+'쪽 '+(slides[room.maxPage]?.title.replace(/\n/g,' ')||'');
  $('back-limit').disabled=busy||room.maxPage===1;
  $('open-all').setAttribute('aria-checked',String(!allOpen));
  $('brake-help').textContent=allOpen?'다시 잠그면 '+lastLimitedPage+'쪽까지만 볼 수 있어요.':room.maxPage+'쪽까지만 볼 수 있어요.';
  $('limit').value=room.maxPage;$('advance').disabled=busy||room.maxPage===room.totalPages;
  const link=new URL('/',location.href);link.searchParams.set('room',room.code);$('student-url').value=link.href;$('student-open').href=link.href;
}
async function act(action){
  if(busy)return;busy=true;$('status').textContent='';$('status').classList.toggle('is-error',false);show();
  try{await action()}catch(error){$('status').textContent=error.message;$('status').classList.toggle('is-error',true)}finally{busy=false;show()}
}
async function setLimit(maxPage){
  const priorPage=room.maxPage;
  room=await request('/api/classroom/'+room.code,{method:'PATCH',headers:{'Content-Type':'application/json',Authorization:'Bearer '+teacherToken},body:JSON.stringify({maxPage})});
  if(room.maxPage<room.totalPages)lastLimitedPage=room.maxPage;else if(priorPage<room.totalPages)lastLimitedPage=priorPage;
  rememberSession();$('status').textContent=room.maxPage===room.totalPages?'잠금을 풀었어요. 학생이 자유롭게 이동할 수 있어요.':room.maxPage+'쪽까지 열었어요.';
}
$('create').onclick=()=>act(async()=>{
  const result=await request('/api/classroom',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});teacherToken=result.teacherToken;delete result.teacherToken;room=result;
  lastLimitedPage=1;rememberSession();$('room').open=true;
  $('status').textContent='학생에게 참여 주소를 공유해 주세요.';
});
$('set-limit').onclick=()=>{const maxPage=Number($('limit').value);return act(()=>setLimit(maxPage))};
$('advance').onclick=()=>act(()=>setLimit(Math.min(room.totalPages,room.maxPage+1)));
$('back-limit').onclick=()=>act(()=>setLimit(Math.max(1,room.maxPage-1)));
$('open-all').onclick=()=>act(()=>setLimit(room.maxPage===room.totalPages?lastLimitedPage:room.totalPages));
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('student-url').value);$('status').textContent='학생 화면 주소를 복사했어요.'}catch{$('student-url').select();$('status').textContent='선택된 주소를 복사해 주세요.'}};
(async()=>{
  busy=true;show();
  try{
    ({slides}=await request('/api/classroom/config'));
    for(const [i,slide] of slides.entries()){const option=document.createElement('option');option.value=i+1;option.textContent=(i+1)+'쪽 · '+slide.title.replace(/\n/g,' ');$('limit').append(option)}
    let saved;try{saved=JSON.parse(sessionStorage.getItem(key))}catch{}
    if(saved?.room&&saved?.teacherToken){
      try{room=await request('/api/classroom/'+saved.room);teacherToken=saved.teacherToken;lastLimitedPage=Number.isInteger(saved.lastLimitedPage)&&saved.lastLimitedPage>=1&&saved.lastLimitedPage<room.totalPages?saved.lastLimitedPage:Math.min(room.maxPage,room.totalPages-1)}
      catch{sessionStorage.removeItem(key);$('status').textContent='이전 수업이 만료됐어요. 새 수업을 시작해 주세요.'}
    }
  }catch{$('status').textContent='로컬 서버 연결을 확인하고 새로고침해 주세요.'}
  finally{busy=false;show();if(!slides.length)$('create').disabled=true}
})();
