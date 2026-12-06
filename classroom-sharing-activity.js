function classroomBoardUrl(path,work){const url=new URL(path,location.origin),room=new URLSearchParams(location.search).get('room');if(room!==null)url.searchParams.set('room',room.toUpperCase());if(work)url.searchParams.set('work',work);return url.pathname+url.search}
// Remove the legacy name autofill value without touching saved lessons or games.
try{localStorage.removeItem('sherpa-share-author')}catch{}
function buildSharingActivity(slide,print=false){
  const root=node('sharing-stage'),steps=node('sharing-steps');
  ['처음 한 번 게시판에 저장하고 작품 제목을 적으세요.','게임을 고친 뒤 수정 내용 업데이트를 누르면 같은 게시물이 바뀌어요.','게시물은 하나로 유지돼요. 게시판 보기에서 서로의 게임을 해 보세요.'].forEach((text,i)=>{const row=node('sharing-step');row.append(node('sharing-number',String(i+1).padStart(2,'0')),node('',text));steps.append(row)});
  root.append(steps);if(print)return root;
  const quiz=deck.slides.find(item=>item.id==='game-sentences'),game=quiz?quizState(quiz):null,client=window.classroomWorkClient;
  const actions=node('sharing-actions'),download=quizButton('완성한 게임 다운로드',()=>{
    if(!game?.gameHtml)return;
    const url=URL.createObjectURL(new Blob(['\ufeff',game.gameHtml],{type:'text/html;charset=utf-8'})),link=document.createElement('a');
    link.href=url;link.download='내가_만든_공룡게임.html';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });download.disabled=!game?.gameHtml;
  const status=node('sharing-hint');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const share=quizButton('게시판에 저장하기',openShare,true);
  const board=document.createElement('a');board.className='sharing-board';board.textContent='게시판 보기 ↗';board.href=classroomBoardUrl('/board');board.target='_blank';board.rel='noopener noreferrer';
  actions.style.flexWrap='wrap';actions.append(download,share,board);root.append(actions,status);
  function refresh(){const saved=client.current();share.textContent=saved?'수정 내용 업데이트':'게시판에 저장하기';share.disabled=!client.enabled||!game?.gameHtml;board.href=classroomBoardUrl('/board',saved?.id);if(!client.enabled)status.textContent='수업 코드로 입장한 뒤 작품을 게시해 주세요.';else if(!game?.gameHtml)status.textContent=saved?'이 브라우저에 이전 게임이 남아 있지 않아 업데이트를 멈췄어요. 처음 게시한 화면을 확인하거나 선생님께 알려 주세요.':'6쪽에서 게임을 만들면 공유할 수 있어요.';else if(client.notice&&!saved)status.textContent=client.notice;else if(saved)status.textContent='다시 저장하면 “'+saved.title+'” 게시물에 수정 내용이 반영돼요.'}
  const style=document.createElement('style');style.textContent='.sharing-actions [hidden]{display:none!important}';root.append(style);
  const unsubscribe=client.subscribe(refresh);refresh();
  let dialog=null,controller=null,unfit=null;
  function closeShare(){if(!dialog)return;unfit?.();unfit=null;dialog.close();dialog.remove();dialog=null;share.focus({preventScroll:true})}
  function openShare(){
    if(dialog||!client.enabled||!game?.gameHtml)return;
    const html=game.gameHtml,saved=client.current();let target=saved;
    dialog=document.createElement('dialog');dialog.className='sharing-dialog';dialog.setAttribute('aria-labelledby','sharing-dialog-title');
    const heading=document.createElement('h2');heading.id='sharing-dialog-title';
    const hint=node('sharing-dialog-hint'),form=document.createElement('form'),titleLabel=document.createElement('label');
    titleLabel.textContent='작품 제목';const title=document.createElement('input');title.name='title';title.autocomplete='off';title.required=true;title.maxLength=80;title.placeholder='예: 점프하는 고양이';
    try{title.value=saved?saved.title:(new DOMParser().parseFromString(html,'text/html').title||'내가 만든 공룡 게임').trim().slice(0,80)}catch{title.value=saved?saved.title:'내가 만든 공룡 게임'}
    titleLabel.append(title);
    const message=node('sharing-dialog-message');message.setAttribute('role','status');message.setAttribute('aria-live','polite');
    const buttons=node('sharing-dialog-actions'),cancel=quizButton('취소',()=>{if(!controller)closeShare()}),submit=document.createElement('button');submit.type='submit';submit.className='quiz-primary';buttons.append(cancel,submit);
    function renderMode(){const updating=Boolean(client.current());heading.textContent=updating?'내 게임 업데이트하기':'내 게임 게시하기';hint.textContent=updating?'처음 올린 게시물의 제목과 게임이 지금 내용으로 바뀌어요. 새 글은 추가되지 않아요.':'처음 한 번 게시한 뒤에는 같은 게시물만 업데이트할 수 있어요. 제목에 실명 대신 별명을 적어 주세요.';submit.textContent=updating?'수정 내용 업데이트':'게시판에 저장하기'}
    renderMode();message.textContent=client.notice;form.append(titleLabel,node('sharing-dialog-privacy','이름·전화번호 같은 내 정보는 쓰지 마세요.'),message,buttons);dialog.append(heading,hint,form);document.body.append(dialog);
    dialog.addEventListener('cancel',event=>{event.preventDefault();if(!controller)closeShare()});
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(controller||!form.reportValidity())return;if(!title.value.trim()){message.textContent='작품 제목을 적어 주세요.';return}
      if(location.protocol==='file:'){message.textContent='수업 사이트에서 열면 게시판에 공유할 수 있어요.';return}
      controller=new AbortController();const timeout=setTimeout(()=>controller?.abort(),30000);
      title.disabled=cancel.disabled=submit.disabled=true;submit.textContent='저장 중…';message.textContent='게임을 게시판에 저장하고 있어요.';
      try{
        let localSaveFailed=false;
        if(client.enabled){try{const storage=quizStorage(),key='sherpa-quiz-'+quiz.id,value=JSON.stringify(game);storage.setItem(key,value);if(storage.getItem(key)!==value)throw Error('Storage verification failed')}catch{localSaveFailed=true}}
        const data=await client.save(title.value.trim(),html,{target,signal:controller.signal});board.href=classroomBoardUrl('/board',data.item.id);status.textContent=data.updated?'수정 내용을 같은 게시물에 업데이트했어요!':'게시했어요! 다음부터는 이 게시물만 업데이트할 수 있어요.';if(localSaveFailed||data.storageFailed){status.style.whiteSpace='pre-line';status.textContent+='\n이 기기에 저장할 자리가 부족해요. 새로고침하면 고치기가 안 될 수 있어요.'}closeShare()
      }
      catch(error){if(dialog){if(error.retryAsUpdate)target=client.current();message.textContent=error.name==='AbortError'?'연결이 지연되고 있어요. 다시 누르면 중복 없이 저장 결과를 확인해요.':error.message;title.disabled=cancel.disabled=submit.disabled=false;renderMode();if(typeof attachClassroomErrorReport==='function')attachClassroomErrorReport(message,'publish')}}
      finally{clearTimeout(timeout);controller=null}
    });
    const touch=isCoarsePointer();if(touch)cancel.autofocus=true;dialog.showModal();unfit=fitDialogToViewport(dialog);if(touch){if(document.activeElement===title)cancel.focus({preventScroll:true})}else title.focus();
  }
  root.dispose=()=>{unsubscribe();controller?.abort();controller=null;closeShare()};return root;
}
