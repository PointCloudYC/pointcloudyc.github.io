// benchmark-widgets.js — SVG Head-vs-Tail H-IoU Scatter Plot + Head-to-Head Comparator (pure DOM/SVG, CSP-safe)
(function () {
  'use strict';

  var scatterContainer = document.getElementById('scatterContainer');
  var comparatorContainer = document.getElementById('comparatorContainer');
  if (!scatterContainer || !comparatorContainer) return;

  var scriptSrc = document.currentScript ? document.currentScript.src : window.location.href;
  var DATA_URL = new URL('../data/leaderboard.json?v=2', scriptSrc).href;
  var SVG_NS = 'http://www.w3.org/2000/svg';

  var HEAD_KEYS = ['RBeam', 'Pipe', 'Duct'];
  var COMMON_KEYS = ['Tank', 'IBeam'];
  var TAIL_KEYS = ['Flange', 'Valve', 'Elbow', 'Tee', 'Pump', 'Reducer', 'Strainer'];
  var ORDERED_CLASSES = [
    { key: 'RBeam', label: 'Rectangular Beam', tier: 'Head' },
    { key: 'Pipe', label: 'Pipe', tier: 'Head' },
    { key: 'Duct', label: 'Duct', tier: 'Head' },
    { key: 'Tank', label: 'Tank', tier: 'Common' },
    { key: 'IBeam', label: 'I-Beam', tier: 'Common' },
    { key: 'Flange', label: 'Flange', tier: 'Tail' },
    { key: 'Valve', label: 'Valve', tier: 'Tail' },
    { key: 'Elbow', label: 'Elbow', tier: 'Tail' },
    { key: 'Tee', label: 'Tee', tier: 'Tail' },
    { key: 'Pump', label: 'Pump', tier: 'Tail' },
    { key: 'Reducer', label: 'Reducer', tier: 'Tail' },
    { key: 'Strainer', label: 'Strainer', tier: 'Tail' }
  ];

  var LABEL_OFFSETS = {
    'Boundary-CB|100%': { dx: -8, dy: -10, anchor: 'end' },
    'KPConv|100%': { dx: 10, dy: -5, anchor: 'start' },
    'PosPool|100%': { dx: -10, dy: 4, anchor: 'end' },
    'ResPointNet++|100%': { dx: -10, dy: 12, anchor: 'end' },
    'PTv3|100%': { dx: -9, dy: -9, anchor: 'end' },
    'SQN|0.1%': { dx: -9, dy: -7, anchor: 'end' },
    'RandLA-Net|100%': { dx: -9, dy: 12, anchor: 'end' },
    'SQN|0.01%': { dx: 0, dy: -10, anchor: 'middle' },
    'Point-SAM (Oracle)|0% (zero-shot)': { dx: 9, dy: -6, anchor: 'start' },
    'Point-SAM (One-vs-Rest)|0% (zero-shot)': { dx: 9, dy: 5, anchor: 'start' },
    'GrowSP|0%': { dx: 10, dy: 4, anchor: 'start' }
  };

  var entries = [];
  var pointGroups = [];
  var selectedIdxA = 0;
  var selectedIdxB = 10;

  var readoutEl = document.getElementById('scatterReadout');
  var selA = document.getElementById('cmpSelectA');
  var selB = document.getElementById('cmpSelectB');
  var presetBtns = document.querySelectorAll('[data-cmp-preset]');
  var deltaGridEl = document.getElementById('cmpDeltaGrid');
  var divergeListEl = document.getElementById('cmpDivergeList');

  function makeEl(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function svgEl(tag, attrs) {
    var el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) { el.setAttribute(k, String(attrs[k])); });
    }
    return el;
  }

  function meanForKeys(pc, keys) {
    if (!pc) return 0;
    var sum = 0;
    keys.forEach(function (k) { sum += pc[k] || 0; });
    return sum / keys.length;
  }

  function enrich(raw) {
    return raw
      .filter(function (e) { return e && e.per_class && typeof e.per_class === 'object'; })
      .map(function (e, idx) {
      var head = meanForKeys(e.per_class, HEAD_KEYS);
      var common = meanForKeys(e.per_class, COMMON_KEYS);
      var tail = meanForKeys(e.per_class, TAIL_KEYS);
      var hiou = (head + tail > 0) ? (2 * head * tail) / (head + tail) : 0;
      return {
        idx: idx,
        key: e.method + '|' + e.labels,
        displayName: e.labels === '100%' || e.labels.indexOf('0%') === 0 ? e.method : e.method + ' (' + e.labels + ')',
        method: e.method,
        paradigm: e.paradigm,
        labels: e.labels,
        miou: e.miou,
        head: head,
        common: common,
        tail: tail,
        hiou: hiou,
        per_class: e.per_class
      };
    });
  }

  function paradigmClass(p) {
    if (p === 'Fully-Supervised') return 'pt-full';
    if (p === 'Weakly-Supervised') return 'pt-weak';
    if (p === 'Unsupervised') return 'pt-unsup';
    return 'pt-found';
  }

  function renderScatter() {
    scatterContainer.textContent = '';

    var W = 600;
    var H = 370;
    var pad = { left: 54, right: 20, top: 20, bottom: 48 };
    var pw = W - pad.left - pad.right;
    var ph = H - pad.top - pad.bottom;

    var xMin = 25;
    var xMax = 102;
    var yMin = 0;
    var yMax = 36;

    function sx(x) { return pad.left + ((x - xMin) / (xMax - xMin)) * pw; }
    function sy(y) { return pad.top + ph - ((y - yMin) / (yMax - yMin)) * ph; }

    var svg = svgEl('svg', {
      viewBox: '0 0 ' + W + ' ' + H,
      class: 'scatter-svg',
      role: 'group',
      'aria-label': 'Scatter plot of Head mIoU versus Tail mIoU with iso-H-IoU contour curves across 11 benchmark settings'
    });

    // Grid lines
    [40, 60, 80, 100].forEach(function (xv) {
      svg.appendChild(svgEl('line', {
        x1: sx(xv).toFixed(1), y1: pad.top, x2: sx(xv).toFixed(1), y2: pad.top + ph,
        class: 'scatter-grid'
      }));
      var xt = svgEl('text', { x: sx(xv).toFixed(1), y: pad.top + ph + 18, 'text-anchor': 'middle', class: 'scatter-axis-tick' });
      xt.textContent = xv + '%';
      svg.appendChild(xt);
    });

    [0, 10, 20, 30].forEach(function (yv) {
      svg.appendChild(svgEl('line', {
        x1: pad.left, y1: sy(yv).toFixed(1), x2: pad.left + pw, y2: sy(yv).toFixed(1),
        class: 'scatter-grid'
      }));
      var yt = svgEl('text', { x: pad.left - 8, y: (sy(yv) + 4).toFixed(1), 'text-anchor': 'end', class: 'scatter-axis-tick' });
      yt.textContent = yv + '%';
      svg.appendChild(yt);
    });

    // Iso-H-IoU dashed contours
    [10, 20, 30, 40, 50].forEach(function (iso) {
      var pts = [];
      for (var x = xMin; x <= xMax; x += 1.5) {
        var denom = 2 * x - iso;
        if (denom <= 0.1) continue;
        var y = (iso * x) / denom;
        if (y >= yMin && y <= yMax) pts.push(sx(x).toFixed(1) + ',' + sy(y).toFixed(1));
      }
      if (pts.length > 2) {
        svg.appendChild(svgEl('polyline', {
          points: pts.join(' '),
          fill: 'none',
          class: 'scatter-contour'
        }));
        var lastX = xMax;
        var lastY = (iso * lastX) / (2 * lastX - iso);
        if (lastY <= yMax) {
          var lbl = svgEl('text', {
            x: (sx(lastX) - 3).toFixed(1),
            y: (sy(lastY) - 4).toFixed(1),
            'text-anchor': 'end',
            class: 'scatter-contour-label'
          });
          lbl.textContent = 'H=' + iso;
          svg.appendChild(lbl);
        }
      }
    });

    // Axis frame and labels
    svg.appendChild(svgEl('rect', {
      x: pad.left, y: pad.top, width: pw, height: ph,
      fill: 'none', class: 'scatter-frame'
    }));

    var xLab = svgEl('text', { x: (pad.left + pw / 2).toFixed(1), y: H - 8, 'text-anchor': 'middle', class: 'scatter-axis-title' });
    xLab.textContent = 'Head mIoU (%) — RBeam, Pipe, Duct';
    svg.appendChild(xLab);

    var yLab = svgEl('text', {
      x: 15, y: (pad.top + ph / 2).toFixed(1),
      'text-anchor': 'middle',
      transform: 'rotate(-90 15 ' + (pad.top + ph / 2).toFixed(1) + ')',
      class: 'scatter-axis-title'
    });
    yLab.textContent = 'Tail mIoU (%) — 7 Rare Classes';
    svg.appendChild(yLab);

    // Points
    pointGroups = [];
    entries.forEach(function (e) {
      var cx = sx(e.head);
      var cy = sy(e.tail);
      var off = LABEL_OFFSETS[e.key] || { dx: 8, dy: 4, anchor: 'start' };

      var g = svgEl('g', {
        class: 'scatter-point ' + paradigmClass(e.paradigm),
        tabindex: '0',
        role: 'button',
        'aria-label': e.displayName + ': mIoU ' + e.miou.toFixed(2) + '%, Head ' + e.head.toFixed(2) + '%, Tail ' + e.tail.toFixed(2) + '%, H-IoU ' + e.hiou.toFixed(2) + '%'
      });

      var ring = svgEl('circle', {
        cx: cx.toFixed(1), cy: cy.toFixed(1), r: '10',
        fill: 'none', class: 'scatter-ring'
      });
      g.appendChild(ring);

      g.appendChild(svgEl('circle', {
        cx: cx.toFixed(1), cy: cy.toFixed(1), r: '5.5',
        class: 'scatter-dot'
      }));

      var shortName = e.displayName.replace('Point-SAM ', 'P-SAM ').replace('One-vs-Rest', 'OvR');
      var txt = svgEl('text', {
        x: (cx + off.dx).toFixed(1),
        y: (cy + off.dy).toFixed(1),
        'text-anchor': off.anchor,
        class: 'scatter-point-label'
      });
      txt.textContent = shortName;
      g.appendChild(txt);

      function updateReadout() {
        if (!readoutEl) return;
        readoutEl.textContent = e.displayName + ' (' + e.paradigm + ') — mIoU ' + e.miou.toFixed(2)
          + '% · Head ' + e.head.toFixed(2) + '% · Tail ' + e.tail.toFixed(2)
          + '% · H-IoU ' + e.hiou.toFixed(2) + '%';
      }

      function pickAsA() {
        updateReadout();
        if (selA) {
          selectedIdxA = e.idx;
          selA.value = String(e.idx);
          syncPresets();
          renderComparator();
          syncScatterSelection();
        }
      }

      g.addEventListener('mouseenter', updateReadout);
      g.addEventListener('focus', updateReadout);
      g.addEventListener('click', pickAsA);
      g.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          pickAsA();
        }
      });

      pointGroups.push({ idx: e.idx, group: g, ring: ring });
      svg.appendChild(g);
    });

    scatterContainer.appendChild(svg);
    syncScatterSelection();
  }

  function syncScatterSelection() {
    pointGroups.forEach(function (item) {
      var active = item.idx === selectedIdxA || item.idx === selectedIdxB;
      item.group.classList.toggle('is-selected', active);
      item.ring.setAttribute('display', active ? 'inline' : 'none');
    });
  }

  function findIndex(methodSub, labelSub) {
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].method.indexOf(methodSub) !== -1 && (!labelSub || entries[i].labels.indexOf(labelSub) !== -1)) {
        return i;
      }
    }
    return 0;
  }

  function syncPresets() {
    var curA = entries[selectedIdxA];
    var curB = entries[selectedIdxB];
    if (!curA || !curB) return;
    presetBtns.forEach(function (btn) {
      var p = btn.dataset.cmpPreset;
      var active = false;
      if (p === 'domain-gap') active = curA.method === 'Boundary-CB' && curB.method === 'Point-SAM (One-vs-Rest)';
      if (p === 'transformer') active = curA.method === 'PTv3' && curB.method === 'Boundary-CB';
      if (p === 'sparse-win') active = curA.method === 'SQN' && curA.labels === '0.1%' && curB.method === 'RandLA-Net';
      if (p === 'long-tail') active = curA.method === 'Boundary-CB' && curB.method === 'ResPointNet++';
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function applyPreset(preset) {
    if (preset === 'domain-gap') {
      selectedIdxA = findIndex('Boundary-CB');
      selectedIdxB = findIndex('Point-SAM (One-vs-Rest)');
    } else if (preset === 'transformer') {
      selectedIdxA = findIndex('PTv3');
      selectedIdxB = findIndex('Boundary-CB');
    } else if (preset === 'sparse-win') {
      selectedIdxA = findIndex('SQN', '0.1%');
      selectedIdxB = findIndex('RandLA-Net');
    } else if (preset === 'long-tail') {
      selectedIdxA = findIndex('Boundary-CB');
      selectedIdxB = findIndex('ResPointNet++');
    }
    if (selA) selA.value = String(selectedIdxA);
    if (selB) selB.value = String(selectedIdxB);
    syncPresets();
    renderComparator();
    syncScatterSelection();
  }

  function formatDelta(d) {
    return (d > 0 ? '+' : '') + d.toFixed(2) + ' pp';
  }

  function renderComparator() {
    var a = entries[selectedIdxA];
    var b = entries[selectedIdxB];
    if (!a || !b || !a.per_class || !b.per_class) return;

    if (deltaGridEl) {
      deltaGridEl.textContent = '';
      var stats = [
        { label: 'mIoU', val: a.miou - b.miou },
        { label: 'Head (3)', val: a.head - b.head },
        { label: 'Tail (7)', val: a.tail - b.tail },
        { label: 'H-IoU', val: a.hiou - b.hiou }
      ];
      stats.forEach(function (st) {
        var box = makeEl('div', 'delta-stat');
        box.appendChild(makeEl('span', 'delta-stat-label', st.label));
        var cls = st.val > 0.05 ? 'delta-pos' : (st.val < -0.05 ? 'delta-neg' : 'delta-flat');
        box.appendChild(makeEl('span', 'delta-stat-val mono ' + cls, formatDelta(st.val)));
        deltaGridEl.appendChild(box);
      });
    }

    if (divergeListEl) {
      divergeListEl.textContent = '';
      var frag = document.createDocumentFragment();
      ORDERED_CLASSES.forEach(function (cls) {
        var va = a.per_class[cls.key] || 0;
        var vb = b.per_class[cls.key] || 0;
        var delta = va - vb;
        var row = makeEl('div', 'diverge-row');

        var nameCol = makeEl('div', 'diverge-class');
        nameCol.appendChild(makeEl('span', '', cls.key));
        nameCol.appendChild(makeEl('span', 'diverge-tier', cls.tier));
        row.appendChild(nameCol);

        row.appendChild(makeEl('span', 'diverge-score mono', va.toFixed(1)));

        var track = makeEl('div', 'diverge-track');
        track.appendChild(makeEl('span', 'diverge-zero'));
        var widthPct = Math.min(50, Math.abs(delta) * 0.5);
        var bar = makeEl('span', 'diverge-bar ' + (delta >= 0 ? 'pos' : 'neg'));
        bar.style.width = widthPct.toFixed(1) + '%';
        if (delta >= 0) bar.style.left = '50%';
        else bar.style.right = '50%';
        track.appendChild(bar);
        row.appendChild(track);

        row.appendChild(makeEl('span', 'diverge-score mono', vb.toFixed(1)));

        var dCls = delta > 0.05 ? 'delta-pos' : (delta < -0.05 ? 'delta-neg' : 'delta-flat');
        row.appendChild(makeEl('span', 'diverge-delta mono ' + dCls, (delta > 0 ? '+' : '') + delta.toFixed(1)));

        frag.appendChild(row);
      });
      divergeListEl.appendChild(frag);
    }
  }

  function populateSelects() {
    [selA, selB].forEach(function (selectEl) {
      if (!selectEl) return;
      selectEl.textContent = '';
      entries.forEach(function (e) {
        var opt = document.createElement('option');
        opt.value = String(e.idx);
        opt.textContent = e.displayName + ' (' + e.miou.toFixed(2) + '%)';
        selectEl.appendChild(opt);
      });
    });

    if (selA) {
      selA.addEventListener('change', function () {
        selectedIdxA = Number(selA.value);
        syncPresets();
        renderComparator();
        syncScatterSelection();
      });
    }
    if (selB) {
      selB.addEventListener('change', function () {
        selectedIdxB = Number(selB.value);
        syncPresets();
        renderComparator();
        syncScatterSelection();
      });
    }

    presetBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyPreset(btn.dataset.cmpPreset);
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    fetch(DATA_URL)
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (data) {
        entries = enrich(data.entries || []);
        if (!entries.length) {
          if (readoutEl) readoutEl.textContent = 'Per-class metrics unavailable for scatter comparison.';
          return;
        }
        populateSelects();
        renderScatter();
        applyPreset('domain-gap');
      })
      .catch(function (err) {
        if (readoutEl) readoutEl.textContent = 'Could not load benchmark charts: ' + err.message;
      });
  });
})();
