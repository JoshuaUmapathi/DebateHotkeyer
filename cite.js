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
  return citePrefs.citeFormat === 'custom'
    ? (typeof citePrefs.customFormat === 'string' && citePrefs.customFormat ? citePrefs.customFormat : DEFAULT_CUSTOM)
    : CITE_FORMATS[citePrefs.citeFormat];
}

function formatCite(c) {
  const author = c.author || [c.first, c.last].filter(Boolean).join(' ');
  const vals = {
    author, first: c.first, last: c.last || author, quals: c.quals, date: c.date || 'No Date',
    y: yy(c.date) || 'ND', title: c.title, publication: c.publication, url: c.url, accessed: today()
  };
  let tpl = currentTemplate() || CITE_FORMATS.standard;
  if (!vals.quals) tpl = tpl.replace(/,\s*%quals%/g, '');
  const shortMarker = '\u0000';
  tpl = tpl.replace(/%last%(\s+)%y%/, `${shortMarker}%last%$1%y%${shortMarker}`);
  let text = '', html = '', inShort = false;
  for (const part of tpl.split(/(\u0000|%\w+%)/)) {
    if (part === shortMarker) { inShort = !inShort; continue; }
    const m = part.match(/^%(\w+)%$/);
    if (!m) { text += part; html += esc(part); continue; }
    if (m[1] === 'linebreak') { text += '\n'; html += '<br>'; continue; }
    const v = vals[m[1]] ?? part;
    text += v;
    const rendered = esc(v);
    html += inShort ? `<b class="short">${rendered}</b>` : rendered;
  }
  return { text, html };
}

function renderExample() {
  const c = card || SAMPLE;
  $('citeExample').innerHTML =
    (c.tag ? `<span class="tag">${esc(c.tag)}</span>` : '') + formatCite(c).html +
    (c.body ? `<span class="body">${esc(c.body).slice(0, 400)}</span>` : '');
}

function clearAiCitation() {
  $('aiCitationOutput').hidden = true;
  $('aiCitationOutput').textContent = '';
  $('copyAiCitationBtn').style.display = 'none';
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
  $('aiCitationBtn').disabled = !card || !card.title || !card.publication;
  renderExample();
}

document.querySelectorAll('#citeFields input').forEach((input) =>
  input.addEventListener('input', () => {
    card[input.dataset.f] = input.value;
    card.author = '';
    clearAiCitation();
    if (['first', 'last', 'quals'].includes(input.dataset.f)) $('qualsSource').hidden = true;
    syncFields();
  })
);

// ---------- API key (AI features only) ----------
function showKeySetup(show) { $('keySetup').hidden = !show; }
function updateKeyRow(hasKey) {
  $('keyRowText').innerHTML = hasKey
    ? '<span class="ok">●</span> Gemini key saved for AI helpers'
    : '<span style="color:var(--muted-foreground)">○</span> No Gemini key — AI helpers off';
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
  const validFormats = new Set(['standard', 'frontloaded', 'twoline', 'custom']);
  if (!validFormats.has(citePrefs.citeFormat)) citePrefs.citeFormat = 'standard';
  document.querySelector(`input[name="citeFormat"][value="${citePrefs.citeFormat}"]`)?.click();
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
    clearAiCitation();
    $('citeFormatSummary').textContent = ({ standard: 'Standard', frontloaded: 'Frontloaded', twoline: 'Two-Line', custom: 'Custom' })[r.value];
    chrome.storage.sync.set({ citeFormat: r.value });
    renderExample();
  })
);
$('customFormat').addEventListener('input', () => {
  citePrefs.customFormat = $('customFormat').value;
  clearAiCitation();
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
  const people = [...ld.filter((o) => [].concat(o['@type'] || []).includes('Person')),
    ...[].concat(article.author || []).filter((person) => person && typeof person === 'object')].map((person) => ({
    name: person.name || '',
    jobTitle: names(person.jobTitle).join(', '),
    affiliation: names(person.affiliation || person.worksFor || person.alumniOf).join(', '),
    credentials: names(person.hasCredential || person.educationalCredentialAwarded).join(', '),
    sameAs: [].concat(person.sameAs || []).filter((url) => typeof url === 'string' && /^https?:/.test(url)),
    url: typeof person.url === 'string' ? person.url : ''
  }));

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
    people,
    authorBioLinks: [...document.querySelectorAll('a[rel~="author"], [class*="byline"] a, [itemprop="author"] a')]
      .map((link) => ({ name: link.innerText.trim(), url: link.href }))
      .filter((link) => link.name && /^https?:/.test(link.url)).slice(0, 8),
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
    // The side panel is its own extension surface. lastFocusedWindow finds
    // the browser tab the user was viewing instead of the panel context.
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!tab?.id) throw new Error('No active browser tab found.');
    let execution;
    try {
      execution = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: scrapePage });
    } catch (error) {
      throw new Error('Could not read the active page: ' + (error.message || error));
    }
    const [{ result }] = execution;
    if (!result) throw new Error('Could not read the active page. Open an article in the active tab and try again.');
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
    clearAiCitation();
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
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        ...(search ? { tools: [{ google_search: {} }] } : {}),
        generationConfig: { temperature: 0.2 }
      })
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(data.error?.message || `HTTP ${res.status}`);
  const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('') || '';
  if (!text) throw new Error(`Empty response (${data.promptFeedback?.blockReason || 'try again'}).`);
  return text;
}

