// Cite creator — pulls citations straight from the tab (no AI), with optional AI helpers
const $ = (id) => document.getElementById(id);

const CITE_FORMATS = {
  standard: '%author%, %quals%, %date%, "%title%," %publication%, %url%',
  frontloaded: '%last% %y%, %author%, %quals%, %date%, "%title%," %publication%, %url%',
  twoline: '%last% %y%%linebreak%(%author%, %quals%, %date%, "%title%," %publication%, %url%)'
};
const DEFAULT_CUSTOM = '%last% %y% (%author%, %quals%, %date%, "%title%," %publication%, %url%, accessed %accessed%)';
const FIELDS = ['first', 'last', 'quals', 'date', 'title', 'publication', 'url', 'tag'];
const REQUIRED = ['last', 'date', 'title', 'publication', 'url'];

const SAMPLE = {
  tag: 'Great power competition makes nuclear miscalculation more likely',
  first: 'Jane', last: 'Smith',
  quals: 'Professor of International Relations at Georgetown University, PhD from Stanford',
  date: '3-14-2025', title: 'The New Age of Nuclear Risk', publication: 'Foreign Affairs',
  url: 'https://www.foreignaffairs.com/nuclear-risk',
  body: 'Rising tensions between nuclear-armed states have eroded the guardrails that kept crises from escalating...'
};

let citePrefs = { citeFormat: 'standard', customFormat: DEFAULT_CUSTOM };
let card = null;      // current citation fields + body
let pageMeta = null;  // raw scrape, used as AI context

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const today = () => { const d = new Date(); return `${d.getMonth() + 1}-${d.getDate()}-${d.getFullYear()}`; };
const yy = (date) => ((String(date).match(/(\d{4})(?!.*\d{4})/) || [, ''])[1]).slice(-2);

// ---------- formatting ----------
function currentTemplate() {
  return citePrefs.citeFormat === 'custom' ? citePrefs.customFormat : CITE_FORMATS[citePrefs.citeFormat];
}

function formatCite(c) {
  const author = c.author || [c.first, c.last].filter(Boolean).join(' ');
  const vals = {
    author, first: c.first, last: c.last || author, quals: c.quals, date: c.date || 'No Date',
    y: yy(c.date) || 'ND', title: c.title, publication: c.publication, url: c.url, accessed: today()
  };
  let tpl = currentTemplate();
  if (!vals.quals) tpl = tpl.replace(/,\s*%quals%/g, '');
  const short = `${vals.last} ${vals.y}`.trim();
  let text = '', html = '';
  for (const part of tpl.split(/(%\w+%)/)) {
    const m = part.match(/^%(\w+)%$/);
    if (!m) { text += part; html += esc(part); continue; }
    if (m[1] === 'linebreak') { text += '\n'; html += '<br>'; continue; }
    const v = vals[m[1]] ?? part;
    text += v; html += esc(v);
  }
  html = html.replace(esc(short), `<b class="short">${esc(short)}</b>`);
  return { text, html };
}

function renderExample() {
  const c = card || SAMPLE;
  $('citeExample').innerHTML =
    (c.tag ? `<span class="tag">${esc(c.tag)}</span>` : '') + formatCite(c).html +
    (c.body ? `<span class="body">${esc(c.body).slice(0, 400)}</span>` : '');
}

// ---------- fields ----------
function missingFields() { return card ? REQUIRED.filter((f) => !String(card[f] || '').trim()) : []; }

function syncFields() {
  for (const f of FIELDS) {
    const input = $(`f-${f}`);
    if (document.activeElement !== input) input.value = card?.[f] || '';
    input.classList.toggle('missing', !!card && REQUIRED.includes(f) && !input.value.trim());
  }
  const missing = missingFields();
  $('aiFixBtn').disabled = !card || !missing.length;
  $('aiFixBtn').title = missing.length ? `Missing: ${missing.join(', ')}` : 'Nothing missing';
  $('aiQualsBtn').disabled = !card || !(card.last || card.first || card.author);
  renderExample();
}

