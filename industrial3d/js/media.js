/* Full-size preview for figures and annotated room images. */
(function () {
  'use strict';

  const dialog = document.createElement('dialog');
  dialog.className = 'lightbox';
  dialog.setAttribute('aria-label', 'Figure preview');

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'lightbox-close';
  close.setAttribute('aria-label', 'Close (Esc)');
  close.textContent = '×';

  const stage = document.createElement('div');
  stage.className = 'lightbox-stage';
  const caption = document.createElement('p');
  caption.className = 'lightbox-caption';
  dialog.append(close, stage, caption);
  document.body.appendChild(dialog);

  dialog.addEventListener('click', function (event) {
    if (event.target === dialog || event.target === close) dialog.close();
  });
  dialog.addEventListener('close', function () {
    if (!dialog.open) stage.replaceChildren();
  });

  document.querySelectorAll('[data-zoom="image"]').forEach(function (trigger) {
    const preview = trigger.querySelector('img');
    const src = trigger.dataset.full || preview.getAttribute('src');
    if (!/^assets\/[a-zA-Z0-9_./-]+$/.test(src)) return;
    trigger.classList.add('zoomable');
    trigger.tabIndex = 0;
    trigger.setAttribute('role', 'button');
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-label', 'Enlarge ' + preview.alt);

    function open() {
      if (!dialog.showModal) {
        window.location.href = src;
        return;
      }
      const image = new Image();
      image.src = src;
      image.alt = preview.alt;
      stage.replaceChildren(image);
      caption.textContent = trigger.dataset.caption || '';
      if (trigger.dataset.full) {
        const link = document.createElement('a');
        link.href = src;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Open full resolution ↗';
        caption.append(' ', link);
      }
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
