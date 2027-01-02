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

const CUSTOM_ACTION_PREFIX = 'custom-';
const CUSTOM_ACTION_OPTIONS = [
  { id: 'sizeEnabled', label: 'Change text size', type: 'checkbox', default: true },
  { id: 'size', label: 'Font size (pt)', type: 'number', default: 11 },
  { id: 'highlightEnabled', label: 'Change highlight color', type: 'checkbox', default: false },
  { id: 'color', label: 'Highlight color', type: 'colorgradient', default: '#FFFF00' },
  { id: 'underline', label: 'Underline', type: 'checkbox', default: false },
  { id: 'bold', label: 'Bold', type: 'checkbox', default: false }
];

function customActionDefinition(id, saved = {}) {
  return {
    id,
    title: String(saved.title || 'Custom Hotkey').trim() || 'Custom Hotkey',
    key: saved.key || '',
    custom: true,
    options: CUSTOM_ACTION_OPTIONS
  };
}

function configuredActions(config = {}) {
  return ACTIONS.concat(Object.keys(config)
    .filter((id) => id.startsWith(CUSTOM_ACTION_PREFIX) && config[id]?.custom)
    .map((id) => customActionDefinition(id, config[id])));
}

function defaultActionConfig() {
  const cfg = {};
  for (const a of ACTIONS) {
    cfg[a.id] = { key: a.key };
    for (const o of a.options) cfg[a.id][o.id] = o.default;
  }
  return cfg;
}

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
  }
  for (const [id, value] of Object.entries(saved || {})) {
    if (!id.startsWith(CUSTOM_ACTION_PREFIX) || !value || typeof value !== 'object') continue;
    const custom = customActionDefinition(id, value);
    cfg[id] = { custom: true, title: custom.title, key: normalizeCombo(value.key) };
    for (const option of CUSTOM_ACTION_OPTIONS) {
      if (option.type === 'number') {
        const number = Number(value[option.id]);
        cfg[id][option.id] = Number.isFinite(number) && number >= 1 && number <= 400 ? number : option.default;
      } else if (option.type === 'checkbox') {
        cfg[id][option.id] = value[option.id] == null ? option.default : !!value[option.id];
      } else if (option.type === 'colorgradient') {
        cfg[id][option.id] = typeof value[option.id] === 'string' && value[option.id] ? value[option.id] : option.default;
      }
    }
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
