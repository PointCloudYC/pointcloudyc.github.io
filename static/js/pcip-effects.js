// pcip-effects.js — Pointillist point-cloud portrait overlay for the homepage.
// Pure 2D canvas, zero dependencies, respects prefers-reduced-motion.
// Palette matches the "Contour & Ink" tokens.
(function () {
  'use strict';

  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var C = {
    paper: '#fbfaf6',
    accentStrong: '#123f42'
  };

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

  function hexRgb(hex) {
    var n = parseInt(hex.slice(1), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function mix(c1, c2, t) {
    var a = hexRgb(c1), b = hexRgb(c2);
    return 'rgb(' + Math.round(a.r + (b.r - a.r) * t) + ',' +
      Math.round(a.g + (b.g - a.g) * t) + ',' +
      Math.round(a.b + (b.b - a.b) * t) + ')';
  }

  function fit(canvas) {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: r.width, h: r.height };
  }

  (function portrait() {
    var img = document.getElementById('gphoto');
    var frame = img && img.closest ? img.closest('.photo-frame') : null;
    if (!img || !frame) return;

    var portraitFile = (img.getAttribute('src') || '').split('/').pop();
    function isPortrait() {
      return (img.currentSrc || img.src || '').indexOf(portraitFile) !== -1;
    }

    var canvas = document.createElement('canvas');
    canvas.className = 'pcip-portrait-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    frame.appendChild(canvas);

    var ctx, W, H, size, points = null, built = false, running = false;
    var introStart = 0, dispE = 0, targetDisp = 0;

    function build() {
      var box = frame.getBoundingClientRect();
      size = Math.round(box.width);
      if (!size) return false;
      var gap = size > 260 ? 4 : 3.4;
      var off = document.createElement('canvas');
      off.width = size;
      off.height = size;
      var octx = off.getContext('2d');
      var iw = img.naturalWidth, ih = img.naturalHeight;
      if (!iw || !ih) return false;
      var s = Math.max(size / iw, size / ih);
      octx.drawImage(img, (size - iw * s) / 2, (size - ih * s) / 2, iw * s, ih * s);
      var data;
      try {
        data = octx.getImageData(0, 0, size, size).data;
      } catch (e) {
        return false;
      }
      var cx = size / 2, cy = size / 2, R = size / 2 - 1, out = [];
      for (var y = gap / 2; y < size; y += gap) {
        for (var x = gap / 2; x < size; x += gap) {
          var dx = x - cx, dy = y - cy;
          if (dx * dx + dy * dy > R * R) continue;
          var idx = ((y | 0) * size + (x | 0)) * 4;
          if (data[idx + 3] < 12) continue;
          var lum = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255;
          var ang = Math.atan2(dy, dx);
          out.push({
            tx: x,
            ty: y,
            col: mix(C.accentStrong, C.paper, easeOutCubic(lum)),
            sx: cx + Math.cos(ang) * size,
            sy: cy + Math.sin(ang) * size,
            dvx: Math.cos(ang) * size * (0.12 + Math.random() * 0.12),
            dvy: Math.sin(ang) * size * (0.12 + Math.random() * 0.12),
            rv: Math.random()
          });
        }
      }
      points = out;
      return true;
    }

    function draw(getPos) {
      if (!ctx || !points) return;
      ctx.clearRect(0, 0, W, H);
      var sc = W / size, ps = size > 260 ? 1.7 : 1.4;
      for (var i = 0; i < points.length; i++) {
        var p = points[i], r = getPos(p);
        if (!r) continue;
        ctx.fillStyle = p.col;
        ctx.fillRect(r.x * sc - ps / 2, r.y * sc - ps / 2, ps, ps);
      }
    }

    function renderStatic() {
      draw(function (p) { return { x: p.tx, y: p.ty }; });
    }

    function frameLoop(now) {
      if (!running) return;
      var e = clamp((now - introStart) / 1100, 0, 1);
      draw(function (p) {
        var pe = easeOutCubic(clamp((e - p.rv * 0.35) / 0.65, 0, 1));
        var bx = p.sx + (p.tx - p.sx) * pe;
        var by = p.sy + (p.ty - p.sy) * pe;
        return { x: bx + p.dvx * dispE, y: by + p.dvy * dispE };
      });
      dispE += (targetDisp - dispE) * 0.08;
      if (e >= 1 && targetDisp === 0 && dispE < 0.003) {
        dispE = 0;
        renderStatic();
        running = false;
        return;
      }
      requestAnimationFrame(frameLoop);
    }

    function start() {
      if (!running) {
        running = true;
        requestAnimationFrame(frameLoop);
      }
    }

    function ensureBuilt() {
      if (built || !isPortrait() || !img.naturalWidth) return;
      var f = fit(canvas);
      if (!f) return;
      ctx = f.ctx;
      W = f.w;
      H = f.h;
      if (!build()) {
        canvas.remove();
        built = true;
        return;
      }
      built = true;
      if (REDUCED) {
        renderStatic();
      } else {
        introStart = performance.now();
        start();
      }
    }

    if (!REDUCED) {
      frame.addEventListener('pointerenter', function () {
        if (!isPortrait()) return;
        targetDisp = 1;
        start();
      });
      frame.addEventListener('pointerleave', function () {
        targetDisp = 0;
        if (isPortrait()) start();
      });
    }

    window.addEventListener('pcip:photochange', function (ev) {
      var idx = ev && ev.detail ? ev.detail.index : 0;
      if (idx !== 0) {
        running = false;
        targetDisp = 0;
        dispE = 0;
        canvas.style.display = 'none';
      } else {
        canvas.style.display = 'block';
        if (built && points) {
          if (REDUCED) {
            renderStatic();
          } else {
            introStart = performance.now();
            start();
          }
        }
      }
    });

    img.addEventListener('load', function () {
      ensureBuilt();
      if (built && points) {
        canvas.style.display = isPortrait() ? 'block' : 'none';
      }
    });
    if (img.complete) ensureBuilt();

    var rt;
    window.addEventListener('resize', function () {
      if (!built || !points) return;
      clearTimeout(rt);
      rt = setTimeout(function () {
        var f = fit(canvas);
        if (!f) return;
        ctx = f.ctx;
        W = f.w;
        H = f.h;
        if (build()) {
          if (REDUCED) {
            renderStatic();
          } else {
            introStart = performance.now();
            start();
          }
        }
      }, 200);
    }, { passive: true });
  })();
})();
