let config = {
  highlightColor: 'light yellow 1',
  shrinkSize: '8',
  normalSize: '11',
  boldOnHighlight: false,
  usePilcrows: false
};

chrome.storage.sync.get(config, (saved) => { config = { ...config, ...saved }; });
chrome.storage.onChanged.addListener((changes) => {
  for (const [k, { newValue }] of Object.entries(changes)) config[k] = newValue;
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

async function runMacro(key, shiftKey) {
  switch (key) {
    case 'F3': {
      // Condense clipboard text (CardMirror F3) and copy back as clean 8pt HTML
      const raw = await navigator.clipboard.readText();
      const condensed = condenseText(raw, config.usePilcrows || shiftKey);
      const html = `<span style="font-size:${config.shrinkSize}pt;font-family:Calibri,sans-serif;">${condensed}</span>`;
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
    case 'F4': setHeading(1); break; // Pocket
    case 'F5': setHeading(2); break; // Hat
    case 'F6': setHeading(3); break; // Block
    case 'F7': setHeading(4); break; // Tag
    case 'F8': // Cite: Bold + Normal size + Clear highlight
      setFontSize(config.normalSize);
      simulateClick(document.querySelector('#boldButton'));
      break;
    case 'F9': // Underline (CardMirror F9)
      setFontSize(config.normalSize);
      simulateClick(document.querySelector('#underlineButton'));
      break;
    case 'F10': // Emphasis: Bold + Underline + Normal size (CardMirror F10)
      setFontSize(config.normalSize);
      simulateClick(document.querySelector('#boldButton'));
      simulateClick(document.querySelector('#underlineButton'));
      break;
    case 'F11': // Highlight (CardMirror F11)
      setHighlight(config.highlightColor);
      if (config.boldOnHighlight) simulateClick(document.querySelector('#boldButton'));
      break;
    case 'F12': // Clear & Shrink to 8pt (CardMirror F12)
      simulateClick(document.querySelector('#clearFormattingButton'));
      setTimeout(() => setFontSize(config.shrinkSize), 40);
      break;
  }
}

const ACTIVE_KEYS = new Set(['F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12']);

function handleKeydown(e) {
  if (!ACTIVE_KEYS.has(e.key)) return;
  e.preventDefault();
  e.stopPropagation();
  runMacro(e.key, e.shiftKey);
}

function attachListeners() {
  if (!window.__debateCutBound) {
    window.addEventListener('keydown', handleKeydown, true);
    window.__debateCutBound = true;
  }
  const iframe = document.querySelector('.docs-texteventtarget-iframe');
  if (iframe?.contentDocument && !iframe.contentDocument.__debateCutBound) {
    iframe.contentDocument.addEventListener('keydown', handleKeydown, true);
    iframe.contentDocument.__debateCutBound = true;
  }
}

attachListeners();
new MutationObserver(attachListeners).observe(document.body, { childList: true, subtree: true });