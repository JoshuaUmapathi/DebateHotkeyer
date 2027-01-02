// ACTIONS, mergeActionConfig, comboFromEvent come from actions.js
let config = mergeActionConfig({});
let keyMap = new Map(); // combo -> action id
let fontSizeMacroActive = false;
const settleDocs = () => new Promise((resolve) => setTimeout(resolve, 30));

function rebuildKeyMap() {
  keyMap = new Map();
  for (const a of configuredActions(config)) {
    const action = config[a.id];
    if (action?.key) keyMap.set(normalizeCombo(action.key), a.id);
  }
}
rebuildKeyMap();

chrome.storage.sync.get({ actions: {} }, (saved) => {
  config = mergeActionConfig(saved.actions);
  rebuildKeyMap();
});
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'sync' && changes.actions) {
    config = mergeActionConfig(changes.actions.newValue || {});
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
  const control = document.querySelector('#fontSizeSelect');
  const input = control?.querySelector('input');
  if (!control || !input) return;

  const getMenu = () => {
    const ownedId = control.getAttribute('aria-owns') || control.getAttribute('aria-controls');
    if (ownedId) return document.getElementById(ownedId);
    return [...document.querySelectorAll('.goog-menu, [role="menu"]')]
      .filter((menu) => menu.getAttribute('aria-hidden') !== 'true')
      .find((menu) => [...menu.querySelectorAll('.goog-menuitem, [role="option"], [role="menuitem"]')]
        .some((item) => /^\d+$/.test(item.textContent.replace(/\s+/g, ' ').trim()))) || null;
  };
  const hideMenu = () => {
    const menu = getMenu();
    if (menu) {
      menu.style.display = 'none';
      menu.style.visibility = 'hidden';
      menu.setAttribute('data-debatecut-hidden', 'true');
    }
    control.setAttribute('aria-expanded', 'false');
  };
  const hideMenuVisualOnly = () => {
    const menu = getMenu();
    if (menu) {
      menu.style.display = 'none';
      menu.style.visibility = 'hidden';
      menu.setAttribute('data-debatecut-hidden', 'true');
    }
  };
  const closeMenu = () => {
    if (control.getAttribute('aria-expanded') === 'true') {
      input.focus();
      input.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Escape', code: 'Escape', keyCode: 27, which: 27,
        bubbles: true, cancelable: true
      }));
      input.dispatchEvent(new KeyboardEvent('keyup', {
        key: 'Escape', code: 'Escape', keyCode: 27, which: 27,
        bubbles: true, cancelable: true
      }));
    }
    hideMenu();
    input.blur();
  };
  const openMenu = () => {
    const menu = getMenu();
    if (menu) {
      menu.style.removeProperty('display');
      menu.style.removeProperty('visibility');
      menu.removeAttribute('data-debatecut-hidden');
    }
    control.setAttribute('aria-expanded', 'false');
    simulateClick(input);
  };
  const findOption = () => {
    const ownedMenu = getMenu();
    if (!ownedMenu) return null;
    const scope = ownedMenu;
    return [...scope.querySelectorAll('.goog-menuitem, [role="option"], [role="menuitem"]')]
      .find((item) => item.textContent.replace(/\s+/g, ' ').trim() === String(size));
  };

  // Always reset the combo first. This prevents a hidden menu from being
  // mistaken for an open menu after a previous formatting action.
  fontSizeMacroActive = true;
  try {
    closeMenu();
    openMenu();
    const option = findOption();
    if (option) {
      simulateClick(option.closest('.goog-menuitem, [role="option"], [role="menuitem"]') || option);
      closeMenu();
      // Docs finishes applying the selected size from its event queue. Let
      // that handler complete before the caller toggles bold/underline.
      await settleDocs();
      closeMenu();
      return;
    }

    // Older Docs builds do not expose a menu until the combo is focused.
    // Keep Docs' combo state alive while it commits a non-preset value. The
    // menu is hidden visually, but aria-expanded is not changed until after
    // the input's Enter/change handlers have run.
    hideMenuVisualOnly();
    input.focus();
    input.select();
    input.value = String(size);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter', code: 'Enter', keyCode: 13, which: 13,
      bubbles: true, cancelable: true
    }));
    input.dispatchEvent(new KeyboardEvent('keypress', {
      key: 'Enter', code: 'Enter', keyCode: 13, which: 13,
      bubbles: true, cancelable: true
    }));
    input.dispatchEvent(new KeyboardEvent('keyup', {
      key: 'Enter', code: 'Enter', keyCode: 13, which: 13,
      bubbles: true, cancelable: true
    }));
    await settleDocs();
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await settleDocs();
    input.blur();
    hideMenu();
  } finally {
    fontSizeMacroActive = false;
  }
}

