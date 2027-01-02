// 20-room 360-degree Scene Explorer with lazy-loaded 5x5 WebP sheets, class highlights, and live telemetry (CSP-safe, zero innerHTML)
(function () {
  'use strict';

  var root = document.querySelector('.explorer');
  if (!root) return;

  var scriptSrc = document.currentScript ? document.currentScript.src : window.location.href;
  var scenesAssetBase = new URL('../assets/scenes/', scriptSrc);
  var scenesDataUrl = new URL('../data/scenes.json?v=2', scriptSrc);
  var areasDataUrl = new URL('../data/areas.json', scriptSrc);

  var orbit = root.querySelector('.scene-orbit');
  var split = root.querySelector('.scene-split');
  var divider = root.querySelector('.scene-divider');
  var hint = root.querySelector('[role="status"]');
  var rotateHint = hint ? hint.textContent : 'Drag to rotate';
  var zoomButtons = root.querySelectorAll('.scene-zoom button');
  var zoomOut = zoomButtons[0];
  var resetZoom = zoomButtons[1];
  var zoomIn = zoomButtons[2];
  var zoomLabel = resetZoom.querySelector('span');
  var modes = root.querySelectorAll('[data-mode]');
  var layers = {
    rgb: orbit.querySelector('.scene-rgb'),
    gt: orbit.querySelector('.scene-labels')
  };
  var overlay = document.createElement('div');
  var posters = {
    rgb: layers.rgb.firstElementChild,
    gt: layers.gt.firstElementChild
  };
  var keyList = root.querySelector('.scene-key');
  var roomListEl = document.getElementById('sceneList');
  var filterButtons = root.querySelectorAll('[data-room-filter]');
  var telemetryEl = document.getElementById('sceneTelemetry');

  var MAX_ZOOM = 3;
  var ZOOM_STEP = 0.5;
  var FRAME_COUNT = 25;

  var FALLBACK_SCENES = {
    classes: {
      duct: { label: 'Ducts', swatch: '#0000f1' },
      tank: { label: 'Tanks', swatch: '#f5bb00' },
      beam: { label: 'Rectangular beams', swatch: '#d6ec11' },
      pipe: { label: 'Pipes', swatch: '#74ef09' }
    },
    rooms: [
      {
        id: 'gallery',
        name: 'Service Gallery',
        area: 2,
        areaLabel: 'Area 2',
        split: 'train',
        splitBadge: 'Train',
        points: 79592442,
        maxDim: 81.04,
        initialFrame: 17,
        highlights: ['duct', 'beam', 'pipe']
      },
      {
        id: 'tank',
        name: '93m Tank Area',
        area: 3,
        areaLabel: 'Area 3',
        split: 'train',
        splitBadge: 'Train',
        points: 61924311,
        maxDim: 30.84,
        initialFrame: 6,
        highlights: ['tank', 'beam', 'pipe']
      }
    ]
  };

  var metaClasses = FALLBACK_SCENES.classes;
  var rooms = FALLBACK_SCENES.rooms.slice();
  var roomsById = {};
  var areasByNum = {};
  var areaClassMeta = {};
  var frames = { gallery: 17, tank: 6 };

  var initialScene = 'gallery';
  var initialFrame = 17;
  var scene = initialScene;
  var mode = root.dataset.view || 'split';
  var activeFilter = 'all';
  var displayed = { scene: scene, mode: mode, frame: initialFrame };
  var pending = null;
  var highlight = null;
  var drag = null;
  var instruction = rotateHint;
  var zoom = 1;
  var anchor = { x: 0, y: 0 };
  var panX = 0;
  var panY = 0;
  var initialized = false;

  function indexRooms(list) {
    roomsById = {};
    list.forEach(function (r) {
      roomsById[r.id] = r;
      if (typeof frames[r.id] !== 'number') {
        frames[r.id] = typeof r.initialFrame === 'number' ? r.initialFrame : 0;
      }
    });
  }

  indexRooms(rooms);

  function makeEl(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function formatMillion(n) {
    return (n / 1e6).toFixed(1) + 'M pts';
  }

  function zoomAnchor() {
    var fallback = { x: 0, y: displayed.scene === 'gallery' ? -0.1 : 0.0 };
    var image = highlight && highlight.image;
    if (!image || !image.isConnected || displayed.mode === 'rgb') return fallback;
    var canvas = document.createElement('canvas');
    var w = (canvas.width = 64);
    var h = (canvas.height = 36);
    var ctx = canvas.getContext('2d');
    if (!ctx) return fallback;
    var fw = image.naturalWidth / 5;
    var fh = image.naturalHeight / 5;
    ctx.drawImage(image, (displayed.frame % 5) * fw, Math.floor(displayed.frame / 5) * fh, fw, fh, 0, 0, w, h);
    var pixels;
    try {
      pixels = ctx.getImageData(0, 0, w, h).data;
    } catch (e) {
      return fallback;
    }
    var edge = displayed.mode === 'split' ? split.valueAsNumber / 100 : 0;
    var cells = [];
    for (var k = 0; k < 12; k++) cells.push({ x: 0, y: 0, weight: 0 });
    for (var i = 0; i < w * h; i++) {
      var u = ((i % w) + 0.5) / w;
      if (u < edge) continue;
      var v = (Math.floor(i / w) + 0.5) / h;
      var cell = cells[Math.floor(v * 3) * 4 + Math.floor(u * 4)];
      var alpha = pixels[i * 4 + 3];
      cell.x += alpha * u;
      cell.y += alpha * v;
      cell.weight += alpha;
    }
    var best = cells.reduce(function (a, b) { return a.weight >= b.weight ? a : b; });
    if (!best.weight) return fallback;
    return {
      x: (MAX_ZOOM * (best.x / best.weight - 0.5) - edge / 2) / (MAX_ZOOM - 1),
      y: MAX_ZOOM * (best.y / best.weight - 0.5) / (MAX_ZOOM - 1)
    };
  }

  function positionView(x, y) {
    var limit = (zoom - 1) / 2;
    panX = Math.max(-limit, Math.min(limit, x));
    panY = Math.max(-limit, Math.min(limit, y));
    orbit.style.setProperty(
      '--magnify',
      zoom === 1 ? 'none' : 'translate(' + (panX * 100) + '%, ' + (panY * 100) + '%) scale(' + zoom + ')'
    );
  }

  function pan(x, y) {
    if (highlight) highlight.focusOnLoad = false;
    positionView(x, y);
  }

  function focusLoadedHighlight() {
    if (!highlight || !highlight.focusOnLoad || !highlight.image.isConnected || drag) return;
    highlight.focusOnLoad = false;
    if (zoom === 1) return;
    anchor = zoomAnchor();
    positionView(anchor.x * (1 - zoom), anchor.y * (1 - zoom));
  }

  function setZoom(value) {
    var focused = root.querySelector('.scene-zoom button:focus-visible');
    var next = Math.max(1, Math.min(MAX_ZOOM, value));
    var factor = next / zoom;
    if (zoom === 1 && next > 1) {
      anchor = zoomAnchor();
      if (highlight && !highlight.image.isConnected) highlight.focusOnLoad = true;
    }
    zoom = next;
    drag = null;
    positionView(panX * factor + anchor.x * (1 - factor), panY * factor + anchor.y * (1 - factor));
    orbit.toggleAttribute('data-zoomed', zoom > 1);
    zoomOut.disabled = resetZoom.disabled = zoom === 1;
    zoomIn.disabled = zoom === MAX_ZOOM;
    zoomLabel.textContent = zoom + '×';
    resetZoom.setAttribute('aria-label', 'Reset zoom, currently ' + zoomLabel.textContent);
    instruction = zoom === 1 ? rotateHint : 'Drag to pan';
    if (!pending && hint) hint.textContent = instruction;
    if (focused && focused.disabled) orbit.focus({ preventScroll: true });
  }

  function clearHighlight() {
    if (!highlight) return;
    highlight.image.remove();
    highlight.button.setAttribute('aria-pressed', 'false');
    highlight = null;
  }

  function toggleHighlight(button, kind) {
    var selected = highlight && highlight.button === button;
    clearHighlight();
    if (selected) return;

    var image = new Image();
    image.alt = '';
    image.draggable = false;
    image.className = 'scene-sheet scene-highlight';
    highlight = { button: button, image: image, focusOnLoad: false };
    button.setAttribute('aria-pressed', 'true');
    if (!pending && hint) hint.textContent = instruction;
    image.src = new URL('highlights/' + displayed.scene + '/' + kind + '.webp', scenesAssetBase).href;
    image.decode().then(function () {
      if (!highlight || highlight.image !== image) return;
      overlay.append(image);
      focusLoadedHighlight();
    }).catch(function () {
      if (!highlight || highlight.image !== image) return;
      clearHighlight();
      if (!pending && hint) hint.textContent = 'Highlight unavailable.';
    });
  }

  function renderHighlightLegend(room) {
    if (!keyList) return;
    keyList.textContent = '';
    var list = (room && room.highlights) ? room.highlights : [];
    list.forEach(function (kind) {
      var info = metaClasses[kind] || { label: kind, swatch: '#74ef09' };
      var li = document.createElement('li');
      li.dataset.class = kind;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.title = 'Highlight ' + info.label.toLowerCase();
      btn.setAttribute('aria-pressed', 'false');
      var dot = document.createElement('span');
      dot.setAttribute('role', 'img');
      dot.setAttribute('aria-label', info.label + ' color');
      dot.style.backgroundColor = info.swatch;
      btn.appendChild(dot);
      btn.appendChild(document.createTextNode(info.label));
      btn.addEventListener('click', function () {
        toggleHighlight(btn, kind);
      });
      li.appendChild(btn);
      keyList.appendChild(li);
    });
  }

  function renderTelemetry(room) {
    if (!telemetryEl || !room) return;
    telemetryEl.textContent = '';

    var head = makeEl('div', 'telemetry-head');
    var titleGroup = document.createElement('div');
    titleGroup.appendChild(makeEl('strong', 'telemetry-title', room.name));
    titleGroup.appendChild(makeEl('span', 'telemetry-sub', ' · ' + room.areaLabel));
    head.appendChild(titleGroup);

    var pillClass = room.split === 'test'
      ? 'split-label split-test'
      : (room.splitBadge.indexOf('Val') !== -1 ? 'split-label split-val' : 'split-label split-train');
    head.appendChild(makeEl('span', pillClass, room.splitBadge));
    telemetryEl.appendChild(head);

    var metrics = makeEl('div', 'telemetry-stats');
    var m1 = makeEl('span', 'mono', (room.points / 1e6).toFixed(2) + 'M room pts');
    var m2 = makeEl('span', 'mono', room.maxDim.toFixed(1) + ' m span');
    var areaLink = makeEl('a', 'inline-link', 'Inspect ' + room.areaLabel + ' distribution');
    areaLink.href = 'dataset.html?area=' + room.area + '#distribution';
    metrics.appendChild(m1);
    metrics.appendChild(document.createTextNode(' · '));
    metrics.appendChild(m2);
    metrics.appendChild(document.createTextNode(' · '));
    metrics.appendChild(areaLink);
    telemetryEl.appendChild(metrics);

    if (room.scanNote) {
      telemetryEl.appendChild(makeEl('p', 'telemetry-note', room.scanNote));
    }

    var areaData = areasByNum[room.area];
    if (!areaData) return;

    var counts = areaData.countsK;
    var areaTotalK = 0;
    var ranked = [];
    Object.keys(counts).forEach(function (k) {
      var val = counts[k] || 0;
      areaTotalK += val;
      if (val > 0) ranked.push({ key: k, val: val });
    });
    ranked.sort(function (a, b) { return b.val - a.val; });

    if (areaTotalK > 0) {
      var mixWrap = makeEl('div', 'class-mix-wrap');
      mixWrap.appendChild(makeEl('div', 'class-mix-caption', room.areaLabel + ' semantic class mix (' + ranked.length + '/12 classes present):'));

      var track = makeEl('div', 'class-mix-track');
      var topItems = ranked.slice(0, 5);
      var restK = ranked.slice(5).reduce(function (s, item) { return s + item.val; }, 0);
      topItems.forEach(function (item) {
        var meta = areaClassMeta[item.key] || { hex: '#64748b', abbr: item.key, name: item.key };
        var seg = document.createElement('span');
        seg.className = 'class-mix-seg';
        seg.style.width = ((item.val / areaTotalK) * 100).toFixed(2) + '%';
        seg.style.backgroundColor = meta.hex;
        seg.title = meta.name + ': ' + ((item.val / areaTotalK) * 100).toFixed(1) + '%';
        track.appendChild(seg);
      });
      if (restK > 0) {
        var restSeg = document.createElement('span');
        restSeg.className = 'class-mix-seg class-mix-rest';
        restSeg.style.width = ((restK / areaTotalK) * 100).toFixed(2) + '%';
        restSeg.title = 'Other classes: ' + ((restK / areaTotalK) * 100).toFixed(1) + '%';
        track.appendChild(restSeg);
      }
      mixWrap.appendChild(track);

      var labels = makeEl('div', 'class-mix-labels');
      ranked.slice(0, 4).forEach(function (item) {
        var meta = areaClassMeta[item.key] || { swatch: '', abbr: item.key };
        var chip = makeEl('span', 'class-mix-chip');
        var dot = makeEl('span', 'class-dot ' + (meta.swatch || ''));
        chip.appendChild(dot);
        chip.appendChild(document.createTextNode(meta.abbr + ' ' + ((item.val / areaTotalK) * 100).toFixed(0) + '%'));
        labels.appendChild(chip);
      });
      if (ranked.length > 4) {
        labels.appendChild(makeEl('span', 'text-muted mono', '+' + (ranked.length - 4) + ' more'));
      }
      mixWrap.appendChild(labels);
      telemetryEl.appendChild(mixWrap);
    }
  }

  function renderRoomList() {
    if (!roomListEl) return;
    roomListEl.textContent = '';

    var visible = rooms.filter(function (r) {
      if (activeFilter === 'all') return true;
      return r.split === activeFilter;
    });

    var frag = document.createDocumentFragment();
    visible.forEach(function (r) {
      var btn = makeEl('button', 'room-item');
      btn.type = 'button';
      btn.dataset.scene = r.id;
      btn.setAttribute('aria-pressed', r.id === scene ? 'true' : 'false');

      var top = makeEl('span', 'room-item-top');
      top.appendChild(makeEl('span', 'room-item-name', r.name));
      var badgeCls = r.split === 'test'
        ? 'split-label split-test'
        : (r.splitBadge.indexOf('Val') !== -1 ? 'split-label split-val' : 'split-label split-train');
      top.appendChild(makeEl('span', badgeCls, r.splitBadge));
      btn.appendChild(top);

      var sub = makeEl('span', 'room-item-meta mono', r.areaLabel + ' · ' + formatMillion(r.points) + ' · ' + r.maxDim.toFixed(0) + 'm');
      btn.appendChild(sub);

      btn.addEventListener('click', function () {
        scene = r.id;
        update();
      });
      frag.appendChild(btn);
    });
    roomListEl.appendChild(frag);
  }

  function syncRoomListSelection() {
    if (!roomListEl) return;
    roomListEl.querySelectorAll('.room-item').forEach(function (btn) {
      var active = btn.dataset.scene === scene;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function compare() {
    var value = split.valueAsNumber;
    root.style.setProperty('--split', value + '%');
    root.toggleAttribute('data-all-rgb', value === 100);
    split.setAttribute('aria-valuetext', value + '% RGB scan, ' + (100 - value) + '% class labels');
  }

  function draw() {
    var frame = frames[scene] || 0;
    var x = -20 * (frame % 5);
    var y = -20 * Math.floor(frame / 5);
    orbit.style.setProperty('--camera', 'translate(' + x + '%, ' + y + '%)');
    orbit.setAttribute('aria-valuenow', String(frame + 1));
    orbit.setAttribute('aria-valuetext', 'View ' + (frame + 1) + ' of ' + FRAME_COUNT);
    displayed = { scene: scene, mode: mode, frame: frame };
  }

  function showControls() {
    root.dataset.view = mode;
    split.hidden = divider.hidden = mode !== 'split';
    modes.forEach(function (btn) {
      btn.setAttribute('aria-pressed', btn.dataset.mode === mode ? 'true' : 'false');
    });
    syncRoomListSelection();
    var roomObj = roomsById[scene] || rooms[0];
    renderTelemetry(roomObj);
    var modeBtn = root.querySelector('[data-mode][aria-pressed="true"]');
    var colorsLabel = modeBtn ? modeBtn.textContent : mode;
    orbit.setAttribute('aria-label', (roomObj ? roomObj.name : scene) + ' rotation, ' + colorsLabel);
  }

  function imageFor(kind, openingView) {
    var active = layers[kind].firstElementChild;
    if (active && active.dataset.room === scene) return active;
    if (openingView && scene === initialScene && posters[kind].naturalWidth) return posters[kind];
    var img = new Image();
    img.className = 'scene-sheet';
    img.dataset.room = scene;
    img.alt = '';
    img.draggable = false;
    img.src = new URL(scene + '-' + kind + '.webp', scenesAssetBase).href;
    return img;
  }

  function update() {
    var openingView = scene === initialScene && frames[scene] === initialFrame;
    if (pending && pending.scene === scene && pending.mode === mode && pending.openingView === openingView) return Promise.resolve();
    var kinds = mode === 'split' ? ['rgb', 'gt'] : [mode];
    var images = kinds.map(function (kind) { return imageFor(kind, openingView); });
    var incoming = images.filter(function (img) { return !img.isConnected; });
    pending = null;

    function commit() {
      var sceneChanged = scene !== displayed.scene;
      if (!initialized) ensureInitialized();
      if (sceneChanged) {
        clearHighlight();
        setZoom(1);
        renderHighlightLegend(roomsById[scene]);
      }
      if (hint && hint.textContent !== instruction) hint.textContent = instruction;
      if (sceneChanged || mode !== displayed.mode) showControls();
      draw();
    }

    if (incoming.length) {
      var job = { scene: scene, mode: mode, openingView: openingView };
      pending = job;
      if (hint) hint.textContent = 'Loading 360° view…';
      return Promise.all(incoming.map(function (img) { return img.decode(); })).then(function () {
        if (pending !== job) return;
        pending = null;
        kinds.forEach(function (kind, i) {
          var current = layers[kind].firstElementChild;
          if (current !== images[i]) current.replaceWith(images[i]);
        });
        commit();
      }).catch(function () {
        if (pending !== job) return;
        pending = null;
        scene = displayed.scene;
        mode = displayed.mode;
        frames[scene] = displayed.frame;
        if (hint) hint.textContent = 'View unavailable. Try again.';
      });
    }

    commit();
    return Promise.resolve();
  }

  function rotate(frame) {
    var next = ((frame % FRAME_COUNT) + FRAME_COUNT) % FRAME_COUNT;
    if (next === frames[scene]) return;
    frames[scene] = next;
    update();
  }

  modes.forEach(function (btn) {
    btn.addEventListener('click', function () {
      mode = btn.dataset.mode;
      update();
    });
  });

  split.addEventListener('input', compare);

  root.querySelectorAll('.scene-rotation button').forEach(function (btn) {
    btn.addEventListener('click', function () {
      rotate((frames[scene] || 0) + Number(btn.value));
    });
  });

  zoomOut.addEventListener('click', function () { setZoom(zoom - ZOOM_STEP); });
  zoomIn.addEventListener('click', function () { setZoom(zoom + ZOOM_STEP); });
  resetZoom.addEventListener('click', function () { setZoom(1); });

  filterButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      activeFilter = btn.dataset.roomFilter || 'all';
      filterButtons.forEach(function (b) {
        b.classList.remove('active');
        b.setAttribute('aria-pressed', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-pressed', 'true');
      renderRoomList();
      syncRoomListSelection();
    });
  });

  orbit.addEventListener('keydown', function (event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    var levels = { '+': zoom + ZOOM_STEP, '=': zoom + ZOOM_STEP, '-': zoom - ZOOM_STEP, '0': 1 };
    if (event.key in levels) {
      event.preventDefault();
      setZoom(levels[event.key]);
      return;
    }
    if (zoom > 1 && event.shiftKey && event.key.indexOf('Arrow') === 0) {
      event.preventDefault();
      var dx = { ArrowLeft: 0.1, ArrowRight: -0.1 };
      var dy = { ArrowUp: 0.1, ArrowDown: -0.1 };
      pan(panX + (dx[event.key] || 0), panY + (dy[event.key] || 0));
      return;
    }
    var frame = frames[scene] || 0;
    var keys = {
      ArrowLeft: frame - 1,
      ArrowDown: frame - 1,
      ArrowRight: frame + 1,
      ArrowUp: frame + 1,
      Home: 0,
      End: FRAME_COUNT - 1
    };
    if (!(event.key in keys)) return;
    event.preventDefault();
    rotate(keys[event.key]);
  });

  root.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') clearHighlight();
  });

  orbit.addEventListener('pointerdown', function (event) {
    if (!event.isPrimary || event.button !== 0 || root.hasAttribute('data-loading')) return;
    orbit.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start: frames[scene] || 0, panX: panX, panY: panY };
  });

  orbit.addEventListener('pointermove', function (event) {
    if (!drag || drag.id !== event.pointerId) return;
    var dx = (event.clientX - drag.x) / orbit.clientWidth;
    if (zoom > 1) {
      pan(drag.panX + dx, drag.panY + (event.clientY - drag.y) / orbit.clientHeight);
    } else {
      rotate(drag.start + Math.round(dx * FRAME_COUNT));
    }
  });

  orbit.addEventListener('lostpointercapture', function () {
    drag = null;
    focusLoadedHighlight();
  });

  function readRequestedScene() {
    try {
      var params = new URLSearchParams(window.location.search);
      var slug = params.get('scene');
      if (slug && roomsById[slug]) return slug;
    } catch (e) {
      // Ignore invalid URL query
    }
    return null;
  }

  function ensureInitialized() {
    if (initialized) return;
    initialized = true;
    overlay.className = 'scene-overlay';
    layers.gt.append(overlay);
    root.removeAttribute('data-loading');
    orbit.setAttribute('role', 'slider');
    orbit.setAttribute('aria-valuemin', '1');
    orbit.setAttribute('aria-valuemax', String(FRAME_COUNT));
    orbit.setAttribute('aria-description', 'Arrow keys rotate. Use + and minus to zoom, Shift and arrow keys to pan, and 0 to reset zoom.');
    orbit.tabIndex = 0;
    renderHighlightLegend(roomsById[scene]);
    renderRoomList();
    setZoom(1);
    compare();
    draw();
    showControls();
  }

  function start() {
    if (initialized || !posters.rgb.complete || !posters.gt.complete) return;
    if (!posters.rgb.isConnected || !posters.gt.isConnected) return;
    if (!posters.rgb.naturalWidth && !posters.gt.naturalWidth) {
      root.hidden = true;
      return;
    }
    if (!posters.rgb.naturalWidth) mode = 'gt';
    if (!posters.gt.naturalWidth) mode = 'rgb';
    ensureInitialized();
  }

  root.setAttribute('data-loading', '');
  root.querySelectorAll('.scene-controls, .scene-modes').forEach(function (el) { el.hidden = false; });
  Object.keys(posters).forEach(function (k) {
    posters[k].addEventListener('load', start, { once: true });
    posters[k].addEventListener('error', start, { once: true });
  });
  start();

  Promise.all([
    fetch(scenesDataUrl.href).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }),
    fetch(areasDataUrl.href).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
  ]).then(function (results) {
    var scData = results[0];
    var arData = results[1];
    if (scData && scData.classes) metaClasses = scData.classes;
    if (scData && Array.isArray(scData.rooms) && scData.rooms.length) {
      rooms = scData.rooms;
      indexRooms(rooms);
    }
    if (arData && Array.isArray(arData.classes)) {
      arData.classes.forEach(function (c) { areaClassMeta[c.key] = c; });
    }
    if (arData && Array.isArray(arData.areas)) {
      arData.areas.forEach(function (a) { areasByNum[a.area] = a; });
    }
    renderRoomList();
    var reqSlug = readRequestedScene();
    if (reqSlug && reqSlug !== scene) {
      scene = reqSlug;
      update();
    } else {
      renderTelemetry(roomsById[scene]);
      if (!highlight) renderHighlightLegend(roomsById[scene]);
    }
  }).catch(function () {
    renderRoomList();
    renderTelemetry(roomsById[scene]);
  });
})();
