// Tab switching
document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab, .panel').forEach((el) => el.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
  });
});

// Load saved settings & API key
// Hotkey configuration (ACTIONS etc. from actions.js)
let actionCfg = defaultActionConfig();
const hotkeyList = document.getElementById('hotkeyList');
let chromeShortcutMap = {};

function loadChromeShortcuts() {
  if (!chrome.commands?.getAll) return;
  chrome.commands.getAll((commands) => {
    chromeShortcutMap = Object.fromEntries(commands.map((command) => [command.name, command.shortcut]).filter(([, shortcut]) => shortcut));
    if (hotkeyList.children.length) renderHotkeys();
  });
}

function el(tag, props = {}, children = []) {
  const n = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('aria-') || key.startsWith('data-')) n.setAttribute(key, value);
    else n[key] = value;
  }
  children.forEach((c) => n.append(c));
  return n;
}

function markConflicts() {
  const counts = {};
  for (const id in actionCfg) {
    const key = normalizeCombo(actionCfg[id].key);
    if (key) counts[key] = (counts[key] || 0) + 1;
  }
  hotkeyList.querySelectorAll('button.rec, kbd.hk-badge').forEach((b) => {
    const k = normalizeCombo(actionCfg[b.dataset.id]?.key);
    b.classList.toggle('conflict', !!k && counts[k] > 1);
  });
}

function validNumber(value, fallback = 1) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 1 && number <= 400 ? number : fallback;
}

function sanitizeActionConfig() {
  const clean = mergeActionConfig(actionCfg);
  actionCfg = clean;
  return clean;
}

function summarize(a, cfg) {
  return a.options.map((o) => {
    if (o.type === 'number') return `${cfg[o.id]}pt`;
    if (o.type === 'select') return (o.choices.find(([v]) => v === cfg[o.id]) || [, cfg[o.id]])[1];
    if (o.type === 'colorgradient') return cfg[o.id] || '#FFFF00';
    return cfg[o.id] ? o.label.replace(/^Also /, '').replace(/^Insert /, '') : null;
  }).filter(Boolean).join(' · ') || 'No adjustments';
}

function parsePickerColor(value) {
  const text = String(value || '').trim();
  const rgba = text.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  if (rgba) return { r: +rgba[1], g: +rgba[2], b: +rgba[3], a: rgba[4] == null ? 1 : Math.max(0, Math.min(1, +rgba[4])) };
  const hex = text.replace(/^#/, '');
  if (/^[\da-f]{3}$/i.test(hex)) return parsePickerColor(`#${[...hex].map((c) => c + c).join('')}`);
  if (/^[\da-f]{6}$/i.test(hex)) return { r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4, 6), 16), a: 1 };
  return { r: 255, g: 255, b: 0, a: 1 };
}

