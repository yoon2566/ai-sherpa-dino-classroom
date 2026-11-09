function classroomExpandButton(target) {
  const button=document.createElement('button');
  button.type='button';button.className='classroom-expand-button';
  function set(expanded){
    target.classList.toggle('classroom-expanded',expanded);
    button.textContent=expanded?'작게 보기':'크게 보기';
    button.setAttribute('aria-expanded',String(expanded));
  }
  set(false);
  button.onclick=()=>set(!target.classList.contains('classroom-expanded'));
  const escape=event=>{
    if(event.key==='Escape'&&target.classList.contains('classroom-expanded')){
      event.preventDefault();event.stopImmediatePropagation();set(false);button.focus();
    }
  };
  target.addEventListener('keydown',escape,true);
  target.addEventListener('cancel',event=>{
    if(target.classList.contains('classroom-expanded')){event.preventDefault();event.stopImmediatePropagation();set(false);button.focus()}
  },true);
  target.addEventListener('close',()=>set(false));
  // The built-in game is same-origin. Generated games remain sandboxed.
  const frame=target.querySelector('.game-frame');
  if(frame){const bind=()=>{try{frame.contentWindow.addEventListener('keydown',escape,true)}catch{}};frame.addEventListener('load',bind);bind()}
  return button;
}
