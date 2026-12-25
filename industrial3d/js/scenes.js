// Each RGB / label pair uses the same 25 camera angles, tiled in five rows.
(function () {
  'use strict';

  const root = document.querySelector('.explorer');
  if (!root) return;

  const orbit = root.querySelector('.scene-orbit');
  const status = root.querySelector('[role="status"]');
  const key = root.querySelector('.scene-key');
  const scenes = root.querySelectorAll('[data-scene]');
  const modes = root.querySelectorAll('[data-mode]');
  const frames = { tank: 6, gallery: 17 };
  const names = { tank: 'Tank area', gallery: 'Service gallery' };
  const count = 25;
  let scene = root.querySelector('[data-scene][aria-pressed="true"]').dataset.scene;
  let mode = root.querySelector('[data-mode][aria-pressed="true"]').dataset.mode;
  let displayed = { scene, mode, frame: frames[scene] };
  let pending = null;

  function draw() {
    const frame = frames[scene];
    const image = orbit.firstElementChild;
    if (image.classList.contains('scene-sheet')) {
      const x = frame % 5;
      const y = Math.floor(frame / 5);
      image.style.transform = 'translate(' + (-20 * x) + '%, ' + (-20 * y) + '%)';
    }
    orbit.setAttribute('aria-valuenow', frame + 1);
    orbit.setAttribute('aria-valuetext', 'View ' + (frame + 1) + ' of ' + count);
    orbit.setAttribute('aria-label', names[scene] + ' rotation, ' + (mode === 'gt' ? 'class labels' : 'RGB scan'));
    displayed = { scene, mode, frame };
  }

  // Keep the current view intact until the requested sheet is decoded.
  function update() {
    const source = 'assets/scenes/' + scene + '-' + mode + '.webp';
    if (pending && pending.getAttribute('src') === source) return;
    if (orbit.firstElementChild.getAttribute('src') === source ||
        (scene === displayed.scene && mode === displayed.mode && frames[scene] === displayed.frame)) {
      pending = null;
      if (status.textContent !== 'Drag to rotate') status.textContent = 'Drag to rotate';
      draw();
      return;
    }
    status.textContent = 'Loading view…';
    const image = new Image();
    pending = image;
    image.className = 'scene-sheet';
    image.alt = '';
    image.draggable = false;
    image.src = source;
    image.decode().then(function () {
      if (pending !== image) return;
      pending = null;
      orbit.replaceChildren(image);
      draw();
      scenes.forEach(btn => btn.setAttribute('aria-pressed', btn.dataset.scene === scene));
      modes.forEach(btn => btn.setAttribute('aria-pressed', btn.dataset.mode === mode));
      key.querySelector('.tank').parentElement.hidden = scene !== 'tank';
      key.querySelector('.duct').parentElement.hidden = scene !== 'gallery';
      status.textContent = 'Drag to rotate';
    }, function () {
      if (pending !== image) return;
      pending = null;
      scene = displayed.scene;
      mode = displayed.mode;
      frames[scene] = displayed.frame;
      status.textContent = 'View unavailable. Try again.';
    });
  }

  function rotate(frame) {
    const next = ((frame % count) + count) % count;
    if (next === frames[scene]) return;
    frames[scene] = next;
    update();
  }

  scenes.forEach(btn => btn.addEventListener('click', function () {
    scene = btn.dataset.scene;
    update();
  }));
  modes.forEach(btn => btn.addEventListener('click', function () {
    mode = btn.dataset.mode;
    update();
  }));
  root.querySelectorAll('.scene-rotation button').forEach(btn => {
    btn.addEventListener('click', () => rotate(frames[scene] + Number(btn.value)));
  });

  orbit.setAttribute('role', 'slider');
  orbit.setAttribute('aria-valuemin', '1');
  orbit.setAttribute('aria-valuemax', count);
  orbit.tabIndex = 0;
  orbit.addEventListener('keydown', function (event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const frame = frames[scene];
    const keys = { ArrowLeft: frame - 1, ArrowDown: frame - 1, ArrowRight: frame + 1,
      ArrowUp: frame + 1, Home: 0, End: count - 1 };
    if (!(event.key in keys)) return;
    event.preventDefault();
    rotate(keys[event.key]);
  });

  let drag = null;
  orbit.addEventListener('pointerdown', function (event) {
    if (!event.isPrimary || event.button !== 0) return;
    orbit.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, start: frames[scene] };
  });
  orbit.addEventListener('pointermove', function (event) {
    if (!drag || drag.id !== event.pointerId) return;
    const steps = Math.round((event.clientX - drag.x) * count / orbit.clientWidth);
    rotate(drag.start + steps);
  });
  orbit.addEventListener('lostpointercapture', function () { drag = null; });

  draw();
  root.querySelectorAll('.scene-choices, .scene-rotation, .scene-modes').forEach(el => { el.hidden = false; });
})();