document.querySelectorAll('#citeFields input').forEach((input) =>
  input.addEventListener('input', () => {
    card[input.dataset.f] = input.value;
    card.author = '';
    if (['first', 'last', 'quals'].includes(input.dataset.f)) $('qualsSource').hidden = true;
    syncFields();
  })
);

// ---------- API key (AI features only) ----------
function showKeySetup(show) { $('keySetup').hidden = !show; }
function updateKeyRow(hasKey) {
  $('keyRowText').innerHTML = hasKey
    ? '<span class="ok">●</span> Gemini key saved for AI Fix'
    : '<span style="color:var(--muted-foreground)">○</span> No Gemini key — AI Fix off';
  $('changeKeyBtn').textContent = hasKey ? 'Change' : 'Add key';
}
async function getKey() { return (await chrome.storage.local.get('geminiKey')).geminiKey; }

$('agentMain').hidden = false;
chrome.storage.local.get(['geminiKey'], (d) => {
  if (d.geminiKey) $('apiKey').value = d.geminiKey;
  updateKeyRow(!!d.geminiKey);
});
chrome.storage.sync.get(citePrefs, (p) => {
  citePrefs = { ...citePrefs, ...p };
  document.querySelector(`input[name="citeFormat"][value="${citePrefs.citeFormat}"]`).checked = true;
  $('citeFormatSummary').textContent = ({ standard: 'Standard', frontloaded: 'Frontloaded', twoline: 'Two-Line', custom: 'Custom' })[citePrefs.citeFormat] || 'Standard';
  $('customFormat').value = citePrefs.customFormat;
  renderExample();
});

$('saveKeyBtn').addEventListener('click', () => {
  const key = $('apiKey').value.trim();
  chrome.storage.local.set({ geminiKey: key }, () => { updateKeyRow(!!key); showKeySetup(false); });
});
$('cancelKeyBtn').addEventListener('click', () => showKeySetup(false));
$('apiKey').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('saveKeyBtn').click(); });
$('changeKeyBtn').addEventListener('click', () => showKeySetup($('keySetup').hidden));

document.querySelectorAll('input[name="citeFormat"]').forEach((r) =>
  r.addEventListener('change', () => {
    citePrefs.citeFormat = r.value;
    $('citeFormatSummary').textContent = ({ standard: 'Standard', frontloaded: 'Frontloaded', twoline: 'Two-Line', custom: 'Custom' })[r.value];
    chrome.storage.sync.set({ citeFormat: r.value });
    renderExample();
  })
);
$('customFormat').addEventListener('input', () => {
  citePrefs.customFormat = $('customFormat').value;
  chrome.storage.sync.set({ customFormat: citePrefs.customFormat });
  renderExample();
});
$('customFormat').addEventListener('focus', () => document.querySelector('input[name="citeFormat"][value="custom"]').click());

