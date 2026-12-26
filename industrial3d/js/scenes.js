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
  const rotateHint = hint.textContent;
  const [zoomOut, resetZoom, zoomIn] = root.querySelectorAll('.scene-zoom button');
  const zoomLabel = resetZoom.querySelector('span');
  const maxZoom = 3;
  const zoomStep = 0.5;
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
  let drag = null;
  let instruction = rotateHint;
  let zoom = 1;
  let anchor = { x: 0, y: 0 };
  let panX = 0;
  let panY = 0;

  // Sample the visible highlight once, from a small thumbnail of this frame.
  function zoomAnchor() {
    const fallback = { x: 0, y: displayed.scene === 'gallery' ? -0.1 : 0.1 };
    const image = highlight?.image;
    if (!image?.isConnected || displayed.mode === 'rgb') return fallback;
    const canvas = document.createElement('canvas');
    const w = canvas.width = 64;
    const h = canvas.height = 36;
    const ctx = canvas.getContext('2d');
    if (!ctx) return fallback;
    const fw = image.naturalWidth / 5;
    const fh = image.naturalHeight / 5;
    ctx.drawImage(image, displayed.frame % 5 * fw, Math.floor(displayed.frame / 5) * fh, fw, fh, 0, 0, w, h);
    let pixels;
    try {
      pixels = ctx.getImageData(0, 0, w, h).data;
    } catch {
      return fallback;
    }
    const edge = displayed.mode === 'split' ? split.valueAsNumber / 100 : 0;
    // Favor a cluster of components over the empty space between two clusters.
    const cells = Array.from({ length: 12 }, () => ({ x: 0, y: 0, weight: 0 }));
    for (let i = 0; i < w * h; i++) {
      const u = (i % w + 0.5) / w;
      if (u < edge) continue;
      const v = (Math.floor(i / w) + 0.5) / h;
      const cell = cells[Math.floor(v * 3) * 4 + Math.floor(u * 4)];
      const alpha = pixels[i * 4 + 3];
      cell.x += alpha * u;
      cell.y += alpha * v;
      cell.weight += alpha;
    }
    const { x, y, weight } = cells.reduce((a, b) => a.weight >= b.weight ? a : b);
    if (!weight) return fallback;
    // At maximum zoom, center the selection in the labeled part of the view.
    return {
      x: (maxZoom * (x / weight - 0.5) - edge / 2) / (maxZoom - 1),
      y: maxZoom * (y / weight - 0.5) / (maxZoom - 1)
    };
  }

  // Fractions of the viewport keep the same crop on resize and prevent empty edges.
  function positionView(x, y) {
    const limit = (zoom - 1) / 2;
    panX = Math.max(-limit, Math.min(limit, x));
    panY = Math.max(-limit, Math.min(limit, y));
    orbit.style.setProperty('--magnify', zoom === 1 ? 'none' :
      'translate(' + panX * 100 + '%, ' + panY * 100 + '%) scale(' + zoom + ')');
  }

  function pan(x, y) {
    // A late highlight must not move a crop the reader has positioned.
    if (highlight) highlight.focusOnLoad = false;
    positionView(x, y);
  }

  function focusLoadedHighlight() {
    if (!highlight?.focusOnLoad || !highlight.image.isConnected || drag) return;
    highlight.focusOnLoad = false;
    if (zoom === 1) return;
    anchor = zoomAnchor();
    positionView(anchor.x * (1 - zoom), anchor.y * (1 - zoom));
  }

  function setZoom(value) {
    const focused = root.querySelector('.scene-zoom button:focus-visible');
    const next = Math.max(1, Math.min(maxZoom, value));
    const factor = next / zoom;
    if (zoom === 1 && next > 1) {
      anchor = zoomAnchor();
      if (highlight && !highlight.image.isConnected) highlight.focusOnLoad = true;
    }
    zoom = next;
    drag = null;
    positionView(panX * factor + anchor.x * (1 - factor), panY * factor + anchor.y * (1 - factor));
    orbit.toggleAttribute('data-zoomed', zoom > 1);
    zoomOut.disabled = resetZoom.disabled = zoom === 1;
    zoomIn.disabled = zoom === maxZoom;
    zoomLabel.textContent = zoom + '×';
    resetZoom.setAttribute('aria-label', 'Reset zoom, currently ' + zoomLabel.textContent);
    instruction = zoom === 1 ? rotateHint : 'Drag to pan';
    if (!pending) hint.textContent = instruction;
    if (focused?.disabled) orbit.focus({ preventScroll: true });
  }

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
    } catch {
      if (highlight?.image !== image) return;
      clearHighlight();
      if (!pending) hint.textContent = 'Highlight unavailable. Try again.';
      return;
    }
    if (highlight?.image !== image) return;
    overlay.append(image);
    focusLoadedHighlight();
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
    if (scene !== displayed.scene) {
      clearHighlight();
      setZoom(1);
    }
    if (hint.textContent !== instruction) hint.textContent = instruction;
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
  zoomOut.addEventListener('click', () => setZoom(zoom - zoomStep));
  zoomIn.addEventListener('click', () => setZoom(zoom + zoomStep));
  resetZoom.addEventListener('click', () => setZoom(1));

  orbit.addEventListener('keydown', function (event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const levels = { '+': zoom + zoomStep, '=': zoom + zoomStep, '-': zoom - zoomStep, '0': 1 };
    if (event.key in levels) {
      event.preventDefault();
      setZoom(levels[event.key]);
      return;
    }
    if (zoom > 1 && event.shiftKey && event.key.startsWith('Arrow')) {
      event.preventDefault();
      const dx = { ArrowLeft: 0.1, ArrowRight: -0.1 };
      const dy = { ArrowUp: 0.1, ArrowDown: -0.1 };
      pan(panX + (dx[event.key] || 0), panY + (dy[event.key] || 0));
      return;
    }
    const frame = frames[scene];
    const keys = { ArrowLeft: frame - 1, ArrowDown: frame - 1, ArrowRight: frame + 1,
      ArrowUp: frame + 1, Home: 0, End: count - 1 };
    if (!(event.key in keys)) return;
    event.preventDefault();
    rotate(keys[event.key]);
  });

  orbit.addEventListener('pointerdown', function (event) {
    if (!event.isPrimary || event.button !== 0 || root.hasAttribute('data-loading')) return;
    orbit.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start: frames[scene], panX, panY };
  });
  orbit.addEventListener('pointermove', function (event) {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = (event.clientX - drag.x) / orbit.clientWidth;
    if (zoom > 1) {
      pan(drag.panX + dx, drag.panY + (event.clientY - drag.y) / orbit.clientHeight);
    } else {
      rotate(drag.start + Math.round(dx * count));
    }
  });
  orbit.addEventListener('lostpointercapture', function () {
    drag = null;
    focusLoadedHighlight();
  });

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
    orbit.setAttribute('aria-description', 'Arrow keys rotate. Use + and − to zoom, Shift and the arrow keys to pan, and 0 to reset zoom.');
    orbit.tabIndex = 0;
    setZoom(1);
    enableLegend();
    compare();
    draw();
    showControls();
  }
  root.setAttribute('data-loading', '');
  root.querySelectorAll('.scene-choices, .scene-controls, .scene-modes').forEach(el => { el.hidden = false; });
  Object.values(posters).forEach(img => {
    img.addEventListener('load', start, { once: true });
    img.addEventListener('error', start, { once: true });
  });
  start();
})();
