// homepage.js — Interactions for Chao Yin's academic homepage.
// Zero inline scripts or handlers; safe DOM updates only.
(function () {
  'use strict';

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

  // ---- Anti-scraper contact reveal & copy ------------------------------------
  function initContacts() {
    var emailBtn = document.getElementById('contact-email');
    var wechatBtn = document.getElementById('contact-wechat');
    var panel = document.getElementById('contact-reveal');
    if (!panel) return;

    var activeKey = null;

    function setExpanded(key) {
      if (emailBtn) emailBtn.setAttribute('aria-expanded', String(key === 'email'));
      if (wechatBtn) wechatBtn.setAttribute('aria-expanded', String(key === 'wechat'));
    }

    function closePanel() {
      panel.hidden = true;
      panel.textContent = '';
      activeKey = null;
      setExpanded(null);
    }

    function showPanel(key, nodeList) {
      panel.textContent = '';
      nodeList.forEach(function (n) { panel.appendChild(n); });
      panel.hidden = false;
      activeKey = key;
      setExpanded(key);
    }

    if (emailBtn) {
      emailBtn.addEventListener('click', function () {
        if (activeKey === 'email') {
          closePanel();
          return;
        }
        var user = ['cyin', 'ac'].join('');
        var host = ['connect', 'ust', 'hk'].join('.');
        var addr = user + '@' + host;

        var link = document.createElement('a');
        link.href = 'mai' + 'lto:' + addr;
        link.textContent = addr;

        var note = document.createElement('span');
        note.className = 'contact-copied';
        note.textContent = ' (copied)';

        showPanel('email', [document.createTextNode('Email: '), link, note]);
        copyText(addr);
      });
    }

    if (wechatBtn) {
      wechatBtn.addEventListener('click', function () {
        if (activeKey === 'wechat') {
          closePanel();
          return;
        }
        var wid = ['ychao', 'online'].join('');
        var code = document.createElement('code');
        code.textContent = wid;

        var note = document.createElement('span');
        note.className = 'contact-copied';
        note.textContent = ' (copied)';

        showPanel('wechat', [document.createTextNode('WeChat ID: '), code, note]);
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
          ? 'Showing all ' + total + ' listed works'
          : 'Showing ' + visible + ' of ' + total + ' listed works';
      }
    }

    buttons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyFilter(btn.getAttribute('data-pub-filter') || 'all');
      });
    });

    applyFilter('featured');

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
    var count = document.getElementById('lightbox-count');
    var paper = document.getElementById('lightbox-paper');
    var prev = document.getElementById('lightbox-prev');
    var next = document.getElementById('lightbox-next');
    if (!lb || !lbImg) return;

    var triggers = Array.from(document.querySelectorAll('.pub-card [data-lightbox]'));
    var figures, index;

    function show(position) {
      index = (position + figures.length) % figures.length;
      var trigger = figures[index];
      var link = trigger.closest('.pub-card').querySelector('.pub-links a');
      lbImg.src = trigger.dataset.full;
      lbImg.alt = trigger.querySelector('img').alt;
      lbCap.textContent = trigger.dataset.caption || lbImg.alt;
      count.textContent = (index + 1) + ' / ' + figures.length;
      paper.hidden = !link;
      if (link) paper.href = link.href;
    }

    triggers.forEach(function (trigger) {
      trigger.addEventListener('click', function () {
        if (!lb.showModal) {
          window.location.href = trigger.dataset.full;
          return;
        }
        figures = triggers.filter(function (item) { return !item.closest('[hidden]'); });
        prev.hidden = next.hidden = count.hidden = figures.length < 2;
        show(figures.indexOf(trigger));
        lb.showModal();
      });
    });

    prev.addEventListener('click', function () { show(index - 1); });
    next.addEventListener('click', function () { show(index + 1); });
    document.getElementById('lightbox-close').addEventListener('click', function () { lb.close(); });
    lb.addEventListener('click', function (e) {
      if (e.target === lb) lb.close();
    });
    lb.addEventListener('keydown', function (e) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight') next.click();
      if (e.key === 'ArrowLeft') prev.click();
    });
    lb.addEventListener('close', function () {
      if (!lb.open) lbImg.removeAttribute('src');
    });
  }

  // ---- Industrial3D scan / ground-truth comparison ---------------------------
  function initScene() {
    var scene = document.getElementById('industrial3d-scene');
    if (!scene) return;
    var slider = scene.querySelector('input');
    var divider = scene.querySelector('.scene-divider');
    var buttons = scene.querySelectorAll('button');
    var images = scene.querySelectorAll('img');

    function render() {
      var split = slider.valueAsNumber;
      var preset = split > 0 && split < 100 ? '50' : slider.value;
      scene.style.setProperty('--split', split + '%');
      divider.hidden = split === 0 || split === 100;
      images[0].setAttribute('aria-hidden', String(split === 0));
      images[1].setAttribute('aria-hidden', String(split === 100));
      slider.setAttribute('aria-valuetext', split + '% RGB scan, ' + (100 - split) + '% class labels');
      buttons.forEach(function (button) {
        button.setAttribute('aria-pressed', String(button.value === preset));
      });
    }

    slider.addEventListener('input', render);
    buttons.forEach(function (button) {
      button.addEventListener('click', function () {
        slider.value = button.value;
        render();
      });
    });

    // Let native lazy loading finish before enabling the controls.
    function ready() {
      if (!images[0].complete || !images[1].complete) return;
      scene.hidden = !images[0].naturalWidth;
      if (scene.hidden || !images[1].naturalWidth) return;
      render();
      slider.hidden = false;
      scene.classList.add('scene-ready');
    }
    images.forEach(function (image) {
      image.addEventListener('load', ready);
      image.addEventListener('error', ready);
    });
    ready();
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
    initContacts();
    initPubFilter();
    initBibtex();
    initLightbox();
    initScene();
    initStars();
  });
})();
