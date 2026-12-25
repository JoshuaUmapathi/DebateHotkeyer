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

function el(tag, props = {}, children = []) {
  const n = Object.assign(document.createElement(tag), props);
  children.forEach((c) => n.append(c));
  return n;
}

function markConflicts() {
  const counts = {};
  for (const id in actionCfg) if (actionCfg[id].key) counts[actionCfg[id].key] = (counts[actionCfg[id].key] || 0) + 1;
  hotkeyList.querySelectorAll('button.rec, kbd.hk-badge').forEach((b) => {
    const k = actionCfg[b.dataset.id].key;
    b.classList.toggle('conflict', !!k && counts[k] > 1);
  });
}

function summarize(a, cfg) {
  return a.options.map((o) => {
    if (o.type === 'number') return `${cfg[o.id]}pt`;
    if (o.type === 'select') return (o.choices.find(([v]) => v === cfg[o.id]) || [, cfg[o.id]])[1];
    return cfg[o.id] ? o.label.replace(/^Also /, '').replace(/^Insert /, '') : null;
  }).filter(Boolean).join(' · ') || 'No adjustments';
}

const openItems = new Set();

function renderHotkeys() {
  hotkeyList.innerHTML = '';
  for (const a of ACTIONS) {
    const cfg = actionCfg[a.id];

    // Collapsed header: title + summary, key badge, chevron
    const sub = el('span', { className: 'hk-sub', textContent: summarize(a, cfg) });
    const badge = el('kbd', { className: 'hk-badge', textContent: cfg.key || 'None' });
    badge.dataset.id = a.id;
    const refresh = () => { sub.textContent = summarize(a, cfg); badge.textContent = cfg.key || 'None'; };

    const summary = el('summary', { className: 'hk-head' }, [
      el('span', { className: 'hk-text' }, [el('span', { className: 'hk-title', textContent: a.title }), sub]),
      badge,
      el('span', { className: 'hk-chev', textContent: '›' })
    ]);

    // Expanded content: one row per setting, then the hotkey
    const content = el('div', { className: 'hk-content' });
    for (const o of a.options) {
      const inputId = `opt-${a.id}-${o.id}`;
      let control;
      if (o.type === 'checkbox') {
        control = el('input', { type: 'checkbox', id: inputId, checked: !!cfg[o.id], className: 'switch' });
        control.addEventListener('change', () => { cfg[o.id] = control.checked; refresh(); });
      } else {
        control = o.type === 'select'
          ? el('select', { id: inputId }, o.choices.map(([v, t]) => el('option', { value: v, textContent: t })))
          : el('input', { type: 'number', id: inputId, min: 1, max: 400 });
        control.value = cfg[o.id];
        control.addEventListener('input', () => { cfg[o.id] = o.type === 'number' ? Number(control.value) : control.value; refresh(); });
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
});

const cfgStatus = document.getElementById('cfgStatus');
document.getElementById('saveCfg').addEventListener('click', () => {
  if (hotkeyList.querySelector('button.rec.conflict')) {
    cfgStatus.textContent = 'Resolve duplicate shortcuts (red) before saving.';
    return;
  }
  chrome.storage.sync.set({ actions: actionCfg }, () => { cfgStatus.textContent = 'Saved.'; });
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