function restoreFontSizeMenuForManualUse(target) {
  if (fontSizeMacroActive || !target?.closest?.('#fontSizeSelect')) return;
  const control = document.querySelector('#fontSizeSelect');
  const menuId = control?.getAttribute('aria-owns') || control?.getAttribute('aria-controls');
  const menu = menuId ? document.getElementById(menuId) : null;
  if (menu) {
    menu.style.removeProperty('display');
    menu.style.removeProperty('visibility');
    menu.removeAttribute('data-debatecut-hidden');
  }
}

function colorToHex(color) {
  const legacy = {
    'light yellow 1': '#FFFF00', 'light cyan 1': '#00FFFF',
    'light green 1': '#00FF00', 'light magenta 1': '#FF00FF'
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

function setDocsToggle(selector, enabled) {
  const control = document.querySelector(selector);
  if (!control) return false;
  const pressed = control.getAttribute('aria-pressed');
  if (pressed == null || (pressed === 'true') !== enabled) simulateClick(control);
  return true;
}

function setHighlight(color) {
  // In Google Docs the text highlight dropdown is named bgColorButton. Its
  // custom-color dialog applies a true text highlight (not paragraph shading).
  // Docs builds these controls synchronously. Keep the whole menu interaction
  // in one task so the browser cannot paint the palette or color dialog.
  const button = document.querySelector('#bgColorButton');
  if (!button) return;
  const wasOpen = button.getAttribute('aria-expanded') === 'true';
  if (!wasOpen) clickDocsControl(button);
  const finish = () => {
    if (button.getAttribute('aria-expanded') === 'true') clickDocsControl(button);
  };

  const hex = colorToHex(color);
  const swatches = [...document.querySelectorAll('td[aria-label^="Custom Color "]')];
  const existing = swatches.find((cell) => colorToHex(cell.getAttribute('aria-label').replace(/^Custom Color\s*/i, '')) === hex);
  if (existing) { clickDocsControl(existing); finish(); return; }

  // Existing built-in Docs palette colors can be chosen directly by title.
  const legacyTitle = String(color || '').toLowerCase();
  if (/^light (yellow|cyan|green|magenta) 1$/.test(legacyTitle)) {
    const swatch = [...document.querySelectorAll('.goog-palette-cell')]
      .find((cell) => cell.title?.toLowerCase() === legacyTitle);
    if (swatch) { clickDocsControl(swatch); finish(); return; }
  }

  const addColor = document.querySelector('td[aria-label="Add a custom color"]');
  if (!clickDocsControl(addColor)) { finish(); return; }
  const input = document.querySelector('.docs-material-hsv-color-picker-input');
  if (!input) { finish(); return; }
  input.focus();
  input.value = hex;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
  const dialog = input.closest('[role="dialog"], .docs-material-colorpicker-dialog') || input.parentElement;
  const ok = [...(dialog?.querySelectorAll('button, [role="button"]') || [])]
    .find((button) => button.textContent.trim() === 'OK');
  clickDocsControl(ok);
  finish();
}

function setHeading(level) {
  // Uses Docs native heading dropdown (Heading 1–4 = Pocket, Hat, Block, Tag)
  const control = document.querySelector('#headingStyleSelect');
  if (!control) return;
  if (control.getAttribute('aria-expanded') !== 'true') simulateClick(control);
  const items = [...document.querySelectorAll('.goog-menuitem-content')];
  const target = items.find((el) => el.textContent.trim().startsWith(`Heading ${level}`));
  if (target) simulateClick(target.closest('.goog-menuitem'));
  else if (control.getAttribute('aria-expanded') === 'true') simulateClick(control);
}

function condenseText(raw, pilcrows) {
  let clean = String(raw || '').replace(/\r\n?/g, '\n')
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

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function forwardCondenseToEditor() {
  if (window.top !== window) return false;
  const editor = document.querySelector('.docs-texteventtarget-iframe');
  if (!editor?.contentWindow) return false;
  editor.contentWindow.postMessage({ source: 'debatecut', type: 'condense' }, '*');
  return true;
}

async function underlineStyle(opts) {
  // Shared by Underline and Emphasis so both behave identically
  await setFontSize(opts.size);
  if (opts.bold) setDocsToggle('#boldButton', true);
  setDocsToggle('#underlineButton', true);
}

async function customFormatting(opts) {
  if (opts.sizeEnabled) await setFontSize(opts.size);
  if (opts.highlightEnabled) setHighlight(opts.color);
  if (opts.underline) setDocsToggle('#underlineButton', true);
  if (opts.bold) setDocsToggle('#boldButton', true);
}

let macroRunning = false;
async function runMacro(id) {
  if (macroRunning) return;
  const opts = config[id];
  if (!opts) return;
  macroRunning = true;
  try {
    switch (id) {
    case 'condense': {
      // Clipboard reads and paste must run in Docs' editor iframe. The top
      // shell is not the editable target and often has no user activation.
      if (forwardCondenseToEditor()) break;
      // Condense clipboard text (CardMirror F3) and copy back as clean HTML
      const raw = await navigator.clipboard.readText();
      const condensed = condenseText(raw, opts.pilcrows);
      const html = `<span style="font-size:${Number(opts.size) || 8}pt;font-family:Calibri,sans-serif;">${escapeHtml(condensed)}</span>`;
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([condensed], { type: 'text/plain' })
        })
      ]);
      // Trigger native paste
      // This content script also runs in Docs' editor iframe. Pasting from
      // that frame targets the actual editable surface instead of the top
      // Docs shell, which cannot reliably receive execCommand('paste').
      document.execCommand('paste');
      break;
    }
    case 'pocket': setHeading(1); break;
    case 'hat': setHeading(2); break;
    case 'block': setHeading(3); break;
    case 'tag': setHeading(4); break;
    case 'cite': // Bold + size
      await setFontSize(opts.size);
      setDocsToggle('#boldButton', true);
      break;
    case 'underline':
    case 'emphasis':
      await underlineStyle(opts);
      break;
    case 'highlight':
      setHighlight(opts.color);
      if (opts.bold) setDocsToggle('#boldButton', true);
      break;
    case 'shrink': // Clear formatting & shrink
      simulateClick(document.querySelector('#clearFormattingButton'));
      await settleDocs();
      await setFontSize(opts.size);
      break;
    default:
      if (id.startsWith(CUSTOM_ACTION_PREFIX)) await customFormatting(opts);
      break;
    }
  } finally {
    macroRunning = false;
  }
}

