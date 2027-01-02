// dataset-explorer.js — Interactive Log/Linear + Scope Distribution & 13x12 Heterogeneity Heatmap (CSP-safe)
(function () {
  'use strict';

  var distListEl = document.getElementById('distList');
  if (!distListEl) return;

  var scriptSrc = document.currentScript ? document.currentScript.src : window.location.href;
  var AREAS_URL = new URL('../data/areas.json', scriptSrc).href;

  var scopeBtnsEl = document.getElementById('distScopeBtns');
  var areaPillsEl = document.getElementById('distAreaPills');
  var scaleToggleEl = document.getElementById('distScaleToggle');
  var distHeaderTitle = document.getElementById('distHeaderTitle');
  var distLegendEl = document.getElementById('distLegend');
  var distFootnoteEl = document.getElementById('distFootnote');

  var kpiTotal = document.getElementById('distKpiTotal');
  var kpiClasses = document.getElementById('distKpiClasses');
  var kpiHead = document.getElementById('distKpiHead');
  var kpiTail = document.getElementById('distKpiTail');
  var kpiRatio = document.getElementById('distKpiRatio');

  var heatmapThead = document.getElementById('heatmapThead');
  var heatmapTbody = document.getElementById('heatmapTbody');
  var heatmapInspector = document.getElementById('heatmapInspector');

  var dataset = null;
  var currentScope = 'all'; // 'all' | 'train' | 'test' | 'val' | 'area-<n>'
  var currentScale = 'log'; // 'log' | 'linear'
  var globalTotalsK = {};
  var trainTotalsK = {};
  var testTotalsK = {};
  var globalGrandK = 0;

  function makeEl(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function fmtPointsFromK(kVal) {
    if (kVal === 0) return '0';
    if (kVal >= 1000) return (kVal / 1000).toFixed(1) + 'M';
    return Math.round(kVal) + 'K';
  }

  function computeAggregates() {
    globalTotalsK = {};
    trainTotalsK = {};
    testTotalsK = {};
    globalGrandK = 0;

    dataset.classes.forEach(function (c) {
      globalTotalsK[c.key] = 0;
      trainTotalsK[c.key] = 0;
      testTotalsK[c.key] = 0;
    });

    dataset.areas.forEach(function (a) {
      dataset.classes.forEach(function (c) {
        var val = a.countsK[c.key] || 0;
        globalTotalsK[c.key] += val;
        globalGrandK += val;
        if (a.split === 'train') trainTotalsK[c.key] += val;
        else testTotalsK[c.key] += val;
      });
    });
  }

  function getScopeInfo(scope) {
    if (scope === 'val') scope = 'area-9';
    var counts = {};
    var label = 'All 13 Areas';
    dataset.classes.forEach(function (c) { counts[c.key] = 0; });

    if (scope === 'all') {
      dataset.classes.forEach(function (c) { counts[c.key] = globalTotalsK[c.key]; });
    } else if (scope === 'train') {
      label = 'Training Split (11 Areas)';
      dataset.classes.forEach(function (c) { counts[c.key] = trainTotalsK[c.key]; });
    } else if (scope === 'test') {
      label = 'Held-Out Test Split (Areas 6 + 12)';
      dataset.classes.forEach(function (c) { counts[c.key] = testTotalsK[c.key]; });
    } else if (scope.indexOf('area-') === 0) {
      var num = Number(scope.slice(5));
      var areaObj = dataset.areas.find(function (a) { return a.area === num; });
      if (areaObj) {
        var tag = areaObj.split === 'test' ? 'Test' : (areaObj.isVal ? 'Train / Val' : 'Train');
        var displayName = areaObj.name.replace(/\s*\(Val\)$/, '');
        label = 'Area ' + areaObj.area + ' — ' + displayName + ' (' + tag + ')';
        dataset.classes.forEach(function (c) { counts[c.key] = areaObj.countsK[c.key] || 0; });
      }
    }

    var totalK = 0;
    dataset.classes.forEach(function (c) { totalK += counts[c.key]; });
    return { counts: counts, totalK: totalK, label: label };
  }

  function barPct(valK, maxK, minPosK) {
    if (valK <= 0 || maxK <= 0) return 0;
    if (currentScale === 'linear') {
      return Math.max(1.5, Math.min(100, (valK / maxK) * 100));
    }
    // Log scale
    if (currentScope === 'all') {
      var lo = Math.log10(500);
      var hi = Math.log10(250000);
      return Math.max(4, Math.min(100, ((Math.log10(Math.max(valK, 500)) - lo) / (hi - lo)) * 100));
    }
    var lowK = Math.max(1, minPosK * 0.5);
    var highK = Math.max(lowK * 10, maxK * 1.15);
    var span = Math.log10(highK) - Math.log10(lowK);
    if (span <= 0) return 100;
    return Math.max(5, Math.min(100, ((Math.log10(valK) - Math.log10(lowK)) / span) * 100));
  }

  function renderDistribution() {
    var info = getScopeInfo(currentScope);
    var counts = info.counts;
    var totalK = info.totalK;
    var posVals = [];
    var maxK = 0;
    dataset.classes.forEach(function (c) {
      var v = counts[c.key];
      if (v > 0) posVals.push(v);
      if (v > maxK) maxK = v;
    });
    var minPosK = posVals.length ? Math.min.apply(null, posVals) : 1;

    if (distHeaderTitle) {
      distHeaderTitle.textContent = info.label + ' (' + fmtPointsFromK(totalK) + ')';
    }

    if (distLegendEl) {
      distLegendEl.textContent = '';
      if (currentScope === 'all') {
        var i1 = makeEl('span', 'dist-legend-item');
        i1.appendChild(makeEl('span', 'dist-legend-swatch train'));
        i1.appendChild(document.createTextNode('Train (11 areas)'));
        var i2 = makeEl('span', 'dist-legend-item');
        i2.appendChild(makeEl('span', 'dist-legend-swatch test'));
        i2.appendChild(document.createTextNode('Test (Areas 6+12)'));
        distLegendEl.appendChild(i1);
        distLegendEl.appendChild(i2);
      } else {
        var i3 = makeEl('span', 'dist-legend-item');
        i3.appendChild(makeEl('span', 'dist-legend-swatch train'));
        i3.appendChild(document.createTextNode('Share of each class dataset-wide in this scope'));
        distLegendEl.appendChild(i3);
      }
    }

    // Update KPIs
    var headK = 0;
    var tailK = 0;
    dataset.tiers.head.forEach(function (k) { headK += counts[k] || 0; });
    dataset.tiers.tail.forEach(function (k) { tailK += counts[k] || 0; });

    if (kpiTotal) kpiTotal.textContent = fmtPointsFromK(totalK);
    if (kpiClasses) kpiClasses.textContent = posVals.length + ' / 12';
    if (kpiHead) kpiHead.textContent = totalK > 0 ? ((headK / totalK) * 100).toFixed(1) + '%' : '0%';
    if (kpiTail) kpiTail.textContent = totalK > 0 ? ((tailK / totalK) * 100).toFixed(1) + '%' : '0%';
    if (kpiRatio) {
      kpiRatio.textContent = posVals.length >= 2 ? Math.round(maxK / minPosK).toLocaleString('en-US') + ':1' : '\u2014';
    }

    // Render 12 rows (keep canonical descending dataset order from areas.json.classes)
    distListEl.textContent = '';
    var frag = document.createDocumentFragment();
    dataset.classes.forEach(function (c) {
      var valK = counts[c.key] || 0;
      var pctScope = totalK > 0 ? (valK / totalK) * 100 : 0;
      var row = makeEl('div', 'dist-row');

      var labelEl = makeEl('div', 'dist-label');
      labelEl.appendChild(makeEl('span', 'class-dot ' + c.swatch));
      labelEl.appendChild(makeEl('span', '', c.key));
      var tierLabel = c.tier === 'head' ? 'Head' : (c.tier === 'common' ? 'Comm' : 'Tail');
      labelEl.appendChild(makeEl('span', 'dist-tier-tag', tierLabel));
      row.appendChild(labelEl);

      var totalWrap = makeEl('div', 'dist-total-wrap');
      var track = makeEl('div', 'dist-track');
      var bar = makeEl('div', 'dist-bar-total tier-' + c.tier);
      bar.style.width = barPct(valK, maxK, minPosK).toFixed(1) + '%';
      track.appendChild(bar);
      totalWrap.appendChild(track);

      var pctLabel = pctScope >= 10 ? pctScope.toFixed(1) : (pctScope > 0 ? pctScope.toFixed(2) : '0.0');
      totalWrap.appendChild(makeEl('span', 'dist-val', valK > 0 ? fmtPointsFromK(valK) + ' (' + pctLabel + '%)' : '0 pts'));
      row.appendChild(totalWrap);

      var splitWrap = makeEl('div', 'dist-split-wrap');
      if (currentScope === 'all') {
        var trPct = globalTotalsK[c.key] > 0 ? (trainTotalsK[c.key] / globalTotalsK[c.key]) * 100 : 0;
        var tePct = 100 - trPct;
        splitWrap.title = 'Train ' + fmtPointsFromK(trainTotalsK[c.key]) + ' / Test ' + fmtPointsFromK(testTotalsK[c.key]);
        var sTrack = makeEl('div', 'dist-split-track');
        var sTr = makeEl('span', 'dist-split-train');
        sTr.style.width = trPct.toFixed(1) + '%';
        var sTe = makeEl('span', 'dist-split-test');
        sTe.style.width = tePct.toFixed(1) + '%';
        sTrack.appendChild(sTr);
        sTrack.appendChild(sTe);
        splitWrap.appendChild(sTrack);
        var nums = makeEl('div', 'dist-split-nums');
        nums.appendChild(makeEl('span', '', trPct.toFixed(1) + '% Tr'));
        nums.appendChild(makeEl('span', '', tePct.toFixed(1) + '% Te'));
        splitWrap.appendChild(nums);
      } else {
        var gTot = globalTotalsK[c.key] || 1;
        var classShare = (valK / gTot) * 100;
        splitWrap.title = classShare.toFixed(1) + '% of all ' + c.name + ' points across Industrial3D';
        var sTrack2 = makeEl('div', 'dist-split-track');
        var fill = makeEl('span', 'dist-split-train');
        fill.style.width = Math.max(valK > 0 ? 3 : 0, classShare).toFixed(1) + '%';
        sTrack2.appendChild(fill);
        splitWrap.appendChild(sTrack2);
        var nums2 = makeEl('div', 'dist-split-nums');
        nums2.appendChild(makeEl('span', '', classShare.toFixed(1) + '% of all ' + c.abbr));
        splitWrap.appendChild(nums2);
      }
      row.appendChild(splitWrap);
      frag.appendChild(row);
    });
    distListEl.appendChild(frag);

    if (distFootnoteEl) {
      distFootnoteEl.textContent = currentScale === 'log'
        ? 'Bars use a logarithmic scale. Switch to Linear scale above to inspect true raw point proportionality.'
        : 'Linear scale highlights the 214:1 Table 6 head-to-tail cliff (215:1 raw): all 7 tail classes combined account for 8.6% of points.';
    }
  }

  function renderScopeControls() {
    if (areaPillsEl) {
      areaPillsEl.textContent = '';
      var frag = document.createDocumentFragment();
      dataset.areas.forEach(function (a) {
        var pill = makeEl('button', 'filter-btn area-pill-btn', 'Area ' + a.area);
        pill.type = 'button';
        pill.dataset.scope = 'area-' + a.area;
        pill.title = a.name + ' (' + (a.split === 'test' ? 'Test' : (a.isVal ? 'Train / Val' : 'Train')) + ')';
        pill.addEventListener('click', function () {
          setScope('area-' + a.area);
        });
        frag.appendChild(pill);
      });
      areaPillsEl.appendChild(frag);
    }

    if (scopeBtnsEl) {
      scopeBtnsEl.querySelectorAll('[data-scope]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          setScope(btn.dataset.scope);
        });
      });
    }

    if (scaleToggleEl) {
      scaleToggleEl.querySelectorAll('[data-scale]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          currentScale = btn.dataset.scale;
          scaleToggleEl.querySelectorAll('[data-scale]').forEach(function (b) {
            var active = b.dataset.scale === currentScale;
            b.classList.toggle('active', active);
            b.setAttribute('aria-pressed', active ? 'true' : 'false');
          });
          renderDistribution();
        });
      });
    }
  }

  function setScope(scope) {
    currentScope = scope;
    document.querySelectorAll('#distribution [data-scope]').forEach(function (btn) {
      var active = btn.dataset.scope === currentScope;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    renderDistribution();
  }

  function renderHeatmap() {
    if (!heatmapThead || !heatmapTbody) return;

    heatmapThead.textContent = '';
    var hr = document.createElement('tr');
    hr.appendChild(makeEl('th', '', 'Area'));
    hr.appendChild(makeEl('th', '', 'Split'));
    dataset.classes.forEach(function (c) {
      var th = makeEl('th', 'num', c.abbr);
      th.title = c.name;
      hr.appendChild(th);
    });
    hr.appendChild(makeEl('th', 'num', 'Total'));
    heatmapThead.appendChild(hr);

    var maxCellK = 37392; // Tank in Area 3
    heatmapTbody.textContent = '';
    var frag = document.createDocumentFragment();

    dataset.areas.forEach(function (a) {
      var tr = document.createElement('tr');
      var areaTotalK = 0;
      dataset.classes.forEach(function (c) { areaTotalK += a.countsK[c.key] || 0; });

      var tdName = makeEl('td', '', a.area + ' (' + a.name + ')');
      tdName.tabIndex = 0;
      tdName.title = 'Click to filter distribution chart to Area ' + a.area;
      tdName.style.cursor = 'pointer';
      tdName.addEventListener('click', function () {
        setScope('area-' + a.area);
        var target = document.getElementById('distribution');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      tdName.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          tdName.click();
        }
      });
      tr.appendChild(tdName);

      var tdSplit = document.createElement('td');
      var badgeCls = a.split === 'test' ? 'split-label split-test' : (a.isVal ? 'split-label split-val' : 'split-label split-train');
      var badgeText = a.split === 'test' ? 'Test' : (a.isVal ? 'Val' : 'Train');
      tdSplit.appendChild(makeEl('span', badgeCls, badgeText));
      tr.appendChild(tdSplit);

      dataset.classes.forEach(function (c) {
        var valK = a.countsK[c.key] || 0;
        var td = makeEl('td', 'num heat-cell' + (valK === 0 ? ' heat-zero' : ''), valK > 0 ? fmtPointsFromK(valK) : '0');
        td.tabIndex = 0;
        if (valK > 0) {
          var norm = Math.log10(valK + 1) / Math.log10(maxCellK + 1);
          var tintPct = Math.round(6 + norm * 30);
          td.style.backgroundColor = 'color-mix(in srgb, var(--accent) ' + tintPct + '%, transparent)';
        }

        function inspectCell() {
          if (!heatmapInspector) return;
          var areaPct = areaTotalK > 0 ? ((valK / areaTotalK) * 100).toFixed(1) : '0.0';
          var classPct = globalTotalsK[c.key] > 0 ? ((valK / globalTotalsK[c.key]) * 100).toFixed(1) : '0.0';
          heatmapInspector.textContent = 'Area ' + a.area + ' (' + a.name + ' · ' + badgeText + ') — ' + c.name + ': '
            + (valK > 0 ? fmtPointsFromK(valK) + ' (' + areaPct + '% of area · ' + classPct + '% of dataset ' + c.abbr + ')' : '0 points');
        }

        td.addEventListener('mouseenter', inspectCell);
        td.addEventListener('focus', inspectCell);
        td.addEventListener('click', function () {
          inspectCell();
          setScope('area-' + a.area);
        });
        td.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            inspectCell();
            setScope('area-' + a.area);
          }
        });
        tr.appendChild(td);
      });

      tr.appendChild(makeEl('td', 'num', fmtPointsFromK(areaTotalK)));
      frag.appendChild(tr);
    });

    heatmapTbody.appendChild(frag);
  }

  function initialScopeFromUrl() {
    try {
      var params = new URLSearchParams(window.location.search);
      var areaParam = Number(params.get('area'));
      if (Number.isInteger(areaParam) && areaParam >= 1 && areaParam <= 13) return 'area-' + areaParam;
    } catch (e) {
      // Ignore malformed query string
    }
    return 'all';
  }

  document.addEventListener('DOMContentLoaded', function () {
    fetch(AREAS_URL)
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (data) {
        dataset = data;
        computeAggregates();
        renderScopeControls();
        setScope(initialScopeFromUrl());
        renderHeatmap();
      })
      .catch(function (err) {
        if (distFootnoteEl) distFootnoteEl.textContent = 'Interactive filter unavailable: ' + err.message;
        if (heatmapTbody) {
          heatmapTbody.textContent = '';
          var errRow = document.createElement('tr');
          var errCell = makeEl('td', '', 'Failed to load spatial heatmap.');
          errCell.colSpan = 15;
          errCell.style.padding = '1.5rem';
          errCell.style.color = 'var(--text-muted)';
          errRow.appendChild(errCell);
          heatmapTbody.appendChild(errRow);
        }
      });
  });
})();
