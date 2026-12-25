// ACTIONS, mergeActionConfig, comboFromEvent come from actions.js
let config = mergeActionConfig({});
let keyMap = new Map(); // combo -> action id

function rebuildKeyMap() {
  keyMap = new Map();
  for (const a of ACTIONS) if (config[a.id].key) keyMap.set(normalizeCombo(config[a.id].key), a.id);
}
rebuildKeyMap();

chrome.storage.sync.get({ actions: {} }, (saved) => {
  config = mergeActionConfig(saved.actions);
  rebuildKeyMap();
});
chrome.storage.onChanged.addListener((changes) => {
  if (changes.actions) {
    config = mergeActionConfig(changes.actions.newValue);
    rebuildKeyMap();
  }
});

function simulateClick(el) {
  if (!el) return;
  ['mousedown', 'mouseup', 'click'].forEach((type) =>
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }))
  );
}

function setFontSize(size) {
  const input = document.querySelector('#fontSizeSelect input');
  if (!input) return;
  input.focus();
  input.value = size;
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true }));
}

function setHighlight(colorTitle) {
  simulateClick(document.querySelector('#highlightColorButton'));
  requestAnimationFrame(() => {
    const swatch = document.querySelector(`.goog-palette-cell[title="${colorTitle}"]`);
    simulateClick(swatch);
  });
}

function setHeading(level) {
  // Uses Docs native heading dropdown (Heading 1–4 = Pocket, Hat, Block, Tag)
  simulateClick(document.querySelector('#headingStyleSelect'));
  requestAnimationFrame(() => {
    const items = [...document.querySelectorAll('.goog-menuitem-content')];
    const target = items.find((el) => el.textContent.trim().startsWith(`Heading ${level}`));
    if (target) simulateClick(target.closest('.goog-menuitem'));
  });
}

function condenseText(raw, pilcrows) {
  let clean = raw
    .replace(/(\w)-\s*\n\s*(\w)/g, '$1$2')     // rejoin hyphenated PDF wraps
    .replace(/\[\d+\]/g, '')                   // strip [1] footnotes
    .replace(/\t+/g, ' ');

  if (pilcrows) {
    clean = clean.replace(/\n+/g, ' ¶ ');
  } else {
    clean = clean.replace(/\n+/g, ' ');
  }
  return clean.replace(/\s{2,}/g, ' ').trim();
}

function underlineStyle(opts) {
  // Shared by Underline and Emphasis so both behave identically
  setFontSize(opts.size);
  if (opts.bold) simulateClick(document.querySelector('#boldButton'));
  simulateClick(document.querySelector('#underlineButton'));
}

async function runMacro(id) {
  const opts = config[id];
  switch (id) {
    case 'condense': {
      // Condense clipboard text (CardMirror F3) and copy back as clean HTML
      const raw = await navigator.clipboard.readText();
      const condensed = condenseText(raw, opts.pilcrows);
      const html = `<span style="font-size:${opts.size}pt;font-family:Calibri,sans-serif;">${condensed}</span>`;
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([condensed], { type: 'text/plain' })
        })
      ]);
      // Trigger native paste
      document.execCommand('paste');
      break;
    }
    case 'pocket': setHeading(1); break;
    case 'hat': setHeading(2); break;
    case 'block': setHeading(3); break;
    case 'tag': setHeading(4); break;
    case 'cite': // Bold + size
      setFontSize(opts.size);
      simulateClick(document.querySelector('#boldButton'));
      break;
    case 'underline':
    case 'emphasis':
      underlineStyle(opts);
      break;
    case 'highlight':
      setHighlight(opts.color);
      if (opts.bold) simulateClick(document.querySelector('#boldButton'));
      break;
    case 'shrink': // Clear formatting & shrink
      simulateClick(document.querySelector('#clearFormattingButton'));
      setTimeout(() => setFontSize(opts.size), 40);
      break;
  }
}

function handleKeydown(e) {
  const combo = normalizeCombo(comboFromEvent(e));
  const id = combo && keyMap.get(combo);
  if (!id) return;
  e.preventDefault();
  e.stopImmediatePropagation(); // override native Docs shortcuts like Ctrl+C
  runMacro(id);
}

function attachListeners() {
  if (!window.__debateCutBound) {
    window.addEventListener('keydown', handleKeydown, true);
    window.__debateCutBound = true;
  }
  const iframe = document.querySelector('.docs-texteventtarget-iframe');
  if (iframe?.contentDocument && !iframe.contentDocument.__debateCutBound) {
    iframe.contentDocument.addEventListener('keydown', handleKeydown, true);
    iframe.contentWindow?.addEventListener('keydown', handleKeydown, true);
    iframe.contentDocument.__debateCutBound = true;
  }
}

attachListeners();
// Docs replaces the editor iframe during document loads and editor transitions.
// Poll briefly as well as observing DOM changes, since the iframe document can
// become available after the iframe node itself has already been inserted.
if (document.body) new MutationObserver(attachListeners).observe(document.body, { childList: true, subtree: true });
const attachTimer = setInterval(() => {
  attachListeners();
  if (document.querySelector('.docs-texteventtarget-iframe')?.contentDocument?.__debateCutBound) clearInterval(attachTimer);
}, 250);
setTimeout(() => clearInterval(attachTimer), 15000);
