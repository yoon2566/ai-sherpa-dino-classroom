// 터치 기기(태블릿)에서는 입력칸 자동 포커스를 피하고, 화면 자판이 올라오면 대화상자를 보이는 영역 안에 맞춘다.
function isCoarsePointer(){try{return Boolean(window.matchMedia?.('(pointer: coarse)')?.matches)}catch{return false}}
function fitDialogToViewport(dialog){
  const vv=window.visualViewport;if(!vv)return ()=>{};
  const clear=()=>{dialog.style.removeProperty('max-height');dialog.style.removeProperty('margin-top');dialog.style.removeProperty('margin-bottom');dialog.removeAttribute('data-kb-fit')};
  const update=()=>{
    if(vv.scale<=1.01&&vv.height<window.innerHeight-80){
      // 자판이 올라온 동안: 보이는 높이에 창을 맞추고, data-kb-fit 표시로 여백·안내문을 줄인다(CSS). 누른 입력칸이 버튼 줄에 가리지 않게 올린다.
      dialog.style.maxHeight=Math.max(160,Math.floor(vv.height-16))+'px';dialog.style.marginTop=Math.floor(vv.offsetTop+8)+'px';dialog.style.marginBottom='auto';dialog.setAttribute('data-kb-fit','');
      const active=document.activeElement;if(active?.tagName==='INPUT'&&dialog.contains(active))requestAnimationFrame(()=>{if(active.isConnected)active.scrollIntoView({block:'nearest'})});
    }else clear();
  };
  vv.addEventListener('resize',update);vv.addEventListener('scroll',update);update();
  return ()=>{vv.removeEventListener('resize',update);vv.removeEventListener('scroll',update);clear()};
}
function downloadGameHtml(html,name='내가_만든_공룡게임.html'){
  if(!html)return;const url=URL.createObjectURL(new Blob(['\ufeff',html],{type:'text/html;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function openPromptDialog({value,applyLabel='게임 만들기',onInput,onApply,onStop,onClose,returnFocus}){
  const element=document.createElement('dialog');element.className='prompt-dialog';element.setAttribute('aria-label','적용할 프롬프트');
  const heading=node('prompt-dialog-heading','적용할 프롬프트'),instruction=node('prompt-dialog-instruction','문장을 확인하거나 고친 뒤, '+applyLabel+'를 눌러 주세요.'),input=document.createElement('textarea');
  input.className='prompt-dialog-input';input.setAttribute('aria-label','적용할 프롬프트');input.maxLength=16000;input.value=value||'';input.spellcheck=false;
  const privacy=node('prompt-dialog-privacy','이름·전화번호 같은 내 정보는 쓰지 마세요.'),status=node('prompt-dialog-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const footer=node('prompt-dialog-footer');let busy=false,closed=false,unfit=null,phase='prompt',resultHtml='',removeFrameListener=null,resultMonitor=null,resultHint=null,resultButtons=null;
  function close(notify=true){if(closed)return;closed=true;removeFrameListener?.();unfit?.();unfit=null;element.close();element.remove();if(notify)onClose?.(phase);if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true})}
  function showPrompt(){if(phase==='prompt')return;removeFrameListener?.();removeFrameListener=null;phase='prompt';busy=false;resultHtml='';element.className='prompt-dialog';element.setAttribute('aria-label','적용할 프롬프트');element.replaceChildren(heading,instruction,input,privacy,status,footer);input.disabled=false;dismiss.disabled=false;stop.hidden=true;apply.disabled=!input.value.trim();apply.textContent=applyLabel;status.textContent='';if(!isCoarsePointer())input.focus({preventScroll:true})}
  function showGame({html,title='완성된 게임',onEdit,onNext,previewOnly=false,monitor=null,hintText='',onRestore=null,onHistory=null}){
    if(phase==='result'&&resultHtml===html&&(!monitor||monitor===resultMonitor)){
      busy=!!monitor;element.setAttribute('aria-busy',String(busy));resultButtons?.querySelectorAll('button').forEach(button=>button.disabled=busy);if(hintText&&resultHint)resultHint.textContent=hintText;return;
    }
    removeFrameListener?.();phase='result';busy=!!monitor;resultHtml=html;resultMonitor=monitor;element.className='prompt-dialog prompt-game-result';element.setAttribute('aria-label',title);element.setAttribute('aria-busy',String(busy));
    const resultHeading=node('error-result-heading',title),frame=document.createElement('iframe'),token=(typeof classroomRandomId==='function'?classroomRandomId():crypto.randomUUID());frame.className='error-game-frame';frame.title='완성된 내 게임';frame.setAttribute('sandbox','allow-scripts allow-pointer-lock');frame.referrerPolicy='no-referrer';frame.srcdoc=generatedPreview(html,token);frame.addEventListener('load',()=>{if(frame.isConnected)frame.focus({preventScroll:true})});
    const bar=node('error-result-footer'),hint=node('error-result-hint',hintText||'게임을 해 보고 결과를 확인해 주세요.'),buttons=node('error-actions');resultHint=hint;resultButtons=buttons;
    if(previewOnly)buttons.append(quizButton('닫기',()=>close()));else buttons.append(quizButton('프롬프트 고치기',()=>{showPrompt();onEdit?.()}));
    if(onHistory)buttons.append(quizButton('저장본 복원',onHistory));
    if(onRestore)buttons.append(quizButton('수정 전 게임으로',onRestore));
    buttons.append(quizButton('HTML 다운로드',()=>downloadGameHtml(html)));
    if(!previewOnly)buttons.append(quizButton('다음 단계',()=>{if(onNext?.()===false)hint.textContent='강사가 다음 페이지를 열면 이동할 수 있어요. 지금은 게임을 더 해 보세요.'},true));buttons.querySelectorAll('button').forEach(button=>button.disabled=busy);bar.append(hint,buttons);
    const errorListener=event=>{if(event.source===frame.contentWindow&&event.data?.type==='sherpa-game-error'&&event.data.token===token){const message=String(event.data.message).slice(0,350)+(Number.isInteger(event.data.line)&&event.data.line>0?' ('+event.data.line+'줄'+(Number.isInteger(event.data.column)&&event.data.column>0?', '+event.data.column+'열':'')+')':'');hint.textContent='게임 실행 오류: '+message;if(!buttons.querySelector('[data-diagnostics]')){const copy=quizButton('오류 내용 복사',async()=>{try{await navigator.clipboard.writeText('공룡 고학년 게임 오류\n'+message);copy.textContent='복사했어요'}catch{hint.textContent='오류 내용: '+message}});copy.dataset.diagnostics='true';buttons.append(copy)}if(typeof attachClassroomErrorReport==='function')attachClassroomErrorReport(buttons,'runtime');monitor?.error(message)}};window.addEventListener('message',errorListener);removeFrameListener=()=>window.removeEventListener('message',errorListener);
    monitor?.start();element.replaceChildren(resultHeading,frame,bar);
  }
  const dismiss=quizButton('닫기',()=>{if(!busy)close()}),stop=quizButton('중지',()=>onStop?.()),apply=quizButton(applyLabel,()=>{if(!busy&&input.value.trim())return onApply?.(input.value)},true);
  stop.hidden=true;apply.disabled=!input.value.trim();input.oninput=()=>{onInput?.(input.value);apply.disabled=busy||!input.value.trim()};
  input.addEventListener('keydown',event=>event.stopPropagation());input.addEventListener('keyup',event=>event.stopPropagation());
  footer.append(dismiss,stop,apply);element.append(heading,instruction,input,privacy,status,footer);
  element.addEventListener('cancel',event=>{event.preventDefault();if(!busy)close()});document.body.append(element);const touch=isCoarsePointer();if(touch)dismiss.autofocus=true;element.showModal();unfit=fitDialogToViewport(element);if(touch){if(document.activeElement===input)dismiss.focus({preventScroll:true})}else input.focus({preventScroll:true});
  return {element,input,status,apply,close,showPrompt,showGame,get phase(){return phase},update({value,busy:nextBusy=false,message='',busyLabel}){busy=nextBusy;if(value!==undefined&&input.value!==value)input.value=value;input.disabled=busy;dismiss.disabled=busy;stop.hidden=!busy;apply.disabled=busy||!input.value.trim();apply.textContent=busy?(busyLabel||(applyLabel==='게임 만들기'?'게임 만드는 중…':'적용 중…')):applyLabel;status.textContent=message;element.setAttribute('aria-busy',String(busy))}};
}
