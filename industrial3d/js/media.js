/* media.js — lightbox for figures/videos + lazy-loaded autoplay videos */
(function () {
  'use strict';

  /* ── Lightbox ─────────────────────────────────────────────── */
  var lb, lbStage, lbCaption, lbClose, lastFocused = null;

  function isSafeUrl(u) {
    if (!u || typeof u !== 'string') return false;
    var trimmed = u.trim();
    if (/^https:\/\//i.test(trimmed)) return true;
    return /^[a-zA-Z0-9._/-]+$/.test(trimmed) && trimmed.indexOf('//') !== 0;
  }

  function buildLightbox() {
    lb = document.createElement('div');
    lb.className = 'lightbox';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');

    lbClose = document.createElement('button');
    lbClose.type = 'button';
    lbClose.className = 'lightbox-close';
    lbClose.setAttribute('aria-label', 'Close (Esc)');
    lbClose.textContent = '\u00d7';

    lbStage = document.createElement('div');
    lbStage.className = 'lightbox-stage';

    lbCaption = document.createElement('p');
    lbCaption.className = 'lightbox-caption';

    lb.appendChild(lbClose);
    lb.appendChild(lbStage);
    lb.appendChild(lbCaption);
    document.body.appendChild(lb);

    lb.addEventListener('click', function (e) {
      if (e.target === lb || e.target === lbClose) close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && lb.classList.contains('open')) close();
    });
  }

  function open(node, captionText, fullUrl) {
    if (!lb) buildLightbox();
    lastFocused = document.activeElement;
    lbStage.textContent = '';
    lbStage.appendChild(node);

    lbCaption.textContent = '';
    if (captionText) {
      lbCaption.appendChild(document.createTextNode(captionText));
    }
    if (fullUrl && isSafeUrl(fullUrl)) {
      if (captionText) lbCaption.appendChild(document.createTextNode(' '));
      var link = document.createElement('a');
      link.href = fullUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Open full resolution \u2197';
      lbCaption.appendChild(link);
    }

    lbCaption.style.display = (captionText || (fullUrl && isSafeUrl(fullUrl))) ? 'block' : 'none';
    lb.classList.add('open');
    document.body.classList.add('lb-lock');
    if (lbClose) lbClose.focus();
  }

  function close() {
    lb.classList.remove('open');
    document.body.classList.remove('lb-lock');
    if (lastFocused && typeof lastFocused.focus === 'function') {
      lastFocused.focus();
    }
    setTimeout(function () {
      if (lbStage) lbStage.textContent = '';
    }, 220);
  }

  /* Open a high-res image. `full` = full-res src (falls back to displayed src). */
  function openImage(src, alt, captionText, fullUrl) {
    if (!isSafeUrl(src)) return;
    var img = document.createElement('img');
    img.src = src;
    img.alt = alt || '';
    open(img, captionText, fullUrl);
  }

  /* Open a looping video (clone of an existing <video> or by src list). */
  function openVideo(sources, captionText, poster) {
    var v = document.createElement('video');
    v.autoplay = true;
    v.loop = true;
    v.muted = true;
    v.controls = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.setAttribute('fetchpriority', 'high');
    if (poster) v.poster = poster;
    sources.forEach(function (s) {
      var src = document.createElement('source');
      src.src = s.src;
      src.type = s.type;
      v.appendChild(src);
    });
    open(v, captionText, null);
    v.load();
  }

  /* ── Lazy autoplay videos ─────────────────────────────────── */
  function setupLazyVideos() {
    var vids = document.querySelectorAll('video[data-lazy]');
    if (!vids.length) return;

    function load(v) {
      if (v.dataset.loaded) return;
      v.dataset.loaded = '1';
      v.querySelectorAll('source[data-src]').forEach(function (s) {
        s.src = s.dataset.src;
      });
      v.load();
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    }

    if (!('IntersectionObserver' in window)) {
      vids.forEach(load);
      return;
    }

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          load(en.target);
        } else if (en.target.dataset.loaded && !en.target.paused) {
          en.target.pause();
        } else if (en.target.dataset.loaded) {
          en.target.play().catch(function () {});
        }
      });
    }, { rootMargin: '200px 0px', threshold: 0.1 });

    vids.forEach(function (v) { io.observe(v); });
  }

  /* ── Wire up zoom triggers ────────────────────────────────── */
  function wireZoom() {
    document.querySelectorAll('[data-zoom]').forEach(function (el) {
      el.classList.add('zoomable');
      if (el.tagName !== 'BUTTON' && el.tagName !== 'A' && !el.hasAttribute('tabindex')) {
        el.tabIndex = 0;
        el.setAttribute('role', 'button');
      }
      function activate() {
        var cap = el.getAttribute('data-caption') || '';
        if (el.dataset.zoom === 'video') {
          var srcs = [];
          el.querySelectorAll('source').forEach(function (s) {
            srcs.push({ src: s.dataset.src || s.src, type: s.type });
          });
          var posterVideo = el.querySelector('video[poster]');
          openVideo(srcs, cap, posterVideo && posterVideo.getAttribute('poster'));
        } else {
          var full = el.getAttribute('data-full');
          var img = el.tagName === 'IMG' ? el : el.querySelector('img');
          var rawSrc = full || (img && img.getAttribute('src')) || '';
          openImage(rawSrc, img && img.alt, cap, full);
        }
      }
      el.addEventListener('click', activate);
      el.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activate();
        }
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    setupLazyVideos();
    wireZoom();
  });
})();
