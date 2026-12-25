// Cite & Quals Agent
const $ = (id) => document.getElementById(id);

const CITE_FORMATS = {
  standard: '%author%, %quals%, %date%, "%title%," %publication%, %url%',
  frontloaded: '%last% %y%, %author%, %quals%, %date%, "%title%," %publication%, %url%',
  twoline: '%last% %y%%linebreak%(%author%, %quals%, %date%, "%title%," %publication%, %url%)'
};
const DEFAULT_CUSTOM = '%last% %y% (%author%, %quals%, %date%, "%title%," %publication%, %url%, accessed %accessed%)';

const SAMPLE = {
  tag: 'Great power competition makes nuclear miscalculation more likely',
  first: 'Jane', last: 'Smith', author: 'Jane Smith',
  quals: 'Professor of International Relations at Georgetown University, PhD from Stanford',
  date: '3-14-2025', title: 'The New Age of Nuclear Risk', publication: 'Foreign Affairs',
  url: 'https://www.foreignaffairs.com/nuclear-risk',
  body: 'Rising tensions between nuclear-armed states have eroded the guardrails that kept crises from escalating...'
};

let citePrefs = { citeFormat: 'standard', customFormat: DEFAULT_CUSTOM };
let lastCard = null;

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const today = () => { const d = new Date(); return `${d.getMonth() + 1}-${d.getDate()}-${d.getFullYear()}`; };
const yy = (date) => (String(date).match(/(\d{4})\s*$/) || String(date).match(/(\d{4})/) || [, ''])[1].slice(-2);

function currentTemplate() {
  return citePrefs.citeFormat === 'custom' ? citePrefs.customFormat : CITE_FORMATS[citePrefs.citeFormat];
}

// Returns { text, html } — "Last yy" is bolded in HTML (debate convention)
function formatCite(c) {
  const vals = {
    author: c.author || `${c.first} ${c.last}`.trim(), first: c.first, last: c.last,
    quals: c.quals, date: c.date, y: yy(c.date), title: c.title,
    publication: c.publication, url: c.url, accessed: today()
  };
  const tpl = currentTemplate()
    .replace(/,\s*%quals%/g, vals.quals ? ', %quals%' : '');   // drop empty quals cleanly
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
  const card = lastCard || SAMPLE;
  const { html } = formatCite(card);
  $('exampleSource').textContent = lastCard ? 'from active tab' : 'sample';
  $('citeExample').innerHTML =
    `<span class="tag">${esc(card.tag)}</span>${html}<span class="body">${esc(card.body).slice(0, 400)}</span>`;
}

// ---- API key step ----
function showAgent(hasKey) {
  $('keySetup').hidden = hasKey;
  $('agentMain').hidden = !hasKey;
  if (hasKey) renderExample();
}

chrome.storage.local.get(['geminiKey'], (d) => {
  if (d.geminiKey) $('apiKey').value = d.geminiKey;
  showAgent(!!d.geminiKey);
});
chrome.storage.sync.get(citePrefs, (p) => {
  citePrefs = { ...citePrefs, ...p };
  document.querySelector(`input[name="citeFormat"][value="${citePrefs.citeFormat}"]`).checked = true;
  $('customFormat').value = citePrefs.customFormat;
  renderExample();
});

$('saveKeyBtn').addEventListener('click', () => {
  const key = $('apiKey').value.trim();
  if (!key) { $('keyStatus').textContent = 'Paste your key first.'; return; }
  chrome.storage.local.set({ geminiKey: key }, () => showAgent(true));
});
$('apiKey').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('saveKeyBtn').click(); });
$('changeKeyBtn').addEventListener('click', () => showAgent(false));

document.querySelectorAll('input[name="citeFormat"]').forEach((r) =>
  r.addEventListener('change', () => {
    citePrefs.citeFormat = r.value;
    chrome.storage.sync.set({ citeFormat: r.value });
    renderExample();
  })
);
$('customFormat').addEventListener('input', () => {
  citePrefs.customFormat = $('customFormat').value;
  chrome.storage.sync.set({ customFormat: citePrefs.customFormat });
  renderExample();
});
$('customFormat').addEventListener('focus', () => {
  document.querySelector('input[name="citeFormat"][value="custom"]').click();
});

