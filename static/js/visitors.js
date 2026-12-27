// The local fixture lives under scripts/, excluded from GitHub Pages.
(function () {
  'use strict';

  const section = document.getElementById('visitors');
  const preview = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const rawEndpoint = section?.dataset.endpoint || document.currentScript?.dataset.endpoint;
  const endpoint = preview ? 'scripts/visitors/preview.json' : rawEndpoint;
  if (!section || !endpoint || (!preview && location.origin !== 'https://pointcloudyc.github.io')) return;

  const total = section.querySelector('.visitor-total');
  const range = section.querySelector('.visitor-range');
  const info = document.getElementById('visitor-info');
  const privacy = document.getElementById('visitor-privacy');
  let globe, data;

  function render() {
    const current = data[range.value];
    total.textContent = current.total.toLocaleString('en') + (current.total === 1 ? ' visitor' : ' visitors');
    range.hidden = false;
    globe?.setPlaces(current.regions);
  }

  range.addEventListener('change', render);
  info.addEventListener('click', () => {
    privacy.hidden = !privacy.hidden;
    info.setAttribute('aria-expanded', String(!privacy.hidden));
  });

  async function loadCounts(method) {
    total.textContent = 'Loading…';
    const timer = new AbortController();
    const timeout = setTimeout(() => timer.abort(), 8000);
    try {
      const response = await fetch(endpoint, {
        method, credentials: 'omit', referrerPolicy: 'no-referrer',
        redirect: 'error', cache: 'no-store', signal: timer.signal
      });
      if (!response.ok) throw new Error();
      const result = await response.json();
      for (const period of [7, 30]) {
        const stats = result[period];
        if (!Number.isSafeInteger(stats.total) || stats.total < 0 ||
            !Array.isArray(stats.regions) || !stats.regions.every(code => /^[A-Z]{2}$/.test(code))) throw new Error();
      }
      data = result;
      render();
    } catch {
      if (!data) section.hidden = true;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function loadGlobe() {
    try {
      const { createGlobe } = await import('./visitor-earth.js?v=2');
      globe = await createGlobe(section);
      if (data) globe.setPlaces(data[range.value].regions);
    } catch {
      // The caption is usable without the map.
      section.querySelector('.visitor-earth').remove();
    }
  }

  function start() {
    if (document.visibilityState !== 'visible') return;
    document.removeEventListener('visibilitychange', start);
    section.hidden = false;
    document.getElementById('visitor-preview').hidden = !preview;
    if (preview) {
      document.getElementById('visitor-local-note').hidden = false;
      loadCounts('GET');
    } else if (navigator.globalPrivacyControl || navigator.doNotTrack === '1' || window.doNotTrack === '1') {
      total.textContent = '';
      const show = document.createElement('button');
      show.type = 'button';
      show.id = 'visitor-read';
      show.textContent = 'Show visitor count';
      show.title = 'View counts without being counted';
      show.addEventListener('click', () => loadCounts('GET'));
      total.append(show);
    } else {
      loadCounts('POST');
    }

    if (!('IntersectionObserver' in window)) return loadGlobe();
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) {
        observer.disconnect();
        loadGlobe();
      }
    }, { rootMargin: '320px' });
    observer.observe(section);
  }

  document.addEventListener('visibilitychange', start);
  start();
})();
