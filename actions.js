// Shared hotkey action definitions (used by sidepanel.js and docs-content.js)
const HIGHLIGHT_COLORS = [
  ['light yellow 1', 'Yellow'],
  ['light cyan 1', 'Cyan'],
  ['light green 1', 'Green'],
  ['light magenta 1', 'Magenta']
];

// Option types: 'number' | 'checkbox' | 'select' | 'colorgradient'
const ACTIONS = [
  { id: 'condense', title: 'Condense & Paste', key: 'F3', options: [
    { id: 'size', label: 'Font size (pt)', type: 'number', default: 8 },
    { id: 'pilcrows', label: 'Insert ¶ pilcrows', type: 'checkbox', default: false }
  ] },
  { id: 'pocket', title: 'Pocket (Heading 1)', key: 'F4', options: [] },
  { id: 'hat', title: 'Hat (Heading 2)', key: 'F5', options: [] },
  { id: 'block', title: 'Block (Heading 3)', key: 'F6', options: [] },
  { id: 'tag', title: 'Tag (Heading 4)', key: 'F7', options: [] },
  { id: 'cite', title: 'Cite', key: 'F8', options: [
    { id: 'size', label: 'Font size (pt)', type: 'number', default: 11 }
  ] },
  { id: 'underline', title: 'Underline', key: 'F9', options: [
    { id: 'size', label: 'Font size (pt)', type: 'number', default: 11 },
    { id: 'bold', label: 'Also bold', type: 'checkbox', default: false }
  ] },
  { id: 'emphasis', title: 'Emphasis', key: 'F10', options: [
    { id: 'size', label: 'Font size (pt)', type: 'number', default: 11 },
    { id: 'bold', label: 'Also bold', type: 'checkbox', default: true }
  ] },
  { id: 'highlight', title: 'Highlight', key: 'F11', options: [
    { id: 'color', label: 'Color', type: 'colorgradient', default: '#ffff00' },
    { id: 'bold', label: 'Also bold', type: 'checkbox', default: false }
  ] },
  { id: 'shrink', title: 'Clear & Shrink', key: 'F12', options: [
    { id: 'size', label: 'Font size (pt)', type: 'number', default: 8 }
  ] }
];

function defaultActionConfig() {
  const cfg = {};
  for (const a of ACTIONS) {
    cfg[a.id] = { key: a.key };
    for (const o of a.options) cfg[a.id][o.id] = o.default;
  }
  return cfg;
}

const NATIVE_EDIT_SHORTCUTS = new Set([
  'Ctrl+Z', 'Cmd+Z', 'Ctrl+Y', 'Cmd+Y', 'Ctrl+Shift+Z', 'Cmd+Shift+Z',
  'Ctrl+C', 'Cmd+C', 'Ctrl+X', 'Cmd+X', 'Ctrl+V', 'Cmd+V', 'Ctrl+A', 'Cmd+A'
]);

function mergeActionConfig(saved) {
  const cfg = defaultActionConfig();
  for (const id in saved || {}) if (cfg[id]) cfg[id] = { ...cfg[id], ...saved[id] };
  for (const action of ACTIONS) {
    for (const option of action.options) {
      if (option.type !== 'number') continue;
      const value = Number(cfg[action.id][option.id]);
      cfg[action.id][option.id] = Number.isFinite(value) && value >= 1 && value <= 400
        ? value : option.default;
    }
    if (NATIVE_EDIT_SHORTCUTS.has(normalizeCombo(cfg[action.id].key))) cfg[action.id].key = action.key;
  }
  return cfg;
}

// Normalise a KeyboardEvent into a combo string like "Ctrl+Shift+F3"
function comboFromEvent(e) {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null;
  const parts = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Cmd');
  let key = e.key;
  if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);          // Option/Shift can alter e.key
  else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
  else if (key === ' ') key = 'Space';
  else if (key.length === 1) key = key.toUpperCase();
  parts.push(key);
  return parts.join('+');
}

// Canonicalize saved and recorded shortcuts alike. This keeps older or
// hand-entered values (Control+C, cmd+c, etc.) working in the Docs editor.
function normalizeCombo(combo) {
  if (!combo) return '';
  const aliases = { control: 'Ctrl', ctrl: 'Ctrl', command: 'Cmd', cmd: 'Cmd', meta: 'Cmd', option: 'Alt', alt: 'Alt', shift: 'Shift' };
  const parts = String(combo).split('+').map((part) => part.trim()).filter(Boolean);
  if (!parts.length) return '';
  const key = parts.pop();
  const modifiers = new Set(parts.map((part) => aliases[part.toLowerCase()] || part));
  return [...['Ctrl', 'Alt', 'Shift', 'Cmd'].filter((modifier) => modifiers.has(modifier)), key.length === 1 ? key.toUpperCase() : key].join('+');
}