function rgbToHex({ r, g, b }) { return `#${[r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('').toUpperCase()}`; }
function hsvToRgb(h, s, v) {
  const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c;
  const sectors = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]];
  const [r, g, b] = sectors[Math.floor((h % 360) / 60) % 6];
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}
function rgbToHsv({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = d === 0 ? 0 : max === r ? 60 * (((g - b) / d) % 6) : max === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  if (h < 0) h += 360;
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

const openItems = new Set();

function renderHotkeys() {
  hotkeyList.innerHTML = '';
  for (const a of configuredActions(actionCfg)) {
    const cfg = actionCfg[a.id];

    // Collapsed header: title + summary, key badge, chevron
    const sub = el('span', { className: 'hk-sub', textContent: summarize(a, cfg) });
    const chromeCommand = a.custom ? a.id.replace('-', '') : '';
    const shortcut = () => cfg.key || chromeShortcutMap[chromeCommand] || 'None';
    const badge = el('kbd', { className: 'hk-badge', textContent: shortcut() });
    badge.dataset.id = a.id;
    const title = el('span', { className: 'hk-title', textContent: a.title });
    const refresh = () => {
      title.textContent = a.custom ? (cfg.title || 'Custom Hotkey') : a.title;
      sub.textContent = summarize(a, cfg);
      badge.textContent = shortcut();
    };

    const summary = el('summary', { className: 'hk-head' }, [
      el('span', { className: 'hk-text' }, [title, sub]),
      badge,
      el('span', { className: 'hk-chev', textContent: '›' })
    ]);

    // Expanded content: one row per setting, then the hotkey
    const content = el('div', { className: 'hk-content' });
    if (a.custom) {
      const name = el('input', { type: 'text', value: cfg.title || 'Custom Hotkey', placeholder: 'Hotkey name', 'aria-label': 'Hotkey name' });
      name.addEventListener('input', () => { cfg.title = name.value.trim() || 'Custom Hotkey'; refresh(); });
      content.append(el('div', { className: 'hk-row' }, [el('label', { textContent: 'Name' }), name]));
    }
    for (const o of a.options) {
      const inputId = `opt-${a.id}-${o.id}`;
      let control;
      if (o.type === 'checkbox') {
        control = el('input', { type: 'checkbox', id: inputId, checked: !!cfg[o.id], className: 'switch' });
        control.addEventListener('change', () => { cfg[o.id] = control.checked; refresh(); });
      } else if (o.type === 'colorgradient') {
        control = el('div', { className: 'color-gradient' });
        const parsed = parsePickerColor(cfg[o.id]);
        let hsv = rgbToHsv(parsed);
        let alpha = parsed.a;
        const canvas = el('div', { className: 'cg-canvas', role: 'slider', tabIndex: 0, 'aria-label': 'Choose saturation and brightness' });
        const marker = el('span', { className: 'cg-marker' });
        canvas.append(marker);
        const hue = el('input', { className: 'cg-range', type: 'range', min: 0, max: 359, value: Math.round(hsv.h), 'aria-label': 'Hue' });
        const opacity = el('input', { className: 'cg-range', type: 'range', min: 0, max: 100, value: Math.round(alpha * 100), 'aria-label': 'Opacity' });
        opacity.title = 'Opacity preview; Google Docs applies opaque highlights';
        const mode = el('select', { className: 'cg-mode', 'aria-label': 'Color format' }, [
          el('option', { value: 'hex', textContent: 'HEX' }), el('option', { value: 'rgba', textContent: 'RGBA' })
        ]);
        const valueInput = el('input', { className: 'cg-value', type: 'text', spellcheck: false, 'aria-label': 'Color value' });
        const preview = el('span', { className: 'cg-preview', 'aria-hidden': 'true' });
        const commit = () => {
          const rgb = hsvToRgb(hsv.h, hsv.s, hsv.v);
          const hex = rgbToHex(rgb);
          cfg[o.id] = mode.value === 'rgba' ? `rgba(${Math.round(rgb.r)}, ${Math.round(rgb.g)}, ${Math.round(rgb.b)}, ${Number(alpha.toFixed(2))})` : hex;
          valueInput.value = mode.value === 'rgba' ? cfg[o.id] : hex;
          preview.style.background = `rgba(${Math.round(rgb.r)}, ${Math.round(rgb.g)}, ${Math.round(rgb.b)}, ${alpha})`;
          canvas.style.setProperty('--cg-hue', `hsl(${hsv.h} 100% 50%)`);
          marker.style.left = `${hsv.s * 100}%`; marker.style.top = `${(1 - hsv.v) * 100}%`;
          opacity.style.background = `linear-gradient(to right, transparent, ${hex})`;
          refresh();
        };
        const renderPicker = () => {
          const rgb = hsvToRgb(hsv.h, hsv.s, hsv.v);
          const hex = rgbToHex(rgb);
          valueInput.value = mode.value === 'rgba'
            ? `rgba(${Math.round(rgb.r)}, ${Math.round(rgb.g)}, ${Math.round(rgb.b)}, ${Number(alpha.toFixed(2))})`
            : hex;
          preview.style.background = `rgba(${Math.round(rgb.r)}, ${Math.round(rgb.g)}, ${Math.round(rgb.b)}, ${alpha})`;
          canvas.style.setProperty('--cg-hue', `hsl(${hsv.h} 100% 50%)`);
          marker.style.left = `${hsv.s * 100}%`; marker.style.top = `${(1 - hsv.v) * 100}%`;
          opacity.style.background = `linear-gradient(to right, transparent, ${hex})`;
        };
        const pick = (event) => {
          const rect = canvas.getBoundingClientRect();
          hsv.s = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
          hsv.v = 1 - Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
          commit();
        };
        canvas.addEventListener('pointerdown', (event) => { canvas.setPointerCapture(event.pointerId); pick(event); });
        canvas.addEventListener('pointermove', (event) => { if (event.buttons) pick(event); });
        hue.addEventListener('input', () => { hsv.h = Number(hue.value); commit(); });
        opacity.addEventListener('input', () => { alpha = Number(opacity.value) / 100; commit(); });
        mode.addEventListener('change', commit);
        valueInput.addEventListener('change', () => {
          const next = parsePickerColor(valueInput.value);
          alpha = next.a; hsv = rgbToHsv(next); hue.value = Math.round(hsv.h); opacity.value = Math.round(alpha * 100); commit();
        });
        control.append(canvas, el('div', { className: 'cg-controls' }, [
          hue, opacity, preview, mode, valueInput
        ]));
        mode.value = /^rgba/i.test(String(cfg[o.id])) ? 'rgba' : 'hex';
        renderPicker();
      } else {
        control = o.type === 'select'
          ? el('select', { id: inputId }, o.choices.map(([v, t]) => el('option', { value: v, textContent: t })))
          : el('input', { type: 'number', id: inputId, min: 1, max: 400 });
        control.value = o.type === 'number' ? validNumber(cfg[o.id], o.default) : cfg[o.id];
        if (o.type === 'number') {
          control.step = 'any';
          control.addEventListener('input', () => {
            const value = Number(control.value);
            control.setCustomValidity(control.value === '' || !Number.isFinite(value) || value < 1 || value > 400
              ? 'Enter a number from 1 to 400.' : '');
            if (!control.validationMessage) cfg[o.id] = value;
            refresh();
          });
          control.addEventListener('blur', () => {
            cfg[o.id] = validNumber(control.value, o.default);
            control.value = cfg[o.id];
            control.setCustomValidity('');
            refresh();
          });
        } else {
          control.addEventListener('input', () => { cfg[o.id] = control.value; refresh(); });
        }
      }
      content.append(el('div', { className: 'hk-row' }, [el('label', { htmlFor: inputId, textContent: o.label }), control]));
    }

    const rec = el('button', { className: 'rec', id: `key-${a.id}`, textContent: cfg.key || 'None', title: 'Click, then press a shortcut' });
    rec.dataset.id = a.id;
    rec.addEventListener('click', () => startRecording(rec, a.id, refresh));
    const clear = el('button', { className: 'clear', textContent: '✕', title: 'Remove shortcut' });
    clear.addEventListener('click', () => { cfg.key = ''; rec.textContent = 'None'; refresh(); markConflicts(); });
    content.append(el('div', { className: 'hk-row hk-keyrow' }, [
      el('label', { textContent: 'Hotkey' }),
      el('div', { className: 'hk-key' }, [rec, clear])
    ]));
    if (a.custom) {
      const remove = el('button', { className: 'clear custom-remove', textContent: 'Delete custom hotkey' });
      remove.addEventListener('click', () => {
        delete actionCfg[a.id];
        openItems.delete(a.id);
        renderHotkeys();
      });
      content.append(remove);
    }

    const item = el('details', { className: 'hk', open: openItems.has(a.id) }, [summary, content]);
    item.addEventListener('toggle', () => (item.open ? openItems.add(a.id) : openItems.delete(a.id)));
    hotkeyList.append(item);
  }
  markConflicts();
}

let stopActiveRecording = null;
function startRecording(btn, id, onDone) {
  if (stopActiveRecording) { stopActiveRecording(); return; }
  const prev = btn.textContent;
  btn.blur(); // so Space/Enter don't re-click the button
  btn.classList.add('listening');
  btn.textContent = 'Press keys…';

  const modLabel = (e) => [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Cmd']
    .filter(Boolean).join('+');

  const onDown = (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (e.key === 'Escape' && !modLabel(e)) { finish(prev); return; }
    const combo = comboFromEvent(e);
    if (!combo) { btn.textContent = `${modLabel(e)}+…`; return; } // modifier held, show live
    actionCfg[id].key = combo;
    finish(combo);
  };
  const onUp = (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (btn.classList.contains('listening')) btn.textContent = modLabel(e) ? `${modLabel(e)}+…` : 'Press keys…';
  };
  const onOutside = (e) => { if (e.target !== btn) finish(prev); };

  const finish = (label) => {
    window.removeEventListener('keydown', onDown, true);
    window.removeEventListener('keyup', onUp, true);
    window.removeEventListener('mousedown', onOutside, true);
    btn.classList.remove('listening');
    btn.textContent = label;
    stopActiveRecording = null;
    if (onDone) onDone();
    markConflicts();
  };
  stopActiveRecording = () => finish(prev);
  window.addEventListener('keydown', onDown, true);
  window.addEventListener('keyup', onUp, true);
  window.addEventListener('mousedown', onOutside, true);
}

chrome.storage.sync.get({ actions: {} }, (d) => {
  actionCfg = mergeActionConfig(d.actions);
  renderHotkeys();
  loadChromeShortcuts();
});

const cfgStatus = document.getElementById('cfgStatus');
document.getElementById('addHotkey').addEventListener('click', () => {
  let number = 1;
  let id = `${CUSTOM_ACTION_PREFIX}${number}`;
  while (actionCfg[id]) id = `${CUSTOM_ACTION_PREFIX}${++number}`;
  actionCfg[id] = {
    custom: true,
    title: `Custom Hotkey ${number}`,
    key: '',
    sizeEnabled: true,
    size: 11,
    highlightEnabled: false,
    color: '#FFFF00',
    underline: false,
    bold: false
  };
  openItems.add(id);
  renderHotkeys();
  cfgStatus.textContent = 'New hotkey added — customize it, then click Save Settings.';
});

document.getElementById('saveCfg').addEventListener('click', () => {
  if (hotkeyList.querySelector('button.rec.conflict')) {
    cfgStatus.textContent = 'Resolve duplicate shortcuts (red) before saving.';
    return;
  }
  chrome.storage.sync.set({ actions: sanitizeActionConfig() }, () => { cfgStatus.textContent = 'Saved.'; renderHotkeys(); });
});
document.getElementById('resetCfg').addEventListener('click', () => {
  actionCfg = defaultActionConfig();
  renderHotkeys();
  cfgStatus.textContent = 'Defaults restored — click Save to apply.';
});

// Speech Timer (CardMirror-style WPM estimator)
const updateTimer = () => {
  const words = document.getElementById('speechText').value.trim().split(/\s+/).filter(Boolean).length;
  const wpm = Math.max(50, Number(document.getElementById('wpm').value) || 220);
  const totalSec = Math.round((words / wpm) * 60);
  const mins = Math.floor(totalSec / 60);
  const secs = String(totalSec % 60).padStart(2, '0');
  document.getElementById('timeReadout').textContent = `${mins}:${secs}`;
  document.getElementById('wordReadout').textContent = `${words} words @ ${wpm} WPM`;
};
document.getElementById('speechText').addEventListener('input', updateTimer);
document.getElementById('wpm').addEventListener('input', updateTimer);

