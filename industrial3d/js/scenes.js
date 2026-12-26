// The two pages share 5 × 5 sheets with the same camera angles in RGB and labels.
(function () {
  'use strict';

  const root = document.querySelector('.explorer');
  if (!root) return;
  const base = new URL('../assets/scenes/', document.currentScript.src);
  const orbit = root.querySelector('.scene-orbit');
  const split = root.querySelector('.scene-split');
  const divider = root.querySelector('.scene-divider');
  const hint = root.querySelector('[role="status"]');
  const instruction = hint.textContent;
  const scenes = root.querySelectorAll('[data-scene]');
  const modes = root.querySelectorAll('[data-mode]');
  const layers = { rgb: orbit.querySelector('.scene-rgb'), gt: orbit.querySelector('.scene-labels') };
  const overlay = document.createElement('div');
  const posters = { rgb: layers.rgb.firstElementChild, gt: layers.gt.firstElementChild };
  const frames = { gallery: 17, tank: 6 };
  const count = 25;
  const initialScene = root.querySelector('[data-scene][aria-pressed="true"]').dataset.scene;
  const initialFrame = frames[initialScene];
  let scene = initialScene;
  let mode = root.dataset.view;
  let displayed = { scene, mode, frame: initialFrame };
  let pending = null;
  let highlight = null;

  function clearHighlight() {
    if (!highlight) return;
    highlight.image.remove();
    highlight.button.setAttribute('aria-pressed', 'false');
    highlight = null;
  }

  async function toggleHighlight(button, kind) {
    const selected = highlight?.button === button;
    clearHighlight();
    if (selected) return;

    // Each transparent sheet follows the same 25 views, including the opening poster.
    const image = new Image();
    image.alt = '';
    image.draggable = false;
    image.className = 'scene-sheet scene-highlight';
    highlight = { button, image };
    button.setAttribute('aria-pressed', 'true');
    if (!pending) hint.textContent = instruction;
    image.src = new URL('highlights/' + displayed.scene + '/' + kind + '.webp', base);
    try {
      await image.decode();
      if (highlight?.image === image) overlay.append(image);
    } catch {
      if (highlight?.image !== image) return;
      clearHighlight();
      if (!pending) hint.textContent = 'Highlight unavailable. Try again.';
    }
  }

  function enableLegend() {
    overlay.className = 'scene-overlay';
    layers.gt.append(overlay);
    root.querySelectorAll('.scene-key [data-class]').forEach(item => {
      const button = document.createElement('button');
      button.type = 'button';
      button.title = 'Highlight ' + item.textContent.toLowerCase();
      button.setAttribute('aria-pressed', 'false');
      button.append(...item.childNodes);
      item.append(button);
      button.addEventListener('click', () => toggleHighlight(button, item.dataset.class));
    });
    root.addEventListener('keydown', event => {
      if (event.key === 'Escape') clearHighlight();
    });
  }

  function compare() {
    const value = split.valueAsNumber;
    root.style.setProperty('--split', value + '%');
    root.toggleAttribute('data-all-rgb', value === 100);
    split.setAttribute('aria-valuetext', value + '% RGB scan, ' + (100 - value) + '% class labels');
  }

  function draw() {
    const frame = frames[scene];
    // Translate all sheets together, inside the stationary split mask.
    const x = -20 * (frame % 5);
    const y = -20 * Math.floor(frame / 5);
    orbit.style.setProperty('--camera', 'translate(' + x + '%, ' + y + '%)');
    orbit.setAttribute('aria-valuenow', frame + 1);
    orbit.setAttribute('aria-valuetext', 'View ' + (frame + 1) + ' of ' + count);
    displayed = { scene, mode, frame };
  }

  function showControls() {
    root.dataset.view = mode;
    split.hidden = divider.hidden = mode !== 'split';
    scenes.forEach(btn => btn.setAttribute('aria-pressed', btn.dataset.scene === scene));
    modes.forEach(btn => btn.setAttribute('aria-pressed', btn.dataset.mode === mode));
    root.querySelectorAll('[data-for]').forEach(item => { item.hidden = item.dataset.for !== scene; });
    const room = root.querySelector('[data-scene][aria-pressed="true"]').firstChild.textContent;
    const colors = root.querySelector('[data-mode][aria-pressed="true"]').textContent;
    orbit.setAttribute('aria-label', room + ' rotation, ' + colors);
  }

  // Keep the opening comparison interactive without downloading a rotation sheet.
  function imageFor(kind, openingView) {
    const active = layers[kind].firstElementChild;
    if (active.dataset.room === scene) return active;
    if (openingView && posters[kind].naturalWidth) return posters[kind];
    const img = new Image();
    img.className = 'scene-sheet';
    img.dataset.room = scene;
    img.alt = '';
    img.draggable = false;
    img.src = new URL(scene + '-' + kind + '.webp', base);
    return img;
  }

  async function update() {
    // A rotation while the posters are decoding must request the full sheets.
    const openingView = scene === initialScene && frames[scene] === initialFrame;
    if (pending && pending.scene === scene && pending.mode === mode && pending.openingView === openingView) return;
    const kinds = mode === 'split' ? ['rgb', 'gt'] : [mode];
    const images = kinds.map(kind => imageFor(kind, openingView));
    const incoming = images.filter(img => !img.isConnected);
    pending = null;
    if (incoming.length) {
      // Never display a half-loaded pair or an older response after a quick switch.
      const job = { scene, mode, openingView };
      pending = job;
      hint.textContent = 'Loading view…';
      try {
        await Promise.all(incoming.map(img => img.decode()));
      } catch {
        if (pending !== job) return;
        pending = null;
        scene = displayed.scene;
        mode = displayed.mode;
        frames[scene] = displayed.frame;
        hint.textContent = 'View unavailable. Try again.';
        return;
      }
      if (pending !== job) return;
      pending = null;
      kinds.forEach((kind, i) => {
        const current = layers[kind].firstElementChild;
        if (current !== images[i]) current.replaceWith(images[i]);
      });
    }
    if (hint.textContent !== instruction) hint.textContent = instruction;
    if (scene !== displayed.scene) clearHighlight();
    if (scene !== displayed.scene || mode !== displayed.mode) showControls();
    draw();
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
  split.addEventListener('input', compare);
  root.querySelectorAll('.scene-rotation button').forEach(btn => {
    btn.addEventListener('click', () => rotate(frames[scene] + Number(btn.value)));
  });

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
    if (!event.isPrimary || event.button !== 0 || root.hasAttribute('data-loading')) return;
    orbit.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, start: frames[scene] };
  });
  orbit.addEventListener('pointermove', function (event) {
    if (!drag || drag.id !== event.pointerId) return;
    const steps = Math.round((event.clientX - drag.x) * count / orbit.clientWidth);
    rotate(drag.start + steps);
  });
  orbit.addEventListener('lostpointercapture', function () { drag = null; });

  function start() {
    if (!root.hasAttribute('data-loading') || !posters.rgb.complete || !posters.gt.complete) return;
    if (!posters.rgb.naturalWidth && !posters.gt.naturalWidth) {
      root.hidden = true;
      return;
    }
    // A single missing preview can still be recovered from its sheet on demand.
    if (!posters.rgb.naturalWidth) mode = 'gt';
    if (!posters.gt.naturalWidth) mode = 'rgb';
    root.removeAttribute('data-loading');
    orbit.setAttribute('role', 'slider');
    orbit.setAttribute('aria-valuemin', '1');
    orbit.setAttribute('aria-valuemax', count);
    orbit.tabIndex = 0;
    enableLegend();
    compare();
    draw();
    showControls();
  }
  root.setAttribute('data-loading', '');
  root.querySelectorAll('.scene-choices, .scene-rotation, .scene-modes').forEach(el => { el.hidden = false; });
  Object.values(posters).forEach(img => {
    img.addEventListener('load', start, { once: true });
    img.addEventListener('error', start, { once: true });
  });
  start();
})();
