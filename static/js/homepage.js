// homepage.js — Interactions for Chao Yin's academic homepage.
// Zero inline scripts or handlers; safe DOM updates only.
(function () {
  'use strict';

  var PHOTO_SOURCES = ['static/img/chaoyin2.webp', 'static/img/family2.webp'];
  var currentPhotoIdx = 0;

  function copyText(text, onDone) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () { if (onDone) onDone(); },
        function () { fallbackCopy(text); if (onDone) onDone(); }
      );
      return;
    }
    fallbackCopy(text);
    if (onDone) onDone();
  }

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

  // ---- Photo switcher (lazy-loads family2.webp on demand) ---------------------
  function initPhotoSwitcher() {
    var img = document.getElementById('gphoto');
    var dots = document.querySelectorAll('[data-photo-idx]');
    if (!img || !dots.length) return;

    function selectPhoto(idx) {
      if (idx === currentPhotoIdx || !PHOTO_SOURCES[idx]) return;
      currentPhotoIdx = idx;

      dots.forEach(function (dot) {
        var active = Number(dot.getAttribute('data-photo-idx')) === idx;
        dot.classList.toggle('active', active);
        dot.setAttribute('aria-pressed', String(active));
      });

      img.style.opacity = '0';
      window.dispatchEvent(new CustomEvent('pcip:photochange', { detail: { index: idx } }));

      window.setTimeout(function () {
        var reveal = function () {
          img.style.opacity = '1';
          img.removeEventListener('load', reveal);
          img.removeEventListener('error', reveal);
        };
        img.addEventListener('load', reveal);
        img.addEventListener('error', reveal);
        img.src = PHOTO_SOURCES[idx];
        img.alt = idx === 0 ? 'Portrait of Dr. Chao Yin' : 'Dr. Chao Yin with family';
        if (img.complete) {
          reveal();
        }
      }, 180);
    }

    dots.forEach(function (dot) {
      dot.addEventListener('click', function () {
        var idx = Number(dot.getAttribute('data-photo-idx'));
        selectPhoto(idx);
      });
    });
  }

  // ---- Anti-scraper contact reveal & copy ------------------------------------
  function initContacts() {
    var emailBtn = document.getElementById('contact-email');
    var wechatBtn = document.getElementById('contact-wechat');
    var panel = document.getElementById('contact-reveal');
    if (!panel) return;

    function showPanel(nodeList) {
      panel.textContent = '';
      nodeList.forEach(function (n) { panel.appendChild(n); });
      panel.hidden = false;
    }

    if (emailBtn) {
      emailBtn.addEventListener('click', function () {
        var user = ['cyin', 'ac'].join('');
        var host = ['connect', 'ust', 'hk'].join('.');
        var addr = user + '@' + host;

        var link = document.createElement('a');
        link.href = 'mai' + 'lto:' + addr;
        link.textContent = addr;

        var note = document.createElement('span');
        note.className = 'contact-copied';
        note.textContent = ' (copied)';

        showPanel([document.createTextNode('Email: '), link, note]);
        emailBtn.setAttribute('aria-expanded', 'true');
        copyText(addr);
      });
    }

    if (wechatBtn) {
      wechatBtn.addEventListener('click', function () {
        var wid = ['ychao', 'online'].join('');
        var code = document.createElement('code');
        code.textContent = wid;

        var note = document.createElement('span');
        note.className = 'contact-copied';
        note.textContent = ' (copied)';

        showPanel([document.createTextNode('WeChat ID: '), code, note]);
        wechatBtn.setAttribute('aria-expanded', 'true');
        copyText(wid);
      });
    }
  }

  // ---- Publication filter bar ------------------------------------------------
  function initPubFilter() {
    var buttons = document.querySelectorAll('[data-pub-filter]');
    var cards = document.querySelectorAll('.pub-card[data-tags]');
    var groups = document.querySelectorAll('.pub-group');
    var counter = document.getElementById('pub-filter-count');
    if (!buttons.length || !cards.length) return;

    var total = cards.length;

    function applyFilter(filter) {
      var visible = 0;
      cards.forEach(function (card) {
        var tags = (card.getAttribute('data-tags') || '').split(/\s+/);
        var match = filter === 'all' || tags.indexOf(filter) !== -1;
        card.hidden = !match;
        if (match) visible += 1;
      });

      groups.forEach(function (group) {
        var groupCards = group.querySelectorAll('.pub-card');
        var anyVisible = false;
        groupCards.forEach(function (c) {
          if (!c.hidden) anyVisible = true;
        });
        group.hidden = !anyVisible;
      });

      buttons.forEach(function (btn) {
        var active = btn.getAttribute('data-pub-filter') === filter;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      });

      if (counter) {
        counter.textContent = filter === 'all'
          ? 'Showing all ' + total + ' works'
          : 'Showing ' + visible + ' of ' + total + ' works';
      }
    }

    buttons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyFilter(btn.getAttribute('data-pub-filter') || 'all');
      });
    });

    applyFilter('all');

    function revealHashTarget() {
      var hash = window.location.hash;
      if (!hash || hash.indexOf('#pub-') !== 0) return;
      var target = document.getElementById(hash.slice(1));
      if (target && target.hidden) {
        applyFilter('all');
        target.scrollIntoView();
      }
    }
    window.addEventListener('hashchange', revealHashTarget);
    revealHashTarget();
  }

  // ---- BibTeX toggles & copy -------------------------------------------------
  function initBibtex() {
    document.querySelectorAll('[data-bib-toggle]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var targetId = btn.getAttribute('data-bib-toggle');
        var box = targetId ? document.getElementById(targetId) : null;
        if (!box) return;
        var expanded = btn.getAttribute('aria-expanded') === 'true';
        box.hidden = expanded;
        btn.setAttribute('aria-expanded', String(!expanded));
      });
    });

    document.querySelectorAll('[data-bib-copy]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var targetId = btn.getAttribute('data-bib-copy');
        var box = targetId ? document.getElementById(targetId) : null;
        var pre = box ? box.querySelector('pre') : null;
        if (!pre) return;
        copyText(pre.textContent || '', function () {
          var orig = btn.textContent;
          btn.textContent = 'Copied!';
          window.setTimeout(function () { btn.textContent = orig; }, 1500);
        });
      });
    });
  }

  // ---- Paper figure lightbox -------------------------------------------------
  function initLightbox() {
    var lb = document.getElementById('lightbox');
    var lbImg = document.getElementById('lightbox-img');
    var lbCap = document.getElementById('lightbox-caption');
    var closeBtn = document.getElementById('lightbox-close');
    if (!lb || !lbImg) return;

    var lastFocused = null;

    function openLightbox(trigger) {
      var img = trigger.querySelector('img');
      var fullSrc = trigger.getAttribute('data-full') || (img ? img.src : '');
      if (!fullSrc) return;
      lastFocused = document.activeElement;
      lbImg.src = fullSrc;
      lbImg.alt = img ? img.alt : 'Publication figure';
      if (lbCap) {
        var capText = trigger.getAttribute('data-caption') || (img ? img.alt : '');
        lbCap.textContent = capText;
      }
      lb.classList.add('open');
      lb.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      if (closeBtn) closeBtn.focus();
    }

    function closeLightbox() {
      if (!lb.classList.contains('open')) return;
      lb.classList.remove('open');
      lb.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
      lbImg.removeAttribute('src');
      if (lastFocused && typeof lastFocused.focus === 'function') {
        lastFocused.focus();
      }
    }

    document.querySelectorAll('[data-lightbox]').forEach(function (trigger) {
      trigger.addEventListener('click', function () { openLightbox(trigger); });
    });

    if (closeBtn) closeBtn.addEventListener('click', closeLightbox);
    lb.addEventListener('click', function (e) {
      if (e.target === lb) closeLightbox();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeLightbox();
    });
  }

  // ---- Same-origin GitHub star counts ----------------------------------------
  function initStars() {
    var badges = document.querySelectorAll('[data-gh-repo]');
    if (!badges.length) return;
    fetch('static/data/stars.json')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data || !data.repos) return;
        badges.forEach(function (el) {
          var repo = el.getAttribute('data-gh-repo');
          var cnt = data.repos[repo];
          if (typeof cnt === 'number') {
            el.textContent = '\u2605 ' + cnt;
          }
        });
      })
      .catch(function () {});
  }

  document.addEventListener('DOMContentLoaded', function () {
    initPhotoSwitcher();
    initContacts();
    initPubFilter();
    initBibtex();
    initLightbox();
    initStars();
  });
})();
