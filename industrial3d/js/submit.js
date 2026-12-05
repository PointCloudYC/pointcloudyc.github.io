// submit.js — BibTeX copy buttons for industrial3d/submit.html (CSP-safe)
(function () {
  'use strict';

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

  function markCopied(btn) {
    btn.textContent = 'copied \u2713';
    btn.classList.add('copied');
    window.setTimeout(function () {
      btn.textContent = 'copy';
      btn.classList.remove('copied');
    }, 2000);
  }

  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('[data-copy-target]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-copy-target');
        var el = id ? document.getElementById(id) : null;
        if (!el) return;
        var text = el.textContent || '';
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(
            function () { markCopied(btn); },
            function () { fallbackCopy(text); markCopied(btn); }
          );
        } else {
          fallbackCopy(text);
          markCopied(btn);
        }
      });
    });
  });
})();