// ---------- scraping (runs inside the tab, no AI) ----------
function scrapePage() {
  const metaAll = (n) => [...document.querySelectorAll(`meta[name="${n}" i], meta[property="${n}" i], meta[itemprop="${n}" i]`)]
    .map((m) => m.content?.trim()).filter(Boolean);
  const meta = (...names) => { for (const n of names) { const v = metaAll(n)[0]; if (v) return v; } return ''; };

  // JSON-LD (flatten @graph / arrays)
  const ld = [];
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) return o.forEach(walk);
    ld.push(o); if (o['@graph']) walk(o['@graph']);
  };
  document.querySelectorAll('script[type="application/ld+json"]').forEach((s) => { try { walk(JSON.parse(s.textContent)); } catch {} });
  const article = ld.find((o) => /Article|Report|BlogPosting|WebPage|ScholarlyArticle/i.test([].concat(o['@type']).join(' '))) || {};
  const names = (v) => [].concat(v || []).map((a) => (typeof a === 'string' ? a : a?.name)).filter(Boolean);

  let authors = metaAll('citation_author');
  if (!authors.length) authors = names(article.author);
  if (!authors.length) authors = metaAll('author').concat(metaAll('article:author'), metaAll('parsely-author'), metaAll('sailthru.author'))
    .filter((a) => !/^https?:/.test(a));
  if (!authors.length) {
    const el = document.querySelector('[rel="author"], [itemprop="author"] [itemprop="name"], [itemprop="author"], .byline__name, .author-name, .byline a, .byline, [class*="byline"] a, [class*="Byline"], [class*="author"] a');
    if (el) authors = [el.innerText.trim()];
  }

  const date = meta('citation_publication_date', 'citation_date', 'article:published_time', 'datePublished',
    'parsely-pub-date', 'pubdate', 'publishdate', 'dc.date', 'DC.date.issued', 'date') ||
    article.datePublished || article.dateCreated ||
    document.querySelector('time[datetime]')?.getAttribute('datetime') ||
    document.querySelector('time')?.innerText || '';

  const publisher = [].concat(article.publisher || [])[0];
  const canonical = document.querySelector('link[rel="canonical"]')?.href;

  return {
    url: canonical && /^https?:/.test(canonical) ? canonical : location.href,
    title: meta('citation_title', 'og:title', 'twitter:title', 'dc.title') || article.headline || document.querySelector('h1')?.innerText || document.title,
    authors,
    date,
    publication: meta('citation_journal_title', 'og:site_name', 'application-name', 'dc.publisher') ||
      (typeof publisher === 'string' ? publisher : publisher?.name) || '',
    hostname: location.hostname,
    selection: window.getSelection().toString().trim(),
    intro: (document.querySelector('article') || document.body).innerText.slice(0, 3000)
  };
}

// ---------- parsing helpers (side panel) ----------
function cleanAuthor(a) {
  return a.replace(/^\s*by\s+/i, '').replace(/\s*\|.*$/, '').replace(/,?\s*(staff writer|contributor|reporter).*$/i, '')
    .replace(/\s+/g, ' ').trim();
}
function splitName(full) {
  if (!full) return { first: '', last: '' };
  if (/,/.test(full) && full.split(',').length === 2) { const [l, f] = full.split(',').map((s) => s.trim()); return { first: f, last: l }; }
  const parts = full.split(' ').filter((p) => !/^(dr|mr|ms|mrs|prof)\.?$/i.test(p));
  while (parts.length > 1 && /^(jr|sr|ii|iii|iv|phd|md)\.?,?$/i.test(parts.at(-1))) parts.pop();
  return { first: parts.slice(0, -1).join(' '), last: parts.at(-1) || '' };
}
function formatDate(raw) {
  if (!raw) return '';
  const s = String(raw).trim();
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return `${+m[2]}-${+m[3]}-${m[1]}`;
  m = s.match(/^(\d{4})[-/](\d{1,2})$/);
  if (m) return `${+m[2]}-${m[1]}`;
  if (/^\d{4}$/.test(s)) return s;
  const d = new Date(s);
  return isNaN(d) ? '' : `${d.getMonth() + 1}-${d.getDate()}-${d.getFullYear()}`;
}
function prettyHost(h) {
  const base = h.replace(/^www\./, '').split('.').slice(0, -1).join('.') || h;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

$('pullBtn').addEventListener('click', async () => {
  const status = $('status');
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https?:/.test(tab.url || '')) throw new Error('Open an article (http/https page) in the active tab.');
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: scrapePage });
    pageMeta = result;

    const authors = [...new Set(result.authors.map(cleanAuthor).filter(Boolean))];
    const primary = splitName(authors[0] || '');
    card = {
      first: primary.first,
      last: authors.length > 2 ? `${primary.last} et al.` : authors.length === 2 ? `${primary.last} and ${splitName(authors[1]).last}` : primary.last,
      quals: '',
      date: formatDate(result.date),
      title: result.title.replace(/\s+[|\-–—]\s+[^|\-–—]+$/, '').trim(),
      publication: result.publication || prettyHost(result.hostname),
      url: result.url,
      tag: '',
      body: result.selection
    };
    $('qualsSource').hidden = true;
    if (authors.length > 1) card.author = authors.join(' and ');
    $('citeFields').hidden = false;
    $('copyCardBtn').style.display = 'block';
    syncFields();
    const missing = missingFields();
    status.textContent = missing.length
      ? `Pulled. Missing: ${missing.join(', ')} — edit below or use AI Fix.`
      : `Pulled.${result.selection ? '' : ' (No text highlighted for card body.)'}`;
  } catch (err) {
    status.textContent = `Error: ${err.message || err}`;
  }
});

