function attachClassroomDuckControl(actions, frame, editing) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = '↓ 숙이기';
  button.disabled = editing;
  button.setAttribute('aria-label', '누르고 있는 동안 숙이기');
  button.setAttribute('aria-pressed', 'false');
  button.style.touchAction = 'none';
  button.style.userSelect = 'none';
  button.style.webkitUserSelect = 'none';
  button.style.webkitTouchCallout = 'none';
  let pointer = null, pressed = false;
  const setDown = down => {
    if (pressed === down) return;
    pressed = down;
    button.setAttribute('aria-pressed', String(down));
    button.style.background = down ? '#d9e9cf' : '';
    frame.contentWindow?.postMessage({channel:'lounge-dino', code:40, down}, '*');
  };
  const release = () => { pointer = null; setDown(false); };
  button.addEventListener('pointerdown', event => {
    if (editing || event.button !== 0 || pointer !== null) return;
    event.preventDefault();
    pointer = event.pointerId;
    button.setPointerCapture(pointer);
    setDown(true);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(name, event => {
      if (event.pointerId === pointer) release();
    });
  }
  button.addEventListener('contextmenu', event => event.preventDefault());
  for (const name of ['keydown', 'keyup']) button.addEventListener(name, event => {
    if (!['Space', 'Enter', 'ArrowDown'].includes(event.code)) return;
    event.preventDefault();
    setDown(name === 'keydown');
  });
  button.addEventListener('blur', release);
  const controller = new AbortController();
  window.addEventListener('blur', release, {signal:controller.signal});
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) release();
  }, {signal:controller.signal});
  actions.dispose = () => { release(); controller.abort(); };
  actions.insertBefore(button, actions.children[1]);
  const expand=classroomExpandButton(frame.parentElement);
  expand.disabled=editing;
  actions.append(expand);
}
