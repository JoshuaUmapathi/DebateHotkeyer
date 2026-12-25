// Tab switching
document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab, .panel').forEach((el) => el.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
  });
});

// Load saved settings & API key
chrome.storage.local.get(['geminiKey'], (d) => {
  if (d.geminiKey) document.getElementById('apiKey').value = d.geminiKey;
});
chrome.storage.sync.get(
  { highlightColor: 'light yellow 1', shrinkSize: '8', boldOnHighlight: false, usePilcrows: false },
  (cfg) => {
    document.getElementById('highlightColor').value = cfg.highlightColor;
    document.getElementById('shrinkSize').value = cfg.shrinkSize;
    document.getElementById('boldOnHighlight').checked = cfg.boldOnHighlight;
    document.getElementById('usePilcrows').checked = cfg.usePilcrows;
  }
);

document.getElementById('saveCfg').addEventListener('click', () => {
  chrome.storage.sync.set({
    highlightColor: document.getElementById('highlightColor').value,
    shrinkSize: document.getElementById('shrinkSize').value,
    boldOnHighlight: document.getElementById('boldOnHighlight').checked,
    usePilcrows: document.getElementById('usePilcrows').checked
  });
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

// Cite & Quals Agent
let lastCard = null;

document.getElementById('cutBtn').addEventListener('click', async () => {
  const apiKey = document.getElementById('apiKey').value.trim();
  const status = document.getElementById('status');
  if (!apiKey) { status.textContent = 'Enter your Gemini API key first.'; return; }
  chrome.storage.local.set({ geminiKey: apiKey });

  status.textContent = 'Scraping active tab...';
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  chrome.tabs.sendMessage(tab.id, { type: 'SCRAPE_PAGE' }, async (meta) => {
    if (!meta) {
      status.textContent = 'Refresh the article tab and try again.';
      return;
    }

    status.textContent = 'Searching author quals & building cite...';
    const prompt = `You are a competitive debate evidence assistant.
Given this article metadata, use Google Search to verify the author's exact academic/professional qualifications (degrees, title, institution).
Return ONLY valid JSON with keys: "tag", "short_cite" (e.g. "Smith 26"), "full_cite" (format: "[Full Name, concise quals, \\"Title,\\" Publication, MM-DD-YYYY, URL]").
Metadata: ${JSON.stringify(meta)}`;

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            tools: [{ google_search: {} }]
          })
        }
      );
      const data = await res.json();
      const rawText = data.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('Could not parse JSON from model.');

      const parsed = JSON.parse(jsonMatch[0]);
      lastCard = { ...parsed, body: meta.selection || '(No text selected on page)' };

      const out = document.getElementById('output');
      out.style.display = 'block';
      out.textContent = `${lastCard.tag}\n\n${lastCard.short_cite} ${lastCard.full_cite}\n\n${lastCard.body}`;
      document.getElementById('copyCardBtn').style.display = 'block';
      status.textContent = 'Done. Click below to copy formatted HTML.';
    } catch (err) {
      status.textContent = `Error: ${err.message}`;
    }
  });
});

document.getElementById('copyCardBtn').addEventListener('click', async () => {
  if (!lastCard) return;
  const shrink = document.getElementById('shrinkSize').value || '8';
  const html = `
    <h4>${lastCard.tag}</h4>
    <p><b>${lastCard.short_cite}</b> ${lastCard.full_cite}</p>
    <p style="font-size:${shrink}pt;">${lastCard.body.replace(/\n+/g, ' ')}</p>
  `;
  await navigator.clipboard.write([
    new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([`${lastCard.tag}\n${lastCard.short_cite} ${lastCard.full_cite}\n${lastCard.body}`], { type: 'text/plain' })
    })
  ]);
  document.getElementById('status').textContent = 'Copied! Press Ctrl+V in Google Docs.';
});