// submit.js — Copy buttons + Interactive Submission Payload Builder & Metric Calculator (CSP-safe, zero innerHTML)
(function () {
  'use strict';

  var HEAD_KEYS = ['RBeam', 'Pipe', 'Duct'];
  var COMMON_KEYS = ['Tank', 'IBeam'];
  var TAIL_KEYS = ['Flange', 'Valve', 'Elbow', 'Tee', 'Pump', 'Reducer', 'Strainer'];
  var ALPHA_CLASSES = ['Duct', 'Elbow', 'Flange', 'IBeam', 'Pipe', 'Pump', 'RBeam', 'Reducer', 'Strainer', 'Tank', 'Tee', 'Valve'];

  var PRESETS = {
    example: {
      method: 'YourMethodName',
      paradigm: 'Fully-Supervised',
      labels: '100%',
      oa: '',
      year: 2027,
      paper_url: 'https://arxiv.org/abs/...',
      code_url: 'https://github.com/...',
      submitter: 'Your Name',
      notes: 'Brief note on backbone, loss, or inference protocol',
      per_class: {
        Duct: 91.20, Elbow: 44.10, Flange: 48.30, IBeam: 98.50, Pipe: 79.00, Pump: 45.20,
        RBeam: 95.10, Reducer: 22.00, Strainer: 1.50, Tank: 98.80, Tee: 4.10, Valve: 45.40
      }
    },
    boundary: {
      method: 'Boundary-CB',
      paradigm: 'Fully-Supervised',
      labels: '100%',
      oa: '',
      year: 2027,
      paper_url: 'https://doi.org/10.1016/j.aei.2026.105394',
      code_url: 'https://github.com/PointCloudYC/Industrial3D',
      submitter: 'Authors',
      notes: 'ResPointNet++ with boundary-aware spatial context and class-balanced loss',
      per_class: {
        Duct: 91.08, Elbow: 43.23, Flange: 47.85, IBeam: 98.51, Pipe: 78.32, Pump: 44.37,
        RBeam: 95.02, Reducer: 21.12, Strainer: 0.00, Tank: 98.76, Tee: 3.24, Valve: 47.32
      }
    },
    sqn: {
      method: 'SQN',
      paradigm: 'Weakly-Supervised',
      labels: '0.1%',
      oa: '88.78',
      year: 2022,
      paper_url: 'https://arxiv.org/abs/2104.04891',
      code_url: 'https://github.com/PointCloudYC/Industrial3D',
      submitter: 'Authors',
      notes: 'RandLA-Net backbone, vote-based evaluation (test_smooth = 0.95)',
      per_class: {
        Duct: 89.77, Elbow: 24.17, Flange: 28.60, IBeam: 98.64, Pipe: 71.90, Pump: 2.72,
        RBeam: 94.59, Reducer: 0.00, Strainer: 0.00, Tank: 87.83, Tee: 1.83, Valve: 31.46
      }
    }
  };

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch (e) {
      // Ignore if clipboard is blocked
    }
    document.body.removeChild(ta);
  }

  function markCopied(btn, defaultLabel) {
    btn.textContent = 'Copied';
    btn.classList.add('copied');
    window.setTimeout(function () {
      btn.textContent = defaultLabel;
      btn.classList.remove('copied');
    }, 1800);
  }

  function wireCopyButtons() {
    document.querySelectorAll('[data-copy-target]').forEach(function (btn) {
      var defaultLabel = btn.textContent ? btn.textContent.trim() : 'Copy';
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-copy-target');
        var el = id ? document.getElementById(id) : null;
        if (!el) return;
        var text = el.textContent || '';
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(
            function () { markCopied(btn, defaultLabel); },
            function () { fallbackCopy(text); markCopied(btn, defaultLabel); }
          );
        } else {
          fallbackCopy(text);
          markCopied(btn, defaultLabel);
        }
      });
    });
  }

  function meanForKeys(pc, keys) {
    var sum = 0;
    keys.forEach(function (k) { sum += pc[k] || 0; });
    return sum / keys.length;
  }

  function clampNum(raw) {
    var n = parseFloat(raw);
    if (isNaN(n)) return 0;
    return Math.max(0, Math.min(100, Math.round(n * 100) / 100));
  }

  function initPayloadBuilder() {
    var builder = document.getElementById('payloadBuilder');
    if (!builder) return;

    var jsonOut = document.getElementById('json-template');
    var issueBtn = document.getElementById('openIssueBtn');
    var calcMiou = document.getElementById('calcMiou');
    var calcHead = document.getElementById('calcHead');
    var calcCommon = document.getElementById('calcCommon');
    var calcTail = document.getElementById('calcTail');
    var calcHiou = document.getElementById('calcHiou');
    var statusEl = document.getElementById('builderStatus');

    var inpMethod = document.getElementById('inpMethod');
    var inpParadigm = document.getElementById('inpParadigm');
    var inpLabels = document.getElementById('inpLabels');
    var inpOa = document.getElementById('inpOa');
    var inpYear = document.getElementById('inpYear');
    var inpPaperUrl = document.getElementById('inpPaperUrl');
    var inpCodeUrl = document.getElementById('inpCodeUrl');
    var inpSubmitter = document.getElementById('inpSubmitter');
    var inpNotes = document.getElementById('inpNotes');
    var classInputs = builder.querySelectorAll('input[data-class-key]');

    function validateUrl(u) {
      var trimmed = (u || '').trim();
      if (!trimmed) return false;
      if (trimmed.indexOf('...') !== -1) return false;
      return /^https:\/\/.+\..+/i.test(trimmed);
    }

    function updateBuilder() {
      var pc = {};
      classInputs.forEach(function (inp) {
        pc[inp.dataset.classKey] = clampNum(inp.value);
      });

      var orderedPc = {};
      ALPHA_CLASSES.forEach(function (k) {
        orderedPc[k] = Number((pc[k] || 0).toFixed(2));
      });

      var miou = meanForKeys(orderedPc, ALPHA_CLASSES);
      var head = meanForKeys(orderedPc, HEAD_KEYS);
      var common = meanForKeys(orderedPc, COMMON_KEYS);
      var tail = meanForKeys(orderedPc, TAIL_KEYS);
      var hiou = (head + tail > 0) ? (2 * head * tail) / (head + tail) : 0;

      if (calcMiou) calcMiou.textContent = miou.toFixed(2) + '%';
      if (calcHead) calcHead.textContent = head.toFixed(2) + '%';
      if (calcCommon) calcCommon.textContent = common.toFixed(2) + '%';
      if (calcTail) calcTail.textContent = tail.toFixed(2) + '%';
      if (calcHiou) calcHiou.textContent = hiou.toFixed(2) + '%';

      var methodVal = (inpMethod.value || '').trim() || 'YourMethodName';
      var oaTrim = (inpOa.value || '').trim();
      var oaVal = oaTrim === '' ? null : clampNum(oaTrim);
      var yearVal = parseInt(inpYear.value, 10) || 2027;

      var payload = {
        method: methodVal,
        paradigm: inpParadigm.value,
        labels: (inpLabels.value || '').trim() || '100%',
        miou: Number(miou.toFixed(2)),
        oa: oaVal,
        year: yearVal,
        paper_url: (inpPaperUrl.value || '').trim() || 'https://arxiv.org/abs/...',
        code_url: (inpCodeUrl.value || '').trim() || 'https://github.com/...',
        submitter: (inpSubmitter.value || '').trim() || 'Your Name',
        verified: false,
        per_class: orderedPc,
        notes: (inpNotes.value || '').trim()
      };

      var prettyJson = JSON.stringify(payload, null, 2);
      if (jsonOut) jsonOut.textContent = prettyJson;

      var warnings = [];
      if (!inpMethod.value.trim() || inpMethod.value.trim() === 'YourMethodName') warnings.push('method name');
      if (!validateUrl(inpPaperUrl.value)) warnings.push('valid https:// paper URL');
      if (!validateUrl(inpCodeUrl.value)) warnings.push('valid https:// code URL');
      if (!inpSubmitter.value.trim() || inpSubmitter.value.trim() === 'Your Name') warnings.push('submitter name');

      if (statusEl) {
        statusEl.className = 'builder-status ' + (warnings.length === 0 ? 'status-ready' : 'status-warn');
        statusEl.textContent = warnings.length === 0
          ? 'Valid JSON payload ready for GitHub issue submission.'
          : 'Complete before submitting: ' + warnings.join(', ') + '.';
      }

      if (issueBtn) {
        var title = '[Submission] ' + methodVal + ' - ' + miou.toFixed(2) + '% mIoU';
        var body = [
          '## Method Information',
          '- **Method name**: ' + methodVal,
          '- **Paradigm**: ' + payload.paradigm,
          '- **Label budget**: ' + payload.labels,
          '- **12-class mIoU (%)**: ' + miou.toFixed(2) + ' (Head ' + head.toFixed(2) + ', Tail ' + tail.toFixed(2) + ', H-IoU ' + hiou.toFixed(2) + ')',
          '- **Paper URL**: ' + payload.paper_url,
          '- **Code URL**: ' + payload.code_url,
          '',
          '## Protocol Confirmation',
          '- [ ] Evaluated on Areas 6 + 12 (test_smooth = 0.95) without tuning on Test',
          '',
          '## Leaderboard JSON Entry',
          '```json',
          prettyJson,
          '```'
        ].join('\n');
        issueBtn.href = 'https://github.com/PointCloudYC/Industrial3D/issues/new?title='
          + encodeURIComponent(title) + '&body=' + encodeURIComponent(body);
      }
    }

    function applyPreset(name) {
      var data = PRESETS[name];
      if (!data) return;
      inpMethod.value = data.method;
      inpParadigm.value = data.paradigm;
      inpLabels.value = data.labels;
      inpOa.value = data.oa;
      inpYear.value = String(data.year);
      inpPaperUrl.value = data.paper_url;
      inpCodeUrl.value = data.code_url;
      inpSubmitter.value = data.submitter;
      inpNotes.value = data.notes;
      classInputs.forEach(function (inp) {
        var v = data.per_class[inp.dataset.classKey];
        inp.value = typeof v === 'number' ? v.toFixed(2) : '0.00';
      });
      updateBuilder();
    }

    builder.querySelectorAll('input, select').forEach(function (ctrl) {
      ctrl.addEventListener('input', updateBuilder);
      ctrl.addEventListener('change', updateBuilder);
    });

    builder.querySelectorAll('[data-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyPreset(btn.dataset.preset);
      });
    });

    applyPreset('example');
  }

  document.addEventListener('DOMContentLoaded', function () {
    wireCopyButtons();
    initPayloadBuilder();
  });
})();
