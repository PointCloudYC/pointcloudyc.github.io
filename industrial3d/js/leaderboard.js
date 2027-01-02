/* Leaderboard: fetch JSON, compute tier metrics, render, sort, filter (pure DOM, zero innerHTML) */
(function () {
  'use strict';

  var DATA_URL = 'data/leaderboard.json?v=2';

  var PARADIGM_COLORS = {
    'Fully-Supervised': 'paradigm-full',
    'Weakly-Supervised': 'paradigm-weak',
    'Unsupervised': 'paradigm-unsup',
    'Foundation Model': 'paradigm-found'
  };

  var TIER_GROUPS = [
    {
      label: 'Head (77.9%)',
      className: 'group-head',
      cols: [
        { key: 'RBeam', abbr: 'Rbm', title: 'Rectangular Beam (32.6%)' },
        { key: 'Pipe',  abbr: 'Pipe', title: 'Pipe (24.2%)' },
        { key: 'Duct',  abbr: 'Dct', title: 'Duct (21.1%)' }
      ]
    },
    {
      label: 'Common (13.5%)',
      className: 'group-common',
      cols: [
        { key: 'Tank',  abbr: 'Tank', title: 'Tank (7.9%)' },
        { key: 'IBeam', abbr: 'Ibm', title: 'I-Beam (5.7%)' }
      ]
    },
    {
      label: 'Tail (<3% each)',
      className: 'group-tail',
      cols: [
        { key: 'Flange',   abbr: 'Flg', title: 'Flange (2.5%)' },
        { key: 'Valve',    abbr: 'Val', title: 'Valve (1.8%)' },
        { key: 'Elbow',    abbr: 'Elb', title: 'Elbow (1.6%)' },
        { key: 'Tee',      abbr: 'Tee', title: 'Tee (1.3%)' },
        { key: 'Pump',     abbr: 'Pmp', title: 'Pump (1.0%)' },
        { key: 'Reducer',  abbr: 'Rdr', title: 'Reducer (0.18%)' },
        { key: 'Strainer', abbr: 'Str', title: 'Strainer (0.15%)' }
      ]
    }
  ];

  var HEAD_KEYS = ['RBeam', 'Pipe', 'Duct'];
  var COMMON_KEYS = ['Tank', 'IBeam'];
  var TAIL_KEYS = ['Flange', 'Valve', 'Elbow', 'Tee', 'Pump', 'Reducer', 'Strainer'];
  var SORT_LABELS = {
    method: 'method',
    paradigm: 'paradigm',
    labels: 'labels',
    miou: 'mIoU',
    headMiou: 'Head mIoU',
    tailMiou: 'Tail mIoU',
    hIou: 'H-IoU',
    oa: 'OA',
    year: 'year'
  };

  var allEntries = [];
  var sortCol = 'miou';
  var sortDir = 'desc';
  var activeFilter = 'All';

  function meanForKeys(perClass, keys) {
    if (!perClass) return null;
    var sum = 0;
    var count = 0;
    keys.forEach(function (k) {
      var val = perClass[k];
      if (typeof val === 'number') {
        sum += val;
        count += 1;
      }
    });
    return count === keys.length ? sum / count : null;
  }

  function enrichEntry(entry) {
    var head = meanForKeys(entry.per_class, HEAD_KEYS);
    var common = meanForKeys(entry.per_class, COMMON_KEYS);
    var tail = meanForKeys(entry.per_class, TAIL_KEYS);
    var hiou = (head !== null && tail !== null)
      ? ((head + tail > 0) ? (2 * head * tail) / (head + tail) : 0)
      : null;
    var copy = {};
    Object.keys(entry).forEach(function (k) { copy[k] = entry[k]; });
    copy.headMiou = head;
    copy.commonMiou = common;
    copy.tailMiou = tail;
    copy.hIou = hiou;
    return copy;
  }

  function scoreTone(v) {
    if (v >= 50) return 'high';
    if (v >= 40) return 'good';
    if (v >= 30) return 'mid';
    if (v >= 20) return 'low';
    return 'poor';
  }

  function barWidth(v) {
    return Math.min(100, Math.max(2, Math.round((v / 60) * 100)));
  }

  function sortValue(entry, col) {
    if (col === 'labels') {
      var num = parseFloat(String(entry.labels || ''));
      return isNaN(num) ? null : num;
    }
    return entry[col];
  }

  function sortEntries(entries) {
    return entries.slice().sort(function (a, b) {
      var va = sortValue(a, sortCol);
      var vb = sortValue(b, sortCol);
      var aNull = va === null || va === undefined;
      var bNull = vb === null || vb === undefined;
      if (aNull && bNull) return b.miou - a.miou;
      if (aNull) return 1;
      if (bNull) return -1;
      if (typeof va === 'string') {
        var cmp = sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
        return cmp !== 0 ? cmp : b.miou - a.miou;
      }
      if (va === vb) return b.miou - a.miou;
      return sortDir === 'asc' ? va - vb : vb - va;
    });
  }

  function filterEntries(entries) {
    if (activeFilter === 'All') return entries;
    return entries.filter(function (e) { return e.paradigm === activeFilter; });
  }

  function safeUrl(u) {
    if (!u || typeof u !== 'string') return '';
    var trimmed = u.trim();
    if (/^https:\/\//i.test(trimmed)) return trimmed;
    if (/^[a-zA-Z0-9._/-]+$/.test(trimmed) && trimmed.indexOf('//') !== 0) return trimmed;
    return '';
  }

  function makeEl(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function makeExternalLink(href, text, className, title) {
    var a = document.createElement('a');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    if (className) a.className = className;
    if (title) a.title = title;
    a.textContent = text;
    return a;
  }

  function fmtMetric(v) {
    return (v !== null && v !== undefined) ? v.toFixed(2) + '%' : '\u2014';
  }

  function renderMessageRow(tbody, colSpan, text, colorVar) {
    tbody.textContent = '';
    var tr = document.createElement('tr');
    var td = document.createElement('td');
    td.colSpan = colSpan;
    td.style.textAlign = 'center';
    td.style.padding = '2rem';
    td.style.color = colorVar;
    td.textContent = text;
    tr.appendChild(td);
    tbody.appendChild(tr);
  }

  function renderTable(sorted) {
    var tbody = document.getElementById('lbTbody');
    if (!tbody) return;

    if (sorted.length === 0) {
      renderMessageRow(tbody, 11, 'No methods match this paradigm filter.', 'var(--text-muted)');
      return;
    }

    tbody.textContent = '';
    var frag = document.createDocumentFragment();

    sorted.forEach(function (e, i) {
      var tr = document.createElement('tr');
      var paradigmClass = PARADIGM_COLORS[e.paradigm] || '';
      var tone = scoreTone(e.miou);
      var width = barWidth(e.miou);
      var paperHref = safeUrl(e.paper_url);
      var codeHref = safeUrl(e.code_url);

      tr.appendChild(makeEl('td', 'rank-cell', i + 1));

      var tdMethod = makeEl('td', 'method-cell');
      var nameWrap = makeEl('div', 'method-name');
      if (paperHref) {
        nameWrap.appendChild(makeExternalLink(paperHref, e.method, '', 'Open paper'));
      } else {
        nameWrap.textContent = e.method;
      }
      tdMethod.appendChild(nameWrap);
      if (e.notes) {
        tdMethod.appendChild(makeEl('div', 'method-note', e.notes));
      }
      tr.appendChild(tdMethod);

      var tdParadigm = document.createElement('td');
      tdParadigm.appendChild(makeEl('span', ('paradigm-pill ' + paradigmClass).trim(), e.paradigm));
      tr.appendChild(tdParadigm);

      tr.appendChild(makeEl('td', 'mono', e.labels));

      var tdMiou = makeEl('td', 'miou-cell');
      var barWrap = makeEl('div', 'miou-bar-container');
      var bar = makeEl('div', 'miou-bar bar-' + tone);
      bar.style.width = width + '%';
      var valSpan = makeEl('span', 'score-' + tone, e.miou.toFixed(2) + '%');
      barWrap.appendChild(bar);
      barWrap.appendChild(valSpan);
      tdMiou.appendChild(barWrap);
      tr.appendChild(tdMiou);

      tr.appendChild(makeEl('td', 'mono', fmtMetric(e.headMiou)));
      tr.appendChild(makeEl('td', 'mono', fmtMetric(e.tailMiou)));
      tr.appendChild(makeEl('td', 'mono', fmtMetric(e.hIou)));
      tr.appendChild(makeEl('td', 'mono', fmtMetric(e.oa)));
      tr.appendChild(makeEl('td', 'mono', e.year || '\u2014'));

      var tdCode = document.createElement('td');
      if (codeHref) {
        tdCode.appendChild(makeExternalLink(codeHref, 'Preview', 'code-link', 'GitHub repository'));
      } else {
        tdCode.appendChild(makeEl('span', 'text-muted', '\u2014'));
      }
      tr.appendChild(tdCode);

      frag.appendChild(tr);
    });

    tbody.appendChild(frag);
  }

  function renderPerClassTable(sorted) {
    var container = document.getElementById('perClassSection');
    if (!container) return;

    var withData = sorted.filter(function (e) { return Boolean(e.per_class); });
    if (withData.length === 0) {
      container.style.display = 'none';
      return;
    }
    container.style.display = '';

    var thead = container.querySelector('#pcThead');
    var tbody = container.querySelector('#pcTbody');
    if (!thead || !tbody) return;

    var allCols = [];
    TIER_GROUPS.forEach(function (group) {
      group.cols.forEach(function (col, idx) {
        allCols.push({ key: col.key, abbr: col.abbr, title: col.title, isGroupStart: idx === 0 });
      });
    });

    var bestVal = {};
    allCols.forEach(function (col) {
      bestVal[col.key] = Math.max.apply(null, withData.map(function (e) {
        var val = e.per_class[col.key];
        return typeof val === 'number' ? val : 0;
      }));
    });
    var bestMiou = Math.max.apply(null, withData.map(function (e) { return e.miou || 0; }));
    var bestHiou = Math.max.apply(null, withData.map(function (e) { return e.hIou || 0; }));

    thead.textContent = '';
    var tierRow = makeEl('tr', 'tier-row');
    var thMeta = makeEl('th', '', 'Method & Budget');
    thMeta.colSpan = 2;
    tierRow.appendChild(thMeta);
    TIER_GROUPS.forEach(function (group) {
      var thG = makeEl('th', group.className + ' col-divider', group.label);
      thG.colSpan = group.cols.length;
      tierRow.appendChild(thG);
    });
    var thSummary = makeEl('th', 'group-summary col-divider', 'Summary');
    thSummary.colSpan = 2;
    tierRow.appendChild(thSummary);
    thead.appendChild(tierRow);

    var headRow = document.createElement('tr');
    headRow.appendChild(makeEl('th', '', 'Method'));
    headRow.appendChild(makeEl('th', '', 'Labels'));
    allCols.forEach(function (col) {
      var th = makeEl('th', col.isGroupStart ? 'col-divider' : '', col.abbr);
      th.title = col.title;
      headRow.appendChild(th);
    });
    var thM = makeEl('th', 'col-divider', 'mIoU');
    thM.title = 'Mean IoU across all 12 classes';
    headRow.appendChild(thM);
    var thH = makeEl('th', '', 'H-IoU');
    thH.title = 'Harmonic mean of Head mIoU and Tail mIoU';
    headRow.appendChild(thH);
    thead.appendChild(headRow);

    tbody.textContent = '';
    var frag = document.createDocumentFragment();
    withData.forEach(function (e) {
      var tr = document.createElement('tr');
      tr.appendChild(makeEl('td', '', e.method));
      tr.appendChild(makeEl('td', 'mono', e.labels));
      allCols.forEach(function (col) {
        var v = e.per_class[col.key];
        var prefix = col.isGroupStart ? 'col-divider ' : '';
        if (v === null || v === undefined) {
          tr.appendChild(makeEl('td', prefix + 'mono text-muted', '\u2014'));
          return;
        }
        var isBest = v === bestVal[col.key] && v > 0;
        var cls = v === 0 ? 'mono zero-iou' : (isBest ? 'mono best-iou' : 'mono');
        tr.appendChild(makeEl('td', prefix + cls, v.toFixed(2)));
      });
      var mCls = (e.miou === bestMiou && e.miou > 0) ? 'col-divider mono best-iou' : 'col-divider mono';
      tr.appendChild(makeEl('td', mCls, e.miou.toFixed(2)));

      var hCls = (e.hIou === bestHiou && e.hIou > 0) ? 'mono best-iou' : 'mono';
      tr.appendChild(makeEl('td', hCls, e.hIou !== null ? e.hIou.toFixed(2) : '\u2014'));
      frag.appendChild(tr);
    });
    tbody.appendChild(frag);
  }

  function renderAll() {
    var sorted = sortEntries(filterEntries(allEntries));
    renderTable(sorted);
    renderPerClassTable(sorted);
  }

  function updateSortIndicators() {
    document.querySelectorAll('.lb-table th[data-sort]').forEach(function (th) {
      th.classList.remove('sorted-asc', 'sorted-desc');
      if (th.dataset.sort === sortCol) {
        th.classList.add(sortDir === 'asc' ? 'sorted-asc' : 'sorted-desc');
        th.setAttribute('aria-sort', sortDir === 'asc' ? 'ascending' : 'descending');
      } else {
        th.setAttribute('aria-sort', 'none');
      }
    });
    var info = document.getElementById('sortInfo');
    if (info) {
      var label = SORT_LABELS[sortCol] || sortCol;
      info.textContent = 'Sorted by ' + label + ' ' + (sortDir === 'asc' ? '\u2191' : '\u2193');
    }
  }

  function handleSortColumn(col) {
    if (sortCol === col) {
      sortDir = sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      sortCol = col;
      sortDir = (col === 'method' || col === 'paradigm') ? 'asc' : 'desc';
    }
    updateSortIndicators();
    renderAll();
  }

  function wireControls() {
    document.querySelectorAll('.lb-table th[data-sort]').forEach(function (th) {
      th.tabIndex = 0;
      th.addEventListener('click', function () {
        handleSortColumn(th.dataset.sort);
      });
      th.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          handleSortColumn(th.dataset.sort);
        }
      });
    });

    var lbFilterBtns = document.querySelectorAll('.lb-filters .filter-btn[data-filter]');
    lbFilterBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        lbFilterBtns.forEach(function (b) {
          b.classList.remove('active');
          b.setAttribute('aria-pressed', 'false');
        });
        btn.classList.add('active');
        btn.setAttribute('aria-pressed', 'true');
        activeFilter = btn.dataset.filter;
        renderAll();
      });
    });
  }

  function showError(msg) {
    var tbody = document.getElementById('lbTbody');
    if (tbody) renderMessageRow(tbody, 11, msg, 'var(--danger)');
  }

  function updateLastUpdated(dateStr) {
    var el = document.getElementById('lbLastUpdated');
    if (el && dateStr) el.textContent = 'Updated ' + dateStr;
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!document.getElementById('lbTbody')) return;

    fetch(DATA_URL)
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (data) {
        allEntries = (data.entries || []).map(enrichEntry);
        updateLastUpdated(data.last_updated);
        wireControls();
        updateSortIndicators();
        renderAll();
      })
      .catch(function (err) {
        showError('Could not load leaderboard data. ' + err.message);
      });
  });
})();