async function withBusy(btn, label, fn) {
  const old = btn.textContent;
  btn.disabled = true; btn.textContent = label;
  try { await fn(); } catch (err) { $('status').textContent = `Error: ${err.message || err}`; }
  finally { btn.textContent = old; syncFields(); }
}

$('aiFixBtn').addEventListener('click', () => withBusy($('aiFixBtn'), 'Fixing…', async () => {
  clearAiCitation();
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

$('aiCitationBtn').addEventListener('click', () => withBusy($('aiCitationBtn'), 'Generating…', async () => {
  if (!card) throw new Error('Pull a citation first.');
  const facts = Object.fromEntries(FIELDS.map((field) => [field, String(card[field] || '').trim()]));
  const deterministic = formatCite(card).text;
  const prompt = `Format the final citation for a debate evidence card. Return only the finished citation as plain text, with no preface or explanation.\n\nUse the provided template and fields. Preserve the template's ordering and punctuation as closely as possible. You may fix spacing and grammar, but do not add, infer, research, or embellish facts. Omit empty fields cleanly. Keep the title in quotation marks. Do not include the article body.\n\nTemplate: ${currentTemplate()}\nFields (the only source of facts): ${JSON.stringify(facts)}\nCurrent deterministic formatting for reference: ${deterministic}`;
  let output = (await callGemini(prompt, false)).trim();
  output = output.replace(/^```(?:text)?\s*/i, '').replace(/\s*```$/, '').trim();
  if (!output) throw new Error('The model returned an empty citation.');
  $('aiCitationOutput').textContent = output;
  $('aiCitationOutput').hidden = false;
  $('copyAiCitationBtn').style.display = 'block';
  $('status').textContent = 'AI formatted citation from the fields above. Review it before using.';
}));

$('copyAiCitationBtn').addEventListener('click', async () => {
  const text = $('aiCitationOutput').textContent;
  if (!text) return;
  await navigator.clipboard.writeText(text);
  $('status').textContent = 'Copied AI citation.';
});

$('aiQualsBtn').addEventListener('click', () => withBusy($('aiQualsBtn'), 'Searching…', async () => {
  clearAiCitation();
  const names = card.author
    ? card.author.split(/\s+and\s+/i).map((name) => name.replace(/\bet al\.?$/i, '').trim()).filter(Boolean)
    : [[card.first, card.last].filter(Boolean).join(' ').replace(/\bet al\.?$/i, '').trim()].filter(Boolean);
  if (!names.length) throw new Error('No author name is available.');
  const results = await verifyAuthors(names);
  const found = results.filter((result) => result.confidence_score >= 0.85 && result.credentials.length && result.current_role && result.affiliation);
  if (!found.length) throw new Error('No author profile met the verification threshold. Quals were left unchanged.');
  card.quals = results.map((result, index) => result.confidence_score >= 0.85
    ? `${names.length > 1 ? `${result.full_name}: ` : ''}${[result.current_role, result.affiliation, ...result.credentials].filter(Boolean).join(', ')}`
    : '').filter(Boolean).join('; ');
  const source = $('qualsSource');
  source.href = found[0].verification_sources[0];
  source.textContent = `Source: ${new URL(source.href).hostname}`;
  source.hidden = false;
  $('status').textContent = found.length === names.length
    ? `Verified author quals (Tier ${Math.max(...found.map((result) => result.tier_resolved))}). Check the source before using them.`
    : `Verified ${found.length} of ${names.length} authors. Fill in the rest manually.`;
}));

const QUAL_ROLE = /\b(professor|researcher|scientist|economist|historian|director|president|fellow|lecturer|journalist|academic|scholar|analyst|attorney|lawyer|minister|member of parliament|chief executive|chief officer|doctor|physician|engineer|author|editor|correspondent|politician|professor|teacher)\b/i;
const QUAL_CREDENTIAL = /\b(Ph\.?D\.?|doctorate|M\.?A\.?|M\.?S\.?|M\.?B\.?A\.?|B\.?A\.?|B\.?S\.?|J\.?D\.?|M\.?D\.?|degree|graduated|studied at|earned|received)\b/i;
const QUAL_AFFILIATION = /\b(university|college|institute|school|laboratory|company|foundation|government|department|hospital|center|centre)\b/i;
const normalizePerson = (value) => String(value || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const authorCacheKey = (name) => {
  let host = '';
  try { host = new URL(card?.url || '').hostname; } catch {}
  return `authorquals:${normalizePerson(name)}:${host}`;
};
function blankAuthorResult(name, tier) {
  return { full_name: name, credentials: [], current_role: '', affiliation: '', topic_relevance: 'unverified', tier_resolved: tier, confidence_score: 0, verification_sources: [] };
}
function finalizeAuthorResult(result) {
  const hasRequired = !!(result.full_name && result.credentials.length && result.current_role && result.affiliation && ['high', 'medium'].includes(result.topic_relevance) && result.verification_sources.length);
  result.confidence_score = hasRequired ? 0.9 : Math.min(0.84, (result.credentials.length ? 0.2 : 0) + (result.current_role ? 0.2 : 0) + (result.affiliation ? 0.2 : 0) + (result.topic_relevance !== 'unverified' ? 0.1 : 0) + (result.verification_sources.length ? 0.1 : 0));
  return result;
}
function topicRelevance(text, topic) {
  const tokens = normalizePerson(topic).split(' ').filter((token) => token.length > 3);
  if (!tokens.length) return 'unverified';
  const matched = tokens.filter((token) => normalizePerson(text).includes(token)).length;
  return matched >= 2 ? 'high' : matched === 1 ? 'medium' : 'low';
}
function resultFromProfile(name, profile, source, tier, topic) {
  return finalizeAuthorResult({
    full_name: profile.full_name || name,
    credentials: [...new Set((profile.credentials || []).filter(Boolean))],
    current_role: profile.current_role || '',
    affiliation: profile.affiliation || '',
    topic_relevance: topicRelevance(`${profile.current_role} ${profile.affiliation} ${profile.topic_text || ''}`, topic),
    tier_resolved: tier,
    confidence_score: 0,
    verification_sources: [...new Set([source, ...(profile.sources || [])].filter(Boolean))]
  });
}
function resultLine(result) {
  return [result.current_role, result.affiliation, ...result.credentials].filter(Boolean).join(', ');
}
async function verifyAuthors(names) {
  const topic = `${card.title || ''} ${card.publication || ''}`;
  const results = names.map((name) => blankAuthorResult(name, 6));
  const cacheKeys = names.map(authorCacheKey);

  // Tier 1: local results younger than 90 days.
  const cached = await chrome.storage.local.get(cacheKeys);
  names.forEach((name, index) => {
    const record = cached[cacheKeys[index]];
    if (record && Date.now() - record.savedAt < 90 * 86400000 && record.result?.confidence_score >= 0.85) results[index] = { ...record.result, tier_resolved: 1 };
  });
  if (results.every((result) => result.confidence_score >= 0.85)) return results;

  // Tier 2: Person schema and author profile links from the article itself.
  names.forEach((name, index) => {
    if (results[index].confidence_score >= 0.85) return;
    const profile = (pageMeta?.people || []).find((person) => normalizePerson(person.name) === normalizePerson(name));
    if (!profile) return;
    const links = [...(profile.sameAs || []), profile.url, ...(pageMeta?.authorBioLinks || []).filter((link) => normalizePerson(link.name) === normalizePerson(name)).map((link) => link.url)]
      .filter((url) => url && url !== pageMeta?.url);
    const result = resultFromProfile(name, {
      full_name: profile.name,
      current_role: profile.jobTitle,
      affiliation: profile.affiliation,
      credentials: profile.credentials ? [profile.credentials] : [],
      sources: links,
      topic_text: `${card.title} ${pageMeta?.intro || ''}`
    }, pageMeta.url, 2, topic);
    if (links.length && result.confidence_score >= 0.85) results[index] = result;
  });
  if (results.every((result) => result.confidence_score >= 0.85)) return cacheVerified(names, cacheKeys, results);

  // Tier 3: free registries, queried only for unresolved names.
  for (let index = 0; index < names.length; index++) {
    if (results[index].confidence_score >= 0.85) continue;
    const profiles = await Promise.allSettled([
      searchWikipediaProfile(names[index], topic),
      searchWikidataProfile(names[index], topic),
      searchOpenAlexProfile(names[index], topic),
      searchPubMedProfile(names[index], topic)
    ]);
    const candidates = profiles.filter((item) => item.status === 'fulfilled' && item.value).map((item) => item.value);
    const merged = mergeRegistryCandidates(names[index], candidates, topic);
    if (merged.confidence_score >= 0.85) results[index] = merged;
  }
  if (results.every((result) => result.confidence_score >= 0.85)) return cacheVerified(names, cacheKeys, results);

  // Tier 4: one targeted DuckDuckGo search; use snippets only.
  const snippets = await Promise.all(names.map((name, index) => results[index].confidence_score >= 0.85 ? null : searchDuckDuckGoSnippet(name, topic).catch(() => null)));
  snippets.forEach((snippet, index) => {
    if (snippet && results[index].confidence_score < 0.85) results[index] = snippet;
  });
  if (results.every((result) => result.confidence_score >= 0.85)) return cacheVerified(names, cacheKeys, results);

  // Tier 5: fetch no more than two high-authority profile pages per author.
  for (let index = 0; index < names.length; index++) {
    if (results[index].confidence_score >= 0.85) continue;
    const extracted = await extractAuthorPages(names[index], topic, snippets[index]?.candidateUrls || []);
    if (extracted.confidence_score >= 0.85) results[index] = extracted;
  }
  if (results.every((result) => result.confidence_score >= 0.85)) return cacheVerified(names, cacheKeys, results);

  // Tier 6 uses one extra targeted cross-reference only for high-stakes or
  // commonly ambiguous names. It can confirm public snippets but never invent
  // a missing degree, role, or affiliation.
  const highStakes = /\b(medical|medicine|health|doctor|legal|law|finance|financial|investment|tax)\b/i.test(topic);
  const commonSurname = /\b(smith|lee|brown|jones|williams|johnson|garcia|miller|davis|wilson|martin)\b/i.test(names.join(' '));
  if (highStakes || commonSurname) {
    for (let index = 0; index < names.length; index++) {
      if (results[index].confidence_score >= 0.85) continue;
      const deep = await searchDuckDuckGoSnippet(names[index], topic, 6).catch(() => null);
      if (deep?.confidence_score >= 0.85 && deep.verification_sources.length >= 2) results[index] = deep;
    }
  }

  // Incomplete/conflicting evidence remains unverified rather than becoming a guess.
  results.forEach((result) => {
    if (result.confidence_score < 0.85) {
      result.tier_resolved = 6;
      result.topic_relevance = 'unverified';
    }
  });
  return results.every((result) => result.confidence_score >= 0.85) ? cacheVerified(names, cacheKeys, results) : results;
}
async function cacheVerified(names, keys, results) {
  const entries = {};
  results.forEach((result, index) => { entries[keys[index]] = { savedAt: Date.now(), result }; });
  await chrome.storage.local.set(entries);
  return results;
}
function mergeRegistryCandidates(name, candidates, topic) {
  const merged = blankAuthorResult(name, 3);
  for (const candidate of candidates) {
    merged.full_name = candidate.full_name || merged.full_name;
    merged.credentials.push(...candidate.credentials);
    merged.current_role ||= candidate.current_role;
    merged.affiliation ||= candidate.affiliation;
    if (candidate.topic_relevance === 'high' || (candidate.topic_relevance === 'medium' && merged.topic_relevance !== 'high')) merged.topic_relevance = candidate.topic_relevance;
    merged.verification_sources.push(...candidate.verification_sources);
  }
  merged.credentials = [...new Set(merged.credentials)];
  merged.verification_sources = [...new Set(merged.verification_sources)];
  if (merged.topic_relevance === 'unverified') merged.topic_relevance = topicRelevance(`${merged.current_role} ${merged.affiliation} ${merged.credentials.join(' ')}`, topic);
  return finalizeAuthorResult(merged);
}
async function searchWikipediaProfile(name, topic) {
  const params = new URLSearchParams({ action: 'query', list: 'search', srsearch: `"${name}"`, srlimit: '8', format: 'json', origin: '*' });
  const data = await (await fetch(`https://en.wikipedia.org/w/api.php?${params}`)).json();
  const tokens = normalizePerson(name).split(' ').filter((token) => token.length > 1);
  const hits = (data.query?.search || []).filter((hit) => {
    const title = normalizePerson(hit.title);
    return tokens.every((token) => title.includes(token));
  });
  for (const hit of hits) {
    const qp = new URLSearchParams({ action: 'query', prop: 'extracts|info', exintro: '1', explaintext: '1', inprop: 'url', pageids: String(hit.pageid), format: 'json', origin: '*' });
    const response = await (await fetch(`https://en.wikipedia.org/w/api.php?${qp}`)).json();
    const page = Object.values(response.query?.pages || {})[0];
    const text = (page?.extract || '').replace(/\s+/g, ' ');
    const lead = text.split(/(?<=[.!?])\s+/)[0] || '';
    if (!tokens.every((token) => normalizePerson(lead).includes(token))) continue;
    const role = lead.match(/\b(?:is|was|serves as|works as)\s+(?:an?\s+|the\s+)?([^,.;]+?)(?=\s+(?:at|of|for|with)\s+|[,.;]|$)/i)?.[1] || '';
    const affiliation = lead.match(/\b(?:at|of|for)\s+([A-Z][^,.;]{2,70})/i)?.[1]?.trim() || '';
    const credentials = (text.match(/\b(?:Ph\.?D\.?|doctorate|M\.?A\.?|M\.?S\.?|M\.?B\.?A\.?|B\.?A\.?|B\.?S\.?|J\.?D\.?|M\.?D\.?)\b/gi) || []).slice(0, 3);
    const result = resultFromProfile(name, { full_name: page.title, current_role: role, affiliation, credentials, topic_text: text }, page.fullurl || `https://en.wikipedia.org/?curid=${hit.pageid}` , 3, topic);
    if (result.confidence_score >= 0.85) return result;
  }
  return null;
}
async function searchWikidataProfile(name, topic) {
  const params = new URLSearchParams({ action: 'wbsearchentities', search: name, language: 'en', format: 'json', origin: '*' });
  const data = await (await fetch(`https://www.wikidata.org/w/api.php?${params}`)).json();
  const hit = (data.search || []).find((item) => normalizePerson(item.label) === normalizePerson(name));
  if (!hit) return null;
  const entityData = await (await fetch(`https://www.wikidata.org/wiki/Special:EntityData/${hit.id}.json`)).json();
  const claims = entityData.entities?.[hit.id]?.claims || {};
  const ids = ['P106', 'P69', 'P108', 'P39', 'P512'].flatMap((prop) => (claims[prop] || []).map((claim) => claim.mainsnak?.datavalue?.value?.id).filter(Boolean));
  if (!ids.length) return null;
  const labelsParams = new URLSearchParams({ action: 'wbgetentities', ids: [...new Set(ids)].join('|'), props: 'labels', languages: 'en', format: 'json', origin: '*' });
  const labels = await (await fetch(`https://www.wikidata.org/w/api.php?${labelsParams}`)).json();
  const labelFor = (prop) => (claims[prop] || []).map((claim) => labels.entities?.[claim.mainsnak?.datavalue?.value?.id]?.labels?.en?.value).filter(Boolean);
  const occupations = labelFor('P106');
  const degrees = labelFor('P512');
  const affiliations = [...labelFor('P108'), ...labelFor('P69'), ...labelFor('P39')];
  return resultFromProfile(name, { full_name: hit.label, current_role: labelFor('P39')[0] || occupations[0] || '', affiliation: affiliations[0] || '', credentials: degrees, topic_text: `${occupations.join(' ')} ${affiliations.join(' ')}` }, `https://www.wikidata.org/wiki/${hit.id}`, 3, topic);
}
async function searchOpenAlexProfile(name, topic) {
  const params = new URLSearchParams({ search: name, 'per-page': '5' });
  const data = await (await fetch(`https://api.openalex.org/authors?${params}`)).json();
  const wanted = normalizePerson(name);
  const author = (data.results || []).find((item) => normalizePerson(item.display_name) === wanted);
  if (!author) return null;
  const affiliations = (author.last_known_institutions || []).map((item) => item.display_name).filter(Boolean);
  const topics = (author.topics || []).map((item) => item.display_name).filter(Boolean);
  return resultFromProfile(name, { full_name: author.display_name, current_role: author.works_count ? 'Researcher' : '', affiliation: affiliations[0] || '', credentials: [], topic_text: topics.join(' ') }, author.id, 3, topic);
}
async function searchPubMedProfile(name, topic) {
  const params = new URLSearchParams({
    db: 'pubmed', term: `${name}[Author] AND ${topic}[Title/Abstract]`, retmax: '1', retmode: 'json'
  });
  const response = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?${params}`);
  if (!response.ok) return null;
  const data = await response.json();
  if (!Number(data.esearchresult?.count)) return null;
  return resultFromProfile(name, { topic_text: topic }, `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(name)}`, 3, topic);
}
async function searchDuckDuckGoSnippet(name, topic, tier = 4) {
  const query = tier === 6
    ? `"${name}" "${topic}" qualifications current position affiliation degree institution`
    : `"${name}" "${topic}" credentials OR bio OR LinkedIn`;
  const response = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`);
  const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
  const candidates = [...doc.querySelectorAll('.result')].slice(0, 8).map((item) => ({
    title: item.querySelector('.result__title')?.textContent?.trim() || '',
    snippet: item.querySelector('.result__snippet')?.textContent?.trim() || '',
    url: resolveDuckDuckGoUrl(item.querySelector('.result__a')?.getAttribute('href') || '')
  })).filter((item) => item.snippet && normalizePerson(item.snippet).includes(normalizePerson(name)));
  const snippet = candidates.map((item) => item.snippet).join(' ');
  const role = snippet.match(/\b(professor|researcher|scientist|economist|historian|journalist|analyst|attorney|lawyer|director|president|scholar)\b[^.;]{0,100}/i)?.[0] || '';
  const credentials = (snippet.match(/\b(?:Ph\.?D\.?|doctorate|M\.?A\.?|M\.?S\.?|M\.?B\.?A\.?|B\.?A\.?|B\.?S\.?|J\.?D\.?|M\.?D\.?)\b/gi) || []).slice(0, 3);
  const affiliation = snippet.match(/\b(?:at|of)\s+([A-Z][\w&.' -]{2,60}(?:University|College|Institute|Foundation|Company))/i)?.[1] || '';
  const result = resultFromProfile(name, { current_role: role, affiliation, credentials, topic_text: snippet, sources: candidates.map((item) => item.url) }, candidates[0]?.url, tier, topic);
  return { ...result, candidateUrls: candidates.map((item) => item.url) };
}
function resolveDuckDuckGoUrl(href) {
  if (!href) return '';
  try {
    const url = new URL(href, 'https://html.duckduckgo.com');
    return url.searchParams.get('uddg') || (url.hostname.endsWith('duckduckgo.com') ? '' : url.href);
  } catch { return ''; }
}
async function extractAuthorPages(name, topic, urls) {
  const official = urls.filter((url) => /^(https?:\/\/)([^/]*\.(edu|gov)|[^/]*(university|college|institute|orcid)\.[^/]+)\//i.test(url)).slice(0, 2);
  const evidence = [];
  for (const url of official) {
    try {
      const html = await (await fetch(url)).text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      doc.querySelectorAll('script,style,nav,footer,header').forEach((node) => node.remove());
      const text = (doc.body?.innerText || doc.body?.textContent || '').replace(/\s+/g, ' ').slice(0, 10000);
      if (!normalizePerson(text).includes(normalizePerson(name))) continue;
      const role = text.match(/\b(professor|researcher|scientist|economist|historian|journalist|analyst|attorney|lawyer|director|president|scholar)\b[^.;]{0,100}/i)?.[0] || '';
      const credentials = (text.match(/\b(?:Ph\.?D\.?|doctorate|M\.?A\.?|M\.?S\.?|M\.?B\.?A\.?|B\.?A\.?|B\.?S\.?|J\.?D\.?|M\.?D\.?)\b/gi) || []).slice(0, 3);
      const affiliation = doc.title || new URL(url).hostname;
      evidence.push(resultFromProfile(name, { current_role: role, affiliation, credentials, topic_text: text }, url, 5, topic));
    } catch {}
  }
  return evidence.find((item) => item.confidence_score >= 0.85) || blankAuthorResult(name, 5);
}

// ---------- citation converter ----------
function parseCitationInput(raw) {
  const source = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!source) return null;

  const url = source.match(/https?:\/\/[^\s>]+/i)?.[0]?.replace(/[),.;]+$/, '') || '';
  const quoted = source.match(/["“]([^"”]+)["”]/);
  const title = quoted?.[1]?.trim().replace(/[,.!?;:]+$/, '') ||
    source.match(/(?:\d{4}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})[.)]?\s+([^.!?]+[.!?])/i)?.[1]?.trim() || '';
  const date = source.match(/\b(?:19|20)\d{2}\b|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/)?.[0] || '';

  const dateIndex = date ? source.indexOf(date) : -1;
  const openParen = dateIndex >= 0 ? source.lastIndexOf('(', dateIndex) : -1;
  let beforeDate = dateIndex >= 0 ? source.slice(0, dateIndex) : (title ? source.slice(0, source.indexOf(title)) : source);
  if (openParen >= 0 && source.slice(openParen + 1, dateIndex).includes(',')) beforeDate = source.slice(openParen + 1, dateIndex);
  beforeDate = beforeDate.replace(/["“”()]/g, '').replace(/^\s*[-–—,.:]+|[\s,.;:()-]+$/g, '').trim();
  const pieces = beforeDate.split(/\s*,\s*/).map((part) => part.trim()).filter(Boolean);
  let authorPart = pieces.shift() || beforeDate;
  let quals = pieces.join(', ');
  const likelyFirstName = pieces[0] && pieces[0].split(/\s+/).length <= 3 && !/\b(professor|researcher|phd|university|college|director|editor|analyst)\b/i.test(pieces[0]);
  if (authorPart.split(/\s+/).length === 1 && likelyFirstName) {
    authorPart = `${pieces.shift()} ${authorPart}`;
    quals = pieces.join(', ');
  }
  authorPart = authorPart.split(/\s+at\s+/i)[0].trim();
  let first = '', last = '', author = authorPart;
  const names = authorPart.split(/\s+/).filter(Boolean);
  last = names.pop() || '';
  first = names.join(' ');

  let publication = '';
  if (quoted) {
    const afterTitle = source.slice(source.indexOf(quoted[0]) + quoted[0].length);
    publication = afterTitle.replace(/^[\s,.;:()\-–—]+/, '').replace(url, '').replace(/[\s,.;:()\-–—]+$/, '').trim();
  } else if (url) {
    try { publication = new URL(url).hostname.replace(/^www\./, ''); } catch {}
  }

  return { first, last, author, date, title, publication, url, quals, tag: '' };
}

function convertCitation() {
  const raw = $('converterInput')?.value || '';
  const parsed = parseCitationInput(raw);
  const output = $('converterOutput');
  const status = $('converterStatus');
  if (!parsed) {
    output.value = '';
    $('copyConvertedCitationBtn').disabled = true;
    status.textContent = 'Paste a citation first.';
    return;
  }
  const converted = formatCite(parsed).text.replace(/\s*\n\s*/g, '\n').trim();
  output.value = converted;
  $('copyConvertedCitationBtn').disabled = !converted;
  status.textContent = parsed.title ? 'Converted using your saved Cite Format.' : 'Converted with limited fields; add a title in the input for a fuller result.';
}

if ($('convertCitationBtn')) {
  $('convertCitationBtn').addEventListener('click', convertCitation);
  $('converterInput').addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') convertCitation();
  });
  $('copyConvertedCitationBtn').addEventListener('click', async () => {
    const value = $('converterOutput').value;
    if (!value) return;
    await navigator.clipboard.writeText(value);
    $('converterStatus').textContent = 'Copied.';
  });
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
