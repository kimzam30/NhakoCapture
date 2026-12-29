/* NhakoCapture — tool rail
 *
 * Tools, inks, stroke weights, undo/redo and the two finishing actions.
 *
 * Positioned outside the selection so it never covers the thing being
 * annotated: below by default, flipped above when there is no room, clamped
 * horizontally so it can never sit half offscreen, and overlaid at reduced
 * opacity only when the frame is too tall for either.
 */
(() => {
  'use strict';

  const NC = globalThis.NhakoCapture;
  if (!NC || NC.modules.rail) return;

  const ICON = {
    pencil:
      '<path d="M15.5 4.5 19.5 8.5 8.5 19.5 4 20.5 5 16 15.5 4.5Z" fill="currentColor" fill-opacity="0.2"/>' +
      '<path d="M13 7l4 4" stroke-width="1.5"/>',
    arrow:
      '<path d="M6 18 18 6"/>' +
      '<path d="M10 6h8v8l-3.2-3.2L10 6Z" fill="currentColor" fill-opacity="0.24"/>',
    blur:
      '<rect x="3.5" y="3.5" width="17" height="17" rx="3.5" fill="currentColor" fill-opacity="0.16"/>' +
      '<circle cx="8.5" cy="8.5" r="1.15" fill="currentColor" stroke="none"/>' +
      '<circle cx="12" cy="8.5" r="1.15" fill="currentColor" fill-opacity="0.7" stroke="none"/>' +
      '<circle cx="15.5" cy="8.5" r="1.15" fill="currentColor" fill-opacity="0.4" stroke="none"/>' +
      '<circle cx="8.5" cy="12" r="1.15" fill="currentColor" fill-opacity="0.7" stroke="none"/>' +
      '<circle cx="12" cy="12" r="1.15" fill="currentColor" stroke="none"/>' +
      '<circle cx="15.5" cy="12" r="1.15" fill="currentColor" fill-opacity="0.7" stroke="none"/>' +
      '<circle cx="8.5" cy="15.5" r="1.15" fill="currentColor" fill-opacity="0.4" stroke="none"/>' +
      '<circle cx="12" cy="15.5" r="1.15" fill="currentColor" fill-opacity="0.7" stroke="none"/>' +
      '<circle cx="15.5" cy="15.5" r="1.15" fill="currentColor" stroke="none"/>',
    highlight:
      '<path d="M14.5 4.5 19.5 9.5 10.5 18.5H5.5V13.5L14.5 4.5Z" fill="currentColor" fill-opacity="0.2"/>' +
      '<path d="M4 20.5h16" stroke-opacity="0.55" stroke-width="2"/>',
    text:
      '<rect x="4" y="4" width="16" height="4" rx="1.2" fill="currentColor" fill-opacity="0.18" stroke="none"/>' +
      '<path d="M5 7V4.5h14V7"/><path d="M12 4.5V19.5"/><path d="M8.5 19.5h7"/>',
    zoom:
      '<circle cx="10.5" cy="10.5" r="7" fill="currentColor" fill-opacity="0.16"/>' +
      '<path d="m15.8 15.8 4.7 4.7"/><path d="M10.5 7.5v6"/><path d="M7.5 10.5h6"/>',
    undo:
      '<path d="M7 9H3.5V5.5"/><path d="M4 9a8.2 8.2 0 1 1 2 9.5"/>',
    redo:
      '<path d="M17 9h3.5V5.5"/><path d="M20 9a8.2 8.2 0 1 0-2 9.5"/>',
    copy:
      '<rect x="9" y="8.5" width="11.5" height="12" rx="2.4" fill="currentColor" fill-opacity="0.2"/>' +
      '<path d="M6 15.5H5.5A2.5 2.5 0 0 1 3 13V5.5A2.5 2.5 0 0 1 5.5 3H13a2.5 2.5 0 0 1 2.5 2.5V6"/>',
    save:
      '<path d="M4 15.5v3A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5v-3" fill="currentColor" fill-opacity="0.14"/>' +
      '<path d="M12 3.5V15"/><path d="m8 11 4 4 4-4"/>',
    popout:
      '<rect x="3.5" y="5.5" width="14" height="14" rx="2.5" fill="currentColor" fill-opacity="0.18"/>' +
      '<path d="M13 4h7v7"/><path d="M20 4 11.5 12.5"/>',
  };

  /* Named for what they do to the picture, in the words people already use
   * for them. The ids are internal and stay put; the keys match the labels. */
  const TOOLS = [
    { id: 'pencil', label: 'Pen', key: 'P' },
    { id: 'arrow', label: 'Arrow', key: 'A' },
    { id: 'blur', label: 'Blur', key: 'B' },
    { id: 'highlight', label: 'Highlighter', key: 'H' },
    { id: 'text', label: 'Text', key: 'T' },
    { id: 'zoom', label: 'Magnifier', key: 'Z' },
  ];

  const INKS = ['red', 'amber', 'green', 'blue', 'pink', 'white', 'black'];

  /* Shortcut hints in the platform's own notation. A Mac user reading
   * "Ctrl+Z" in a tooltip has to translate it; "⌘Z" they just read. */
  const IS_MAC = /Mac|iPhone|iPad/.test(
    globalThis.navigator?.userAgentData?.platform || globalThis.navigator?.platform || '');
  const MOD = IS_MAC ? '⌘' : 'Ctrl+';
  const SHIFT = IS_MAC ? '⇧' : 'Shift+';

  const svg = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;

  function label(text) {
    const span = document.createElement('span');
    span.className = 'nc-btn__label';
    span.textContent = text;
    return span;
  }

  function iconButton(name, label, hint, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'nc-tool';
    b.appendChild(NC.svg(svg(name)));
    b.title = hint ? `${label} (${hint})` : label;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(); });
    return b;
  }

  function group(rail) {
    const g = document.createElement('div');
    g.className = 'nc-group';
    rail.appendChild(g);
    return g;
  }

  /* `bounds` is the region the rail may occupy, in stage-local CSS pixels.
   * It defaults to the stage itself; the fallback window widens it into the
   * margin around the letterboxed capture. */
  function create({ layer, view, annotate, ops, actions, bounds }) {
    const limit = bounds ?? { top: 0, bottom: view.height, left: 0, right: view.width };
    const rail = document.createElement('div');
    rail.className = 'nc-rail';
    rail.hidden = true;
    rail.setAttribute('role', 'toolbar');
    rail.setAttribute('aria-label', 'Annotation tools');
    rail.addEventListener('pointerdown', (e) => e.stopPropagation());

    /* tools */
    const toolGroup = group(rail);
    const toolButtons = new Map();
    for (const t of TOOLS) {
      const b = iconButton(t.id, t.label, t.key, () => {
        annotate.setTool(annotate.tool === t.id ? null : t.id);
      });
      toolGroup.appendChild(b);
      toolButtons.set(t.id, b);
    }

    /* inks */
    const inkGroup = group(rail);
    const swatches = new Map();
    /* Resolved once, in init(), and read from here afterwards.
     *
     * sync() runs from ops.onChange, which fires on every ops.preview() -- that
     * is, on every pointermove of every stroke. Asking getComputedStyle for
     * seven swatch colours per sample forced seven style recalculations on the
     * one hot path in the whole overlay, for seven values that are fixed at
     * mount and never change. */
    const inkColor = new Map();
    for (const ink of INKS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'nc-swatch';
      b.dataset.ink = ink;
      b.title = ink[0].toUpperCase() + ink.slice(1);  // "Red", "Pink"...
      b.setAttribute('aria-label', `${b.title} ink`);
      b.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        annotate.setColor(inkColor.get(b) ?? getComputedStyle(b).backgroundColor);
      });
      inkGroup.appendChild(b);
      swatches.set(ink, b);
    }

    /* stroke weights */
    const sizeGroup = group(rail);
    const sizeButtons = new Map();
    for (const [name, value] of Object.entries(annotate.SIZES)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'nc-weight';
      b.dataset.weight = name;
      const dot = document.createElement('i');
      dot.style.width = dot.style.height = `${value + 2}px`;
      b.appendChild(dot);
      b.title = `${name[0].toUpperCase()}${name.slice(1)} line`;
      b.setAttribute('aria-label', b.title);
      b.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        annotate.setSize(value);
      });
      sizeGroup.appendChild(b);
      sizeButtons.set(value, b);
    }

    /* history */
    const histGroup = group(rail);
    const undoBtn = iconButton('undo', 'Undo', `${MOD}Z`, () => ops.undo());
    const redoBtn = iconButton('redo', 'Redo', IS_MAC ? `${SHIFT}${MOD}Z` : `${MOD}${SHIFT}Z`,
      () => ops.redo());
    histGroup.append(undoBtn, redoBtn);

    /* finish */
    const doneGroup = group(rail);
    doneGroup.classList.add('nc-group--done');

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'nc-btn nc-btn--primary';
    copyBtn.append(NC.svg(svg('copy')), label('Copy'));
    copyBtn.setAttribute('aria-label', 'Copy to clipboard');
    copyBtn.title = `Copy (${MOD}C)`;
    copyBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); actions.copy(); });

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'nc-btn';
    saveBtn.append(NC.svg(svg('save')), label('Save'));
    saveBtn.setAttribute('aria-label', 'Save image');
    saveBtn.title = `Save (${MOD}S)`;
    saveBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); actions.save(); });

    doneGroup.append(copyBtn, saveBtn);

    if (typeof actions.popout === 'function') {
      const popoutBtn = document.createElement('button');
      popoutBtn.type = 'button';
      popoutBtn.className = 'nc-btn nc-btn--soft';
      popoutBtn.append(NC.svg(svg('popout')), label('Pop out'));
      popoutBtn.setAttribute('aria-label', 'Open in popup editor');
      popoutBtn.title = `Pop out (${MOD}O)`;
      popoutBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); actions.popout(); });
      doneGroup.append(popoutBtn);
    }
    layer.appendChild(rail);

    function sync() {
      for (const [id, b] of toolButtons) b.classList.toggle('is-active', annotate.tool === id);
      for (const [, b] of swatches) {
        b.classList.toggle('is-active', inkColor.get(b) === annotate.color);
      }
      for (const [value, b] of sizeButtons) b.classList.toggle('is-active', annotate.size === value);
      undoBtn.disabled = !ops.canUndo;
      redoBtn.disabled = !ops.canRedo;
    }

    /* Keep the rail off the thing being annotated. */
    function position(rect, reservedTop = 0) {
      if (!rect) { rail.hidden = true; return; }
      rail.hidden = false;
      rail.classList.remove('is-overlaid');

      const box = rail.getBoundingClientRect();
      const GAP = 10;
      const below = rect.y + rect.h + GAP;
      const above = rect.y - GAP - box.height;

      let top;
      if (below + box.height <= limit.bottom) top = below;
      /* `reservedTop` is the bottom of the command pill. Without it a tall
       * frame pushes the rail up into the pill and the two overlap. */
      else if (above >= Math.max(limit.top, reservedTop)) top = above;
      else {
        // Frame leaves no room either side: sit on its bottom edge, dimmed
        // until pointed at, rather than shoved out of reach.
        top = Math.max(limit.top, limit.bottom - box.height - GAP);
        rail.classList.add('is-overlaid');
      }

      const left = Math.min(
        Math.max(limit.left + GAP, rect.x + rect.w / 2 - box.width / 2),
        Math.max(limit.left + GAP, limit.right - box.width - GAP)
      );
      rail.style.top = `${top}px`;
      rail.style.left = `${left}px`;
    }

    return {
      /* Called once, after the caller has finished wiring, because it reaches
       * back into annotate whose change handler refers to this rail -- doing it
       * inside create() would touch the binding before it is initialised.
       *
       * It adopts the default ink from the palette: annotate's fallback is a
       * hex token, but getComputedStyle reports backgroundColor as rgb(), so
       * without this the comparison in sync() never matches and the default ink
       * renders as unselected. */
      init() {
        for (const [, b] of swatches) {
          inkColor.set(b, getComputedStyle(b).backgroundColor);
        }
        annotate.setColor(inkColor.get(swatches.get('red')));
        sync();
      },

      sync,
      position,
      setPinned(pinned) {
        rail.classList.toggle('is-pinned', Boolean(pinned));
      },
      TOOLS,
      /* Single-key tool shortcuts, Opera-style. */
      handleKey(key) {
        const t = TOOLS.find((x) => x.key.toLowerCase() === key.toLowerCase());
        if (!t) return false;
        annotate.setTool(annotate.tool === t.id ? null : t.id);
        return true;
      },
    };
  }

  NC.define('rail', { create });
})();