function handleKeydown(e) {
  if (e.repeat || e.isComposing) return;
  const target = e.target;
  // The editor itself lives in a separate iframe. Its contenteditable target
  // must receive hotkeys; only ignore ordinary top-frame form controls.
  if (window.top === window &&
      target?.matches?.('input, textarea, select, [contenteditable="true"]')) return;
  const combo = normalizeCombo(comboFromEvent(e));
  const id = combo && keyMap.get(combo);
  if (!id) return;
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation(); // override native Docs shortcuts like Ctrl+C
  // Docs sends keyboard input to a separate editor iframe. Run macros in the
  // top Docs frame, where the toolbar controls live, instead of querying the
  // editor iframe for toolbar elements that are not there.
  if (id === 'condense' || window.top === window) {
    runMacro(id).catch((error) => console.error('DebateCut macro failed:', error));
  }
  else chrome.runtime.sendMessage({ type: 'runMacro', id });
}

function attachListeners() {
  if (!window.__debateCutBound) {
    window.addEventListener('keydown', handleKeydown, true);
    document.addEventListener('mousedown', (e) => restoreFontSizeMenuForManualUse(e.target), true);
    window.__debateCutBound = true;
  }
}

window.addEventListener('message', (event) => {
  if (event.source !== window.top || event.data?.source !== 'debatecut' || event.data.type !== 'condense') return;
  if (window.top === window) return;
  runMacro('condense').catch((error) => console.error('DebateCut condense failed:', error));
});

// The manifest injects this script into every Docs frame, including the
// editor's about:blank frame. Bind in this frame itself so the listener runs
// before Docs registers its own handlers and avoid duplicate parent/child binds.
attachListeners();

// Editor-frame shortcuts reach the top Docs frame through the background
// worker so toolbar macros use the Docs UI DOM.
chrome.runtime.onMessage.addListener((message) => {
  if (message?.type !== 'runMacro' || window.top !== window) return;
  if (!configuredActions(config).some((action) => action.id === message.id)) return;
  runMacro(message.id).catch((error) => console.error('DebateCut macro failed:', error));
});
