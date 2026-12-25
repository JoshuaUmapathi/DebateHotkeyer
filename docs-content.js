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

async function setFontSize(size) {
  const input = document.querySelector('#fontSizeSelect input');
  if (!input) return;
  simulateClick(input);
  input.focus();
  input.value = String(size);
  // Google Docs commits its font-size field on Tab. Enter leaves the value
  // waiting in the field until the user presses a key themselves.
  await new Promise((resolve) => setTimeout(resolve, 0));
  input.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Tab', code: 'Tab', keyCode: 9, which: 9, bubbles: true, cancelable: true
  }));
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

async function underlineStyle(opts) {
  // Shared by Underline and Emphasis so both behave identically
  await setFontSize(opts.size);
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
      await setFontSize(opts.size);
      simulateClick(document.querySelector('#boldButton'));
      break;
    case 'underline':
    case 'emphasis':
      await underlineStyle(opts);
      break;
    case 'highlight':
      setHighlight(opts.color);
      if (opts.bold) simulateClick(document.querySelector('#boldButton'));
      break;
    case 'shrink': // Clear formatting & shrink
      simulateClick(document.querySelector('#clearFormattingButton'));
      await new Promise((resolve) => setTimeout(resolve, 40));
      await setFontSize(opts.size);
      break;
  }
}

function handleKeydown(e) {
  if (e.repeat || e.isComposing) return;
  const combo = normalizeCombo(comboFromEvent(e));
  const id = combo && keyMap.get(combo);
  if (!id) return;
  e.preventDefault();
  e.stopImmediatePropagation(); // override native Docs shortcuts like Ctrl+C
  // Docs sends keyboard input to a separate editor iframe. Run macros in the
  // top Docs frame, where the toolbar controls live, instead of querying the
  // editor iframe for toolbar elements that are not there.
  if (window.top === window) runMacro(id).catch((error) => console.error('DebateCut macro failed:', error));
  else chrome.runtime.sendMessage({ type: 'runMacro', id });
}

function attachListeners() {
  if (!window.__debateCutBound) {
    window.addEventListener('keydown', handleKeydown, true);
    window.__debateCutBound = true;
  }
}

// The manifest injects this script into every Docs frame, including the
// editor's about:blank frame. Bind in this frame itself so the listener runs
// before Docs registers its own handlers and avoid duplicate parent/child binds.
attachListeners();

// Chrome extension commands and editor-frame shortcuts both reach the top
// Docs frame through the background worker so all macros use the Docs UI DOM.
chrome.runtime.onMessage.addListener((message) => {
  if (message?.type !== 'runMacro' || window.top !== window) return;
  if (!ACTIONS.some((action) => action.id === message.id)) return;
  runMacro(message.id).catch((error) => console.error('DebateCut macro failed:', error));
});
