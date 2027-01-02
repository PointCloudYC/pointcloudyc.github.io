/* Navigation: light-first theme switcher, mobile menu toggle, active link */
(function () {
  'use strict';

  var THEME_KEY = 'i3d-theme-v2';
  var THEME_COLORS = {
    light: '#f7f9fc',
    dark: '#08101f'
  };
  var root = document.documentElement;

  function getTheme() {
    try {
      var saved = localStorage.getItem(THEME_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch (e) {
      // Ignore storage restrictions
    }
    return 'light';
  }

  function applyTheme(theme) {
    var mode = theme === 'dark' ? 'dark' : 'light';
    root.setAttribute('data-theme', mode);

    var metaColor = document.querySelector('meta[name="theme-color"]');
    if (metaColor) metaColor.setAttribute('content', THEME_COLORS[mode]);

    var btn = document.getElementById('themeToggle');
    if (btn) {
      var nextLabel = mode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
      btn.setAttribute('aria-pressed', mode === 'dark' ? 'true' : 'false');
      btn.setAttribute('aria-label', nextLabel);
      btn.setAttribute('title', nextLabel);
    }

    try {
      localStorage.setItem(THEME_KEY, mode);
    } catch (e) {
      // Ignore storage restrictions
    }
  }

  applyTheme(getTheme());

  document.addEventListener('DOMContentLoaded', function () {
    applyTheme(root.getAttribute('data-theme') || getTheme());

    var themeBtn = document.getElementById('themeToggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        applyTheme(next);
      });
    }

    var hamburger = document.getElementById('navHamburger');
    var navLinks  = document.getElementById('navLinks');

    function closeMenu() {
      if (!navLinks || !hamburger) return;
      navLinks.classList.remove('open');
      hamburger.setAttribute('aria-expanded', 'false');
    }

    if (hamburger && navLinks) {
      hamburger.addEventListener('click', function () {
        var open = navLinks.classList.toggle('open');
        hamburger.setAttribute('aria-expanded', open ? 'true' : 'false');
      });

      document.addEventListener('click', function (e) {
        if (!hamburger.contains(e.target) && !navLinks.contains(e.target)) {
          closeMenu();
        }
      });

      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') closeMenu();
      });

      navLinks.querySelectorAll('.nav-link').forEach(function (link) {
        link.addEventListener('click', closeMenu);
      });
    }

    var current = window.location.pathname.split('/').pop() || 'index.html';
    document.querySelectorAll('.nav-link[data-page]').forEach(function (link) {
      if (link.dataset.page === current) {
        link.classList.add('active');
        link.setAttribute('aria-current', 'page');
      }
    });
  });
})();
