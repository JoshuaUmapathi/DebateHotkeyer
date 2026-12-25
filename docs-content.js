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

function suppressDocsMenus() {
  const style = document.createElement('style');
  style.textContent = [
    '.goog-menu',
    '.goog-menuitem',
    '[role="menu"]',
    '[role="listbox"]',
    '[role="option"]',
    '[role="menuitem"]',
    '[class*="font-size"]',
    '[class*="fontSize"]'
  ].join(',') + ' { visibility: hidden !important; opacity: 0 !important; }';
  document.documentElement.append(style);

  const originalStyles = new Map();
  const hide = () => {
    document.querySelectorAll('.goog-menu, [role="menu"], [role="listbox"], [class*="font-size"], [class*="fontSize"]')
      .forEach((menu) => {
        if (!originalStyles.has(menu)) {
          originalStyles.set(menu, {
            visibility: menu.style.visibility,
            opacity: menu.style.opacity
          });
        }
        menu.style.visibility = 'hidden';
        menu.style.opacity = '0';
      });
  };
  hide();
  const observer = new MutationObserver(hide);
  observer.observe(document.documentElement, { childList: true, subtree: true });

  return () => {
    observer.disconnect();
    originalStyles.forEach((previous, menu) => {
      menu.style.visibility = previous.visibility;
      menu.style.opacity = previous.opacity;
    });
    style.remove();
  };
}

function setFontSize(size) {
  const input = document.querySelector('#fontSizeSelect input');
  if (!input) return;

  const releaseMenuShield = suppressDocsMenus();
  try {
    // Use Docs' real size menu, but keep its popup invisible throughout the
    // interaction so the native selection still changes the document.
    simulateClick(input);
    input.value = String(size);
    input.dispatchEvent(new Event('input', { bubbles: true }));

    const wanted = String(size);
    const options = [...document.querySelectorAll('.goog-menuitem, [role="option"], [role="menuitem"]')]
      .filter((item) => item.textContent.replace(/\s+/g, ' ').trim() === wanted);
    const option = options[options.length - 1];
    if (option) {
      simulateClick(option.closest('.goog-menuitem, [role="option"], [role="menuitem"]') || option);
    } else {
      input.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true
      }));
      input.dispatchEvent(new KeyboardEvent('keyup', {
        key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true
      }));
    }
    input.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true
    }));
    input.blur();
  } finally {
    // Hold the shield through the current paint cycle, then release it once
    // Docs has had a chance to remove its menu.
    requestAnimationFrame(() => requestAnimationFrame(releaseMenuShield));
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
      await underlineStyle(opts);
      break;
    case 'highlight':
      setHighlight(opts.color);
      if (opts.bold) simulateClick(document.querySelector('#boldButton'));
      break;
    case 'shrink': // Clear formatting & shrink
      simulateClick(document.querySelector('#clearFormattingButton'));
      setFontSize(opts.size);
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