// ---------- AI citation repair ----------
function extractJson(text) {
  const cleaned = text.replace(/```(?:json)?/gi, '');
  const a = cleaned.indexOf('{'), b = cleaned.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(cleaned.slice(a, b + 1)); } catch { return null; }
}

async function callGemini(prompt, search) {
  const key = await getKey();
  if (!key) { showKeySetup(true); throw new Error('Add a Gemini API key to use AI features.'); }
  const res = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/interactions',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        model: 'gemini-3.5-flash-lite',
        input: prompt,
        ...(search ? { tools: [{ type: 'google_search' }] } : {}),
        generation_config: { temperature: 0.2 },
        store: false
      })
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(data.error?.message || `HTTP ${res.status}`);
  const text = data.output_text || (data.steps || [])
    .filter((step) => step.type === 'model_output')
    .flatMap((step) => step.content || [])
    .map((part) => part.text || '')
    .join('');
  if (!text) throw new Error(`Empty response (${data.promptFeedback?.blockReason || 'try again'}).`);
  return text;
}

async function withBusy(btn, label, fn) {
  const old = btn.textContent;
  const loading = $('loadingScreen');
  $('loadingText').textContent = btn.id === 'aiQualsBtn' ? 'Gengar is searching Wikipedia…' : 'Gengar is finding citation details…';
  loading.hidden = false;
  btn.disabled = true; btn.textContent = label;
  try { await fn(); } catch (err) { $('status').textContent = `Error: ${err.message || err}`; }
  finally { btn.textContent = old; loading.hidden = true; syncFields(); }
}

$('aiFixBtn').addEventListener('click', () => withBusy($('aiFixBtn'), 'Fixing…', async () => {
  const missing = missingFields();
  const prompt = `Fill in missing citation fields for a debate card. Use the page context and Google Search if needed.
Current fields (do NOT change non-empty ones): ${JSON.stringify(Object.fromEntries(FIELDS.map((f) => [f, card[f] || ''])))}
Missing: ${missing.join(', ')}
Page context: ${JSON.stringify({ ...pageMeta, selection: undefined }).slice(0, 5000)}
Return ONLY a raw JSON object containing just the missing keys. "date" must be M-D-YYYY (no leading zeros). "last" is the author's last name (or organization name if no person). Use "" if truly unknown.`;
  const out = extractJson(await callGemini(prompt, true));
  if (!out) throw new Error('Could not read AI response.');
  const filled = [];
  for (const f of missing) if (out[f]) { card[f] = String(out[f]).trim(); filled.push(f); }
  if (out.first && !card.first) card.first = out.first;
  $('status').textContent = filled.length ? `AI filled: ${filled.join(', ')}. Double-check before using.` : 'AI could not find the missing info.';
}));

$('aiQualsBtn').addEventListener('click', () => withBusy($('aiQualsBtn'), 'Searching…', async () => {
  const names = card.author
    ? card.author.split(/\s+and\s+/i).map((name) => name.replace(/\bet al\.?$/i, '').trim()).filter(Boolean)
    : [[card.first, card.last].filter(Boolean).join(' ').replace(/\bet al\.?$/i, '').trim()].filter(Boolean);
  if (!names.length) throw new Error('No author name is available.');
  const results = await Promise.all(names.map(searchWikipediaAuthor));
  const found = results.filter((result) => result.quals);
  if (!found.length) throw new Error('Wikipedia did not return a usable biography for this author.');
  card.quals = results.map((result, index) => result.quals
    ? (names.length > 1 ? `${names[index]}: ${result.quals}` : result.quals)
    : '').filter(Boolean).join('; ');
  const source = $('qualsSource');
  source.href = found[0].url;
  source.textContent = `Source: Wikipedia — ${found[0].title}`;
  source.hidden = false;
  $('status').textContent = found.length === names.length
    ? 'Added qualifications from Wikipedia. Check the source before using them.'
    : `Found ${found.length} of ${names.length} author biographies. Check the source and fill in any missing quals.`;
}));

