// Shared page-chrome widgets for the main site + blog (Contour & Ink design system).
// Each block no-ops if its markup isn't present on the page, so this file is safe
// to include on any page regardless of which widgets it actually uses.

// Reading progress bar — thin fill reflecting scroll position through the page
(function () {
  var fill = document.getElementById('progress-fill');
  if (!fill) return;
  var ticking = false;
  function update() {
    var scrollTop = window.scrollY || document.documentElement.scrollTop;
    var height = document.documentElement.scrollHeight - window.innerHeight;
    var pct = height > 0 ? scrollTop / height : 0;
    fill.style.transform = 'scaleX(' + Math.min(1, Math.max(0, pct)) + ')';
    ticking = false;
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { requestAnimationFrame(update); ticking = true; }
  }, { passive: true });
  update();
})();

// Back-to-top button — fades in once the reader has scrolled past the header
(function () {
  var btn = document.getElementById('back-to-top');
  if (!btn) return;
  window.addEventListener('scroll', function () {
    btn.classList.toggle('visible', window.scrollY > 480);
  }, { passive: true });
  btn.addEventListener('click', function () {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
})();

// Section dot-rail — highlights the section currently in view (used on industrial3d/)
(function () {
  var rail = document.getElementById('section-rail');
  if (!rail || !('IntersectionObserver' in window)) return;
  var links = Array.prototype.slice.call(rail.querySelectorAll('a'));
  var linkById = {};
  var targets = [];
  links.forEach(function (a) {
    var id = a.getAttribute('href').slice(1);
    var el = document.getElementById(id);
    if (el) { linkById[id] = a; targets.push(el); }
  });
  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        links.forEach(function (a) { a.classList.remove('active'); });
        linkById[entry.target.id].classList.add('active');
      }
    });
  }, { rootMargin: '-45% 0px -50% 0px', threshold: 0 });
  targets.forEach(function (t) { observer.observe(t); });
})();

// Top navigation active-section tracking for single-page anchor links
(function () {
  var nav = document.querySelector('.topnav');
  if (!nav) return;
  var hashLinks = Array.prototype.slice.call(nav.querySelectorAll('a[href^="#"]'));
  if (!hashLinks.length) return;

  var homeLink = null;
  var sections = [];
  hashLinks.forEach(function (a) {
    var id = a.getAttribute('href').slice(1);
    if (id === 'top') {
      homeLink = a;
      return;
    }
    var el = document.getElementById(id);
    if (el) sections.push({ id: id, el: el, link: a });
  });
  if (!sections.length) return;

  function setActive(activeLink) {
    hashLinks.forEach(function (a) {
      var isActive = a === activeLink;
      a.classList.toggle('active', isActive);
      if (isActive) {
        a.setAttribute('aria-current', 'location');
      } else {
        a.removeAttribute('aria-current');
      }
    });
  }

  var ticking = false;
  function updateActive() {
    var offset = 120;
    var chosen = homeLink || sections[0].link;
    var nearBottom = window.scrollY > 0 &&
      (window.innerHeight + window.scrollY) >= (document.documentElement.scrollHeight - 24);
    if (nearBottom) {
      chosen = sections[sections.length - 1].link;
    } else {
      for (var i = 0; i < sections.length; i++) {
        if (sections[i].el.getBoundingClientRect().top <= offset) {
          chosen = sections[i].link;
        }
      }
    }
    setActive(chosen);
    ticking = false;
  }

  window.addEventListener('scroll', function () {
    if (!ticking) {
      requestAnimationFrame(updateActive);
      ticking = true;
    }
  }, { passive: true });

  hashLinks.forEach(function (a) {
    a.addEventListener('click', function () {
      setActive(a);
    });
  });

  updateActive();
})();
