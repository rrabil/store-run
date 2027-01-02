/*
 * Docs That Work: the image frame.
 *
 * One frame for every site tool. Adapters (MkDocs, Docusaurus, Quarto)
 * load this file and image-frame.css. It has no dependencies.
 *
 * The frame has an expand button, a footer with the image's description,
 * and a button that copies a link to the image. The larger view has zoom
 * controls.
 *
 * Two ways in:
 *   ImageFrame.mountAll()     Frames each <img data-imf="on"> that stands
 *                             alone. MkDocs and Quarto use this. Their
 *                             adapters add data-imf and the id in the build.
 *   ImageFrame.enhance(fig)   Adds the controls to a frame that is already in
 *                             the page. Docusaurus uses this, because React
 *                             must own the elements that it made.
 *
 * Settings on an image: data-imf="off" leaves it out. data-expand="footer"
 * moves the expand button from the corner to the footer.
 */
(function (root) {
  'use strict';

  const ICONS = {
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.7"/><path d="m4 18 5.5-5 3.5 3 3-2.5 4.5 4"/>',
    expand: '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3.1-3.1a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3.1 3.1a4 4 0 0 0 5.7 5.7l1-1"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  };
  const MAX_ZOOM = 4;
  const ZOOM_STEP = 1.5;

  const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;

  function el(tag, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  function button(icon, label, className) {
    const b = el('button', `imf-btn ${className || ''}`.trim());
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.title = label;
    b.innerHTML = svg(icon);
    return b;
  }

  /* ---- The larger view ---- */

  function openLarger(fig, img) {
    const dialog = el('dialog', 'imf-dialog');
    dialog.setAttribute('aria-label', 'Larger view');
    const tools = el('div', 'imf-tools');
    const zoomIn = button('plus', 'Zoom in');
    const zoomOut = button('minus', 'Zoom out');
    const fit = button('fit', 'Fit to view');
    const close = button('close', 'Close');
    tools.append(zoomIn, zoomOut, fit, close);

    const view = el('div', 'imf-view');
    view.tabIndex = 0; // so the arrow keys can scroll a zoomed image
    view.setAttribute('role', 'group');
    view.setAttribute('aria-label', 'Image');
    const big = new Image();
    big.alt = img.alt;
    view.append(big);

    const foot = el('div', 'imf-foot');
    foot.innerHTML = svg('image');
    const caption = fig.querySelector('.imf-caption').cloneNode(true);
    caption.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    const text = el('div', 'imf-caption');
    text.append(...caption.childNodes);
    if (caption.hasAttribute('aria-hidden')) text.setAttribute('aria-hidden', 'true');
    foot.append(text);

    dialog.append(tools, view, foot);
    fig.append(dialog); // inside the frame, so it keeps the site's colors

    let zoom = 1;
    const draw = () => {
      const w = big.naturalWidth || img.clientWidth;
      const h = big.naturalHeight || img.clientHeight;
      if (!w || !h) return;
      const s = getComputedStyle(view);
      const roomW = view.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
      const roomH = view.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom);
      // A drawing stays sharp at any size. A photo blurs, so limit it.
      const limit = /\.svg(?:[?#]|$)|^data:image\/svg/i.test(big.src) ? Infinity : 1.5;
      big.style.width = `${Math.floor(w * Math.min(roomW / w, roomH / h, limit) * zoom)}px`;
      zoomOut.disabled = fit.disabled = zoom <= 1;
      zoomIn.disabled = zoom >= MAX_ZOOM;
    };
    const setZoom = (z) => {
      // Keep the point in the middle of the view where it is.
      const x = (view.scrollLeft + view.clientWidth / 2) / view.scrollWidth;
      const y = (view.scrollTop + view.clientHeight / 2) / view.scrollHeight;
      const from = document.activeElement;
      zoom = Math.min(MAX_ZOOM, Math.max(1, z));
      draw();
      view.scrollTo(x * view.scrollWidth - view.clientWidth / 2, y * view.scrollHeight - view.clientHeight / 2);
      // A disabled button loses the focus. Keep it in the toolbar.
      if (from && from.disabled) (zoom <= 1 ? zoomIn : zoomOut).focus();
    };
    zoomIn.onclick = () => setZoom(zoom * ZOOM_STEP);
    zoomOut.onclick = () => setZoom(zoom / ZOOM_STEP);
    fit.onclick = () => setZoom(1);
    close.onclick = () => dialog.close();
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.close(); // the area outside the view
    });
    dialog.addEventListener('close', () => dialog.remove());
    big.addEventListener('load', draw);
    big.src = img.currentSrc || img.src;
    dialog.showModal();
    close.focus();
    new ResizeObserver(draw).observe(view);
  }

  /* ---- The frame ---- */

  /* The same image twice on one page would give two equal ids. */
  function uniqueId(fig) {
    if (!fig.id || document.getElementById(fig.id) === fig) return;
    const base = fig.id;
    let n = 2;
    while (document.getElementById(`${base}-${n}`)) n++;
    fig.id = `${base}-${n}`;
  }

  function enhance(fig) {
    const img = fig.querySelector('.imf-stage img');
    const foot = fig.querySelector(':scope > .imf-foot');
    if (!img || !foot || fig.hasAttribute('data-imf-ready')) return;
    fig.setAttribute('data-imf-ready', '');
    uniqueId(fig);

    const open = () => openLarger(fig, img);
    const expand = button('expand', 'Expand image', 'imf-expand');
    expand.onclick = open;
    img.addEventListener('click', open);

    const status = el('span', 'imf-status');
    status.setAttribute('role', 'status');
    const link = button('link', 'Copy link to this image', 'imf-link');
    let timer;
    link.onclick = async () => {
      const id = fig.id || fig.getAttribute('data-link-id');
      const url = location.href.split('#')[0] + (id ? `#${encodeURIComponent(id)}` : '');
      try {
        await navigator.clipboard.writeText(url);
        status.textContent = 'Link copied';
      } catch {
        status.textContent = 'Could not copy the link';
      }
      clearTimeout(timer);
      timer = setTimeout(() => (status.textContent = ''), 2000);
    };

    foot.insertAdjacentHTML('afterbegin', svg('image'));
    foot.append(status);
    if (fig.getAttribute('data-expand') === 'footer') foot.append(expand);
    else img.parentNode.append(expand);
    foot.append(link);
  }

  const hasText = (nodes) => nodes.some((n) => (n.nodeType === 3 ? n.data.trim() : n.nodeType === 1 && !/^(IMG|BR)$/.test(n.tagName)));

  /* An image in a sentence, a link, a heading, or a table stays as it is. */
  function standsAlone(img) {
    if (img.closest('a, button, summary, table, h1, h2, h3, h4, h5, h6, .imf')) return false;
    if (/^(P|SPAN|LI)$/.test(img.parentNode.tagName)) return !hasText([...img.parentNode.childNodes]);
    return true;
  }

  /* Build the frame around one image, then add the controls. */
  function frame(img) {
    if (!img.alt.trim() || !standsAlone(img)) return null;
    let old = img.closest('figure');
    let caption = null;
    if (old) {
      // Use the figure's caption only if the figure holds this one image.
      caption = old.querySelector('figcaption');
      const copyOfOld = old.cloneNode(true);
      copyOfOld.querySelectorAll('figcaption').forEach((n) => n.remove());
      if (old.querySelectorAll('img').length > 1 || copyOfOld.textContent.trim()) old = caption = null;
    }
    const clean = (s) => s.replace(/\s+/g, ' ').trim();
    const own = caption && clean(caption.textContent) ? caption : null;
    const same = !own || clean(own.textContent) === clean(img.alt);

    const fig = el('figure', 'imf');
    const id = (old && old.id) || img.id;
    // Quarto puts the id of a figure on the box around it. Link to that box.
    const box = img.closest('.quarto-figure[id]');
    if (id) fig.id = id;
    else if (box) fig.setAttribute('data-link-id', box.id);
    img.removeAttribute('id');
    const expandAt = img.getAttribute('data-expand');
    if (expandAt) fig.setAttribute('data-expand', expandAt);

    const stage = el('div', 'imf-stage');
    const foot = el(same ? 'div' : 'figcaption', 'imf-foot');
    const text = el('div', 'imf-caption');
    if (own) text.append(...own.childNodes);
    else text.textContent = img.alt;
    // A screen reader reads the alt text. Do not read the same words again.
    if (same) text.setAttribute('aria-hidden', 'true');
    foot.append(text);

    const parent = img.parentNode;
    if (old) old.replaceWith(fig);
    else if (parent.tagName === 'P') parent.before(fig);
    else img.replaceWith(fig);
    stage.append(img);
    fig.append(stage, foot);
    if (!old && parent.tagName === 'P' && !parent.querySelector('img')) parent.remove();
    enhance(fig);
    return fig;
  }

  function mountAll(scope) {
    const figs = [...(scope || document).querySelectorAll('img[data-imf]:not([data-imf="off"])')].map(frame);
    // The browser went to the linked image before the frames moved the page.
    const target = location.hash.length > 1 && figs.find((f) => f && [f.id, f.getAttribute('data-link-id')].includes(decodeURIComponent(location.hash.slice(1))));
    if (target) target.scrollIntoView();
  }

  root.ImageFrame = {enhance, frame, mountAll};
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => mountAll());
  else mountAll();
})(window);