async function searchWikipediaAuthor(name) {
  const searchParams = new URLSearchParams({
    action: 'query', list: 'search', srsearch: `"${name}"`, srwhat: 'title', srlimit: '8', format: 'json', origin: '*'
  });
  const searchResponse = await fetch(`https://en.wikipedia.org/w/api.php?${searchParams}`);
  const searchData = await searchResponse.json();
  if (!searchResponse.ok || searchData.error) throw new Error(searchData.error?.info || 'Wikipedia search failed.');
  const hits = searchData.query?.search || [];
  if (!hits.length) return { quals: '', title: '', url: '' };

  const wanted = name.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(/\s+/).filter(Boolean);
  const ranked = hits.map((hit) => {
    const title = hit.title.toLowerCase().replace(/[^a-z0-9 ]/g, ' ');
    const score = wanted.filter((token) => token.length > 1).reduce((sum, token) => sum + (title.includes(token) ? 1 : 0), 0);
    return { ...hit, score, title };
  }).filter((hit) => hit.score === wanted.filter((token) => token.length > 1).length).sort((a, b) => b.score - a.score);

  const qualificationPattern = /\b(professor|researcher|scientist|economist|historian|director|president|fellow|lecturer|journalist|academic|scholar|analyst|attorney|lawyer|minister|member of parliament|chief executive|chief officer|doctorate|ph\.?d|\bM\.?A\.?\b|\bB\.?A\.?\b|degree|graduated|studied at|university|college|institute)\b/i;
  for (const hit of ranked) {
    const extractParams = new URLSearchParams({
      action: 'query', prop: 'extracts|info', exintro: '1', explaintext: '1', inprop: 'url',
      pageids: String(hit.pageid), format: 'json', origin: '*'
    });
    const extractResponse = await fetch(`https://en.wikipedia.org/w/api.php?${extractParams}`);
    const extractData = await extractResponse.json();
    if (!extractResponse.ok || extractData.error) throw new Error(extractData.error?.info || 'Could not open the Wikipedia biography.');
    const page = Object.values(extractData.query?.pages || {})[0];
    const text = (page?.extract || '').replace(/\s+/g, ' ').trim();
    const sentences = text.match(/[^.!?]+[.!?]+/g) || (text ? [text] : []);
    const lead = (sentences[0] || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ');
    const identityMatches = wanted.filter((token) => token.length > 1).every((token) => lead.includes(token));
    if (!identityMatches) continue;
    const relevant = sentences.slice(0, 5).filter((sentence) => qualificationPattern.test(sentence));
    const quals = relevant.slice(0, 2).join(' ').trim().slice(0, 360);
    if (quals) return { quals, title: page?.title || hit.title, url: page?.fullurl || `https://en.wikipedia.org/?curid=${hit.pageid}` };
  }
  return { quals: '', title: '', url: '' };
}

// ---------- copy ----------
$('copyCardBtn').addEventListener('click', async () => {
  if (!card) return;
  const shrink = (typeof actionCfg !== 'undefined' && actionCfg.condense?.size) || 8;
  const cite = formatCite(card);
  const body = (card.body || '').replace(/\s*\n+\s*/g, ' ');
  const html = (card.tag ? `<h4>${esc(card.tag)}</h4>` : '') +
    `<p>${cite.html.replace(/<b class="short">/g, '<b style="font-size:13pt;">')}</p>` +
    (body ? `<p style="font-size:${shrink}pt;">${esc(body)}</p>` : '');
  await navigator.clipboard.write([
    new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([[card.tag, cite.text, body].filter(Boolean).join('\n')], { type: 'text/plain' })
    })
  ]);
  $('status').textContent = 'Copied! Paste into Google Docs.';
});
