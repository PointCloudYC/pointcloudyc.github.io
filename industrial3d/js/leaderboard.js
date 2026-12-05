/* Leaderboard: fetch JSON, render, sort, filter (pure DOM, zero innerHTML) */
(function () {
  'use strict';

  const DATA_URL = 'data/leaderboard.json';

  const PARADIGM_COLORS = {
    'Fully-Supervised': 'paradigm-full',
    'Weakly-Supervised': 'paradigm-weak',
    'Unsupervised':      'paradigm-unsup',
    'Foundation Model':  'paradigm-found'
  };

  let allEntries = [];
  let classes    = [];
  let sortCol    = 'miou';
  let sortDir    = 'desc';
  let activeFilter = 'All';

  function mIoUColor(v) {
    if (v >= 50) return '#00c8ff';
    if (v >= 40) return '#4ade80';
    if (v >= 30) return '#facc15';
    if (v >= 20) return '#fb923c';
    return '#f87171';
  }

  function barWidth(v) {
    return Math.round((v / 60) * 100);
  }

  function sortEntries(entries) {
    return [...entries].sort(function (a, b) {
      let va = a[sortCol], vb = b[sortCol];
      if (va === null || va === undefined) va = sortDir === 'desc' ? -Infinity : Infinity;
      if (vb === null || vb === undefined) vb = sortDir === 'desc' ? -Infinity : Infinity;
      if (typeof va === 'string') return sortDir === 'asc'
        ? va.localeCompare(vb) : vb.localeCompare(va);
      return sortDir === 'asc' ? va - vb : vb - va;
    });
  }

  function filterEntries(entries) {
    if (activeFilter === 'All') return entries;
    return entries.filter(function (e) { return e.paradigm === activeFilter; });
  }

  function safeUrl(u) {
    if (!u || typeof u !== 'string') return '';
    const trimmed = u.trim();
    if (/^https:\/\//i.test(trimmed)) return trimmed;
    if (/^[a-zA-Z0-9._/-]+$/.test(trimmed) && trimmed.indexOf('//') !== 0) return trimmed;
    return '';
  }

  function makeEl(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function makeExternalLink(href, text, className, title) {
    const a = document.createElement('a');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    if (className) a.className = className;
    if (title) a.title = title;
    a.textContent = text;
    return a;
  }

  function renderMessageRow(tbody, text, colorVar) {
    tbody.textContent = '';
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 8;
    td.style.textAlign = 'center';
    td.style.padding = '2rem';
    td.style.color = colorVar;
    td.textContent = text;
    tr.appendChild(td);
    tbody.appendChild(tr);
  }

  function renderTable(entries) {
    const tbody = document.getElementById('lbTbody');
    if (!tbody) return;

    const sorted = sortEntries(filterEntries(entries));

    if (sorted.length === 0) {
      renderMessageRow(tbody, 'No results', 'var(--text-muted)');
      return;
    }

    tbody.textContent = '';
    const frag = document.createDocumentFragment();

    sorted.forEach(function (e, i) {
      const tr = document.createElement('tr');
      const paradigmClass = PARADIGM_COLORS[e.paradigm] || '';
      const miouColor = mIoUColor(e.miou);
      const width = barWidth(e.miou);
      const oaStr = (e.oa !== null && e.oa !== undefined) ? e.oa.toFixed(2) + '%' : '\u2014';
      const paperHref = safeUrl(e.paper_url);
      const codeHref  = safeUrl(e.code_url);

      tr.appendChild(makeEl('td', 'rank-cell', i + 1));

      const tdMethod = makeEl('td', 'method-cell');
      if (paperHref) {
        tdMethod.appendChild(makeExternalLink(paperHref, e.method));
      } else {
        tdMethod.textContent = e.method;
      }
      tr.appendChild(tdMethod);

      const tdParadigm = document.createElement('td');
      tdParadigm.appendChild(makeEl('span', ('paradigm-pill ' + paradigmClass).trim(), e.paradigm));
      tr.appendChild(tdParadigm);

      tr.appendChild(makeEl('td', 'mono', e.labels));

      const tdMiou = makeEl('td', 'miou-cell');
      const barWrap = makeEl('div', 'miou-bar-container');
      const bar = makeEl('div', 'miou-bar');
      bar.style.width = width + '%';
      bar.style.background = miouColor;
      const valSpan = makeEl('span', '', e.miou.toFixed(2) + '%');
      valSpan.style.color = miouColor;
      barWrap.appendChild(bar);
      barWrap.appendChild(valSpan);
      tdMiou.appendChild(barWrap);
      tr.appendChild(tdMiou);

      tr.appendChild(makeEl('td', 'mono', oaStr));
      tr.appendChild(makeEl('td', 'mono', e.year || '\u2014'));

      const tdLinks = document.createElement('td');
      if (e.verified) {
        tdLinks.appendChild(makeEl('span', 'verified-badge', '\u2713 verified'));
        tdLinks.appendChild(document.createTextNode(' '));
      }
      if (codeHref) {
        tdLinks.appendChild(makeExternalLink(codeHref, '\u2398', 'code-link', 'Code / Repo'));
      } else {
        const dash = makeEl('span', '', '\u2014');
        dash.style.color = 'var(--text-muted)';
        tdLinks.appendChild(dash);
      }
      tr.appendChild(tdLinks);

      frag.appendChild(tr);
    });

    tbody.appendChild(frag);
  }

  function renderPerClassTable(entries) {
    const container = document.getElementById('perClassSection');
    if (!container) return;

    const withData = entries.filter(function (e) { return e.per_class; });
    if (withData.length === 0) { container.style.display = 'none'; return; }

    const thead = container.querySelector('#pcThead');
    const tbody = container.querySelector('#pcTbody');
    if (!thead || !tbody) return;

    const bestVal = {};
    classes.forEach(function (cls) {
      bestVal[cls] = Math.max(...withData.map(function (e) { return e.per_class[cls] || 0; }));
    });

    thead.textContent = '';
    const headRow = document.createElement('tr');
    headRow.appendChild(makeEl('th', '', 'Method'));
    headRow.appendChild(makeEl('th', '', 'Labels'));
    classes.forEach(function (c) { headRow.appendChild(makeEl('th', '', c)); });
    headRow.appendChild(makeEl('th', '', 'mIoU'));
    thead.appendChild(headRow);

    tbody.textContent = '';
    const frag = document.createDocumentFragment();
    withData.forEach(function (e) {
      const tr = document.createElement('tr');
      tr.appendChild(makeEl('td', '', e.method));
      tr.appendChild(makeEl('td', 'mono', e.labels));
      classes.forEach(function (cls) {
        const v = e.per_class[cls];
        if (v === null || v === undefined) {
          tr.appendChild(makeEl('td', 'mono text-muted', '\u2014'));
          return;
        }
        const isBest = v === bestVal[cls] && v > 0;
        const cssClass = v === 0 ? 'mono zero-iou' : (isBest ? 'mono best-iou' : 'mono');
        tr.appendChild(makeEl('td', cssClass, v.toFixed(2)));
      });
      tr.appendChild(makeEl('td', 'mono best-iou', e.miou.toFixed(2)));
      frag.appendChild(tr);
    });
    tbody.appendChild(frag);
  }

  function updateSortIndicators() {
    document.querySelectorAll('.lb-table th[data-sort]').forEach(function (th) {
      th.classList.remove('sorted-asc', 'sorted-desc');
      if (th.dataset.sort === sortCol) {
        th.classList.add(sortDir === 'asc' ? 'sorted-asc' : 'sorted-desc');
      }
    });
    const info = document.getElementById('sortInfo');
    if (info) info.textContent = 'sorted by ' + sortCol + ' ' + (sortDir === 'asc' ? '\u2191' : '\u2193');
  }

  function wireControls() {
    document.querySelectorAll('.lb-table th[data-sort]').forEach(function (th) {
      th.addEventListener('click', function () {
        const col = th.dataset.sort;
        if (sortCol === col) {
          sortDir = sortDir === 'asc' ? 'desc' : 'asc';
        } else {
          sortCol = col;
          sortDir = col === 'miou' ? 'desc' : 'asc';
        }
        updateSortIndicators();
        renderTable(allEntries);
      });
    });

    document.querySelectorAll('.filter-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.filter-btn').forEach(function (b) {
          b.classList.remove('active');
        });
        btn.classList.add('active');
        activeFilter = btn.dataset.filter;
        renderTable(allEntries);
      });
    });
  }

  function showError(msg) {
    const tbody = document.getElementById('lbTbody');
    if (tbody) {
      renderMessageRow(tbody, msg, 'var(--danger)');
    }
  }

  function updateLastUpdated(dateStr) {
    const el = document.getElementById('lbLastUpdated');
    if (el && dateStr) el.textContent = 'Last updated: ' + dateStr;
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!document.getElementById('lbTbody')) return;

    fetch(DATA_URL)
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (data) {
        allEntries = data.entries || [];
        classes    = data.classes || [];
        updateLastUpdated(data.last_updated);
        wireControls();
        updateSortIndicators();
        renderTable(allEntries);
        renderPerClassTable(allEntries);
      })
      .catch(function (err) {
        showError('Could not load leaderboard data. ' + err.message);
      });
  });
})();
