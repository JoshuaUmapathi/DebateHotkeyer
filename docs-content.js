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

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
}

function sizeClipboardHtml(html, size) {
  const doc = new DOMParser().parseFromString(html || '', 'text/html');
  const elements = [...doc.body.querySelectorAll('*')];
  elements.forEach((element) => { element.style.fontSize = `${size}pt`; });
  return `<span style="font-size:${size}pt">${doc.body.innerHTML}</span>`;
}

async function setFontSizeFromSelection(size) {
  // Copying first keeps the user's existing selection active in Docs while we
  // transform the rich clipboard representation off-screen.
  document.execCommand('copy');
  await new Promise((resolve) => setTimeout(resolve, 0));
  const clipboardItems = await navigator.clipboard.read();
  let html = '';
  let text = '';
  for (const item of clipboardItems) {
    if (!text && item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text();
    if (!html && item.types.includes('text/html')) html = await (await item.getType('text/html')).text();
  }
  if (!html && !text) throw new Error('No selected text was available to resize.');

  const sizedHtml = html
    ? sizeClipboardHtml(html, size)
    : `<span style="font-size:${size}pt">${escapeHtml(text)}</span>`;
  await navigator.clipboard.write([
    new ClipboardItem({
      'text/html': new Blob([sizedHtml], { type: 'text/html' }),
      'text/plain': new Blob([text], { type: 'text/plain' })
    })
  ]);
  document.execCommand('paste');
}

function setFontSizeViaToolbar(size) {
  const input = document.querySelector('#fontSizeSelect input');
  if (!input) return;
  input.select();
  input.value = String(size);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  const enter = document.createEvent('Event');
  enter.initEvent('keypress', true, true);
  enter.key = 'Enter'; enter.code = 'Enter'; enter.keyCode = 13; enter.which = 13;
  input.dispatchEvent(enter);
  input.blur();
}

async function setFontSize(size) {
  try {
    await setFontSizeFromSelection(size);
  } catch (error) {
    console.warn('DebateCut clipboard font-size path failed; using Docs fallback:', error);
    setFontSizeViaToolbar(size);
  }
}

function colorToHex(color) {
  const legacy = {
    'light yellow 1': '#ffff00', 'light cyan 1': '#00ffff',
    'light green 1': '#00ff00', 'light magenta 1': '#ff00ff'
  };
  const value = String(color || '#ffff00').trim();
  if (legacy[value.toLowerCase()]) return legacy[value.toLowerCase()];
  const hex = value.match(/^#?([\da-f]{3}|[\da-f]{6})$/i);
  if (hex) {
    const digits = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1];
    return `#${digits.toUpperCase()}`;
  }
  const rgba = value.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgba) return `#${rgba.slice(1, 4).map((n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  return '#FFFF00';
}

function clickDocsControl(el) {
  if (!el) return false;
  simulateClick(el);
  return true;
}

function setHighlight(color) {
  // In Google Docs the text highlight dropdown is named bgColorButton. Its
  // custom-color dialog applies a true text highlight (not paragraph shading).
  // Docs builds these controls synchronously. Keep the whole menu interaction
  // in one task so the browser cannot paint the palette or color dialog.
  if (!clickDocsControl(document.querySelector('#bgColorButton'))) return;

  const hex = colorToHex(color);
  const swatches = [...document.querySelectorAll('td[aria-label^="Custom Color "]')];
  const existing = swatches.find((cell) => colorToHex(cell.getAttribute('aria-label').replace(/^Custom Color\s*/i, '')) === hex);
  if (existing) { clickDocsControl(existing); return; }

  // Existing built-in Docs palette colors can be chosen directly by title.
  const legacyTitle = String(color || '').toLowerCase();
  if (/^light (yellow|cyan|green|magenta) 1$/.test(legacyTitle)) {
    const swatch = [...document.querySelectorAll('.goog-palette-cell')]
      .find((cell) => cell.title?.toLowerCase() === legacyTitle);
    if (swatch) { clickDocsControl(swatch); return; }
  }

  const addColor = document.querySelector('td[aria-label="Add a custom color"]');
  if (!clickDocsControl(addColor)) return;
  const input = document.querySelector('.docs-material-hsv-color-picker-input');
  if (!input) return;
  input.focus();
  input.value = hex;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
  const ok = [...document.querySelectorAll('button, [role="button"]')]
    .find((button) => button.textContent.trim() === 'OK');
  clickDocsControl(ok);
}

function setHeading(level) {
  // Uses Docs native heading dropdown (Heading 1–4 = Pocket, Hat, Block, Tag)
  simulateClick(document.querySelector('#headingStyleSelect'));
  const items = [...document.querySelectorAll('.goog-menuitem-content')];
  const target = items.find((el) => el.textContent.trim().startsWith(`Heading ${level}`));
  if (target) simulateClick(target.closest('.goog-menuitem'));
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

let macroRunning = false;
async function runMacro(id) {
  if (macroRunning) return;
  macroRunning = true;
  const opts = config[id];
  try {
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
      await setFontSize(opts.size);
      break;
    }
  } finally {
    macroRunning = false;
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
