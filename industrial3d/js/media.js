/* Full-size preview for figures and annotated room images with gallery navigation. */
(function () {
  'use strict';

  var triggers = Array.prototype.slice.call(document.querySelectorAll('[data-zoom="image"]'));
  var items = [];
  triggers.forEach(function (trigger) {
    var preview = trigger.querySelector('img');
    if (!preview) return;
    var hasFull = Boolean(trigger.dataset.full);
    var src = trigger.dataset.full || preview.getAttribute('src') || '';
    if (!/^assets\/[a-zA-Z0-9_./-]+$/.test(src)) return;
    items.push({
      trigger: trigger,
      src: src,
      alt: preview.alt || '',
      caption: trigger.dataset.caption || preview.alt || '',
      hasFull: hasFull
    });
  });

  if (!items.length) return;

  var dialog = document.createElement('dialog');
  dialog.className = 'lightbox';
  dialog.setAttribute('aria-label', 'Figure preview');

  var close = document.createElement('button');
  close.type = 'button';
  close.className = 'lightbox-close';
  close.setAttribute('aria-label', 'Close (Esc)');
  close.textContent = '×';

  var stage = document.createElement('div');
  stage.className = 'lightbox-stage';

  var caption = document.createElement('p');
  caption.className = 'lightbox-caption';
  caption.setAttribute('aria-live', 'polite');

  var controls = document.createElement('div');
  controls.className = 'lightbox-controls';

  var prev = document.createElement('button');
  prev.type = 'button';
  prev.className = 'lightbox-nav';
  prev.setAttribute('aria-label', 'Previous figure');
  prev.textContent = '←';

  var count = document.createElement('span');
  count.className = 'lightbox-count';

  var next = document.createElement('button');
  next.type = 'button';
  next.className = 'lightbox-nav';
  next.setAttribute('aria-label', 'Next figure');
  next.textContent = '→';

  var fullLink = document.createElement('a');
  fullLink.className = 'lightbox-full-link';
  fullLink.target = '_blank';
  fullLink.rel = 'noopener noreferrer';
  fullLink.textContent = 'Open full resolution ↗';

  controls.append(prev, count, next, fullLink);
  dialog.append(close, stage, caption, controls);
  document.body.appendChild(dialog);

  var index = 0;

  function show(position) {
    index = (position + items.length) % items.length;
    var item = items[index];
    var image = new Image();
    image.src = item.src;
    image.alt = item.alt;
    stage.replaceChildren(image);
    caption.textContent = item.caption;
    var multi = items.length > 1;
    prev.hidden = next.hidden = count.hidden = !multi;
    if (multi) count.textContent = (index + 1) + ' / ' + items.length;
    fullLink.hidden = !item.hasFull;
    if (item.hasFull) fullLink.href = item.src;
    else fullLink.removeAttribute('href');
    controls.hidden = !multi && !item.hasFull;
  }

  prev.addEventListener('click', function () { show(index - 1); });
  next.addEventListener('click', function () { show(index + 1); });

  dialog.addEventListener('click', function (event) {
    if (event.target === dialog || event.target === close) dialog.close();
  });

  dialog.addEventListener('keydown', function (event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowRight' && items.length > 1) {
      event.preventDefault();
      show(index + 1);
    } else if (event.key === 'ArrowLeft' && items.length > 1) {
      event.preventDefault();
      show(index - 1);
    }
  });

  dialog.addEventListener('close', function () {
    if (!dialog.open) stage.replaceChildren();
  });

  items.forEach(function (item, idx) {
    var trigger = item.trigger;
    trigger.classList.add('zoomable');
    trigger.tabIndex = 0;
    trigger.setAttribute('role', 'button');
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-label', 'Enlarge ' + item.alt);

    function open() {
      if (!dialog.showModal) {
        window.location.href = item.src;
        return;
      }
      show(idx);
      dialog.showModal();
    }

    trigger.addEventListener('click', open);
    trigger.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        open();
      }
    });
  });
})();