// ---- Scraping (injected directly, works on tabs opened before install) ----
function scrapePage() {
  const meta = (n) => document.querySelector(`meta[name="${n}"], meta[property="${n}"]`)?.content || '';
  const ld = [...document.querySelectorAll('script[type="application/ld+json"]')]
    .map((s) => { try { return JSON.parse(s.textContent); } catch { return null; } }).filter(Boolean);
  const byline = document.querySelector('[rel="author"], .byline, .author, [class*="byline"], [class*="author-name"]')?.innerText || '';
  return {
    url: location.href,
    title: meta('og:title') || meta('citation_title') || document.title,
    author: meta('author') || meta('citation_author') || meta('article:author') || byline.slice(0, 200),
    published: meta('article:published_time') || meta('citation_publication_date') || meta('date') ||
      document.querySelector('time[datetime]')?.getAttribute('datetime') || '',
    site: meta('og:site_name') || meta('citation_journal_title') || location.hostname,
    doi: meta('citation_doi') || '',
    selection: window.getSelection().toString().trim(),
    ldJson: JSON.stringify(ld).slice(0, 4000),
    intro: (document.querySelector('article') || document.body).innerText.slice(0, 2500)
  };
}

function extractJson(text) {
  const cleaned = text.replace(/```(?:json)?/gi, '');
  const start = cleaned.indexOf('{'), end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { return null; }
}

async function callGemini(apiKey, prompt) {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
        generationConfig: { temperature: 0.2 }
      })
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(data.error?.message || `HTTP ${res.status}`);
  const cand = data.candidates?.[0];
  if (!cand) throw new Error(`No response (${data.promptFeedback?.blockReason || 'empty'}).`);
  return (cand.content?.parts || []).map((p) => p.text || '').join('');
}

$('cutBtn').addEventListener('click', async () => {
  const status = $('status');
  const { geminiKey } = await chrome.storage.local.get('geminiKey');
  if (!geminiKey) { showAgent(false); return; }

  $('cutBtn').disabled = true;
  try {
    status.textContent = 'Reading active tab…';
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https?:/.test(tab.url || '')) throw new Error('Open an article (http/https page) in the active tab.');
    const [{ result: meta }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: scrapePage });

    status.textContent = 'Searching author quals & building cite…';
    const prompt = `You are a competitive policy debate evidence assistant.
Using the article metadata below, use Google Search to find the author's real qualifications (current title/position, institution, relevant degrees).
Respond with ONLY a JSON object, no prose and no markdown, with exactly these string keys:
"tag": a concise argumentative debate tag (one sentence) summarizing the selected text (or the article if none),
"first": author first name, "last": author last name, "author": full name (multiple authors joined with " and "; organization name if no person),
"quals": concise qualifications (e.g. "Professor of Economics at MIT"), empty string if unknown,
"date": publication date as M-D-YYYY (no leading zeros),
"title": article title, "publication": publication/outlet name, "url": the article URL.
Metadata: ${JSON.stringify(meta)}`;

    let parsed = extractJson(await callGemini(geminiKey, prompt));
    if (!parsed) {
      status.textContent = 'Retrying for clean output…';
      parsed = extractJson(await callGemini(geminiKey, prompt + '\n\nIMPORTANT: Output must be a single raw JSON object.'));
    }
    if (!parsed) throw new Error('Model did not return a citation. Try again.');

    lastCard = {
      ...parsed,
      url: parsed.url || meta.url,
      title: parsed.title || meta.title,
      publication: parsed.publication || meta.site,
      body: meta.selection || '(No text selected — highlight the card text before cutting.)'
    };
    renderExample();
    $('copyCardBtn').style.display = 'block';
    status.textContent = 'Done. Change the format above anytime, then copy.';
  } catch (err) {
    const msg = String(err.message || err);
    status.textContent = /API key|API_KEY|permission/i.test(msg) ? `Key error: ${msg}` : `Error: ${msg}`;
  } finally {
    $('cutBtn').disabled = false;
  }
});

$('copyCardBtn').addEventListener('click', async () => {
  if (!lastCard) return;
  const shrink = (typeof actionCfg !== 'undefined' && actionCfg.condense?.size) || 8;
  const cite = formatCite(lastCard);
  const body = lastCard.body.replace(/\s*\n+\s*/g, ' ');
  const html = `<h4>${esc(lastCard.tag)}</h4>` +
    `<p>${cite.html.replace(/<b class="short">/g, '<b style="font-size:13pt;">')}</p>` +
    `<p style="font-size:${shrink}pt;">${esc(body)}</p>`;
  await navigator.clipboard.write([
    new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([`${lastCard.tag}\n${cite.text}\n${body}`], { type: 'text/plain' })
    })
  ]);
  $('status').textContent = 'Copied! Paste into Google Docs.';
});
