// Preserve a visible game-over result before accepting a fresh restart input.
// Runs inside sandboxed student games; it does not read or rewrite their state.
function classroomGameInputGuard(){
  let endedAt=-Infinity,lastEndPaint=-Infinity,domEnded=false;
  const held=new Set(),pressed=new Map();
  const isEnd=text=>/^(?:game\s*over[!.！]?|게임\s*(?:종료|끝)[!.！]?)$/i.test(String(text).trim());
  function markEnd(){const now=performance.now();if(now-lastEndPaint>800&&!domEnded)endedAt=now;lastEndPaint=now;}
  function checkDom(){let found=false;for(const el of document.querySelectorAll('h1,h2,h3,[id*="Title"],[id*="title"],[class*="title"]')){
    if(!isEnd(el.textContent)||!el.getClientRects().length)continue;
    const css=getComputedStyle(el);if(css.visibility!=='hidden'&&css.display!=='none'){found=true;break}
  }if(found&&!domEnded)endedAt=performance.now();domEnded=found;}
  try{const proto=CanvasRenderingContext2D.prototype,draw=proto.fillText;proto.fillText=function(text,...args){if(isEnd(text))markEnd();return draw.call(this,text,...args)}}catch{}
  addEventListener('DOMContentLoaded',()=>{checkDom();new MutationObserver(checkDom).observe(document.body,{subtree:true,childList:true,attributes:true,characterData:true})},{once:true});
  const editable=e=>e.target?.closest?.('input,textarea,select,[contenteditable="true"]');
  const block=e=>{e.preventDefault();e.stopImmediatePropagation()};
  addEventListener('keydown',e=>{if(editable(e)||!['Space','ArrowUp','Enter'].includes(e.code))return;checkDom();if(e.repeat||held.has(e.code)){block(e);return}held.add(e.code);if(performance.now()-endedAt<600)block(e);else pressed.set(e.code,performance.now())},true);
  addEventListener('keyup',e=>{if(editable(e)||!['Space','ArrowUp','Enter'].includes(e.code))return;held.delete(e.code);if((pressed.get(e.code)??-Infinity)<endedAt||performance.now()-endedAt<600)block(e);pressed.delete(e.code)},true);
  addEventListener('pointerdown',e=>{if(editable(e))return;checkDom();pressed.set('pointer',performance.now());if(performance.now()-endedAt<600)block(e)},true);
  for(const type of ['pointerup','click'])addEventListener(type,e=>{if(editable(e))return;if(performance.now()-endedAt<600||(pressed.has('pointer')&&pressed.get('pointer')<endedAt))block(e)},true);
  addEventListener('blur',()=>{held.clear();pressed.clear()});
}
