chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type !== 'SCRAPE_PAGE') return;

  const meta = (name) =>
    document.querySelector(`meta[name="${name}"], meta[property="${name}"]`)?.content || '';

  const ldJson = [...document.querySelectorAll('script[type="application/ld+json"]')]
    .map((s) => { try { return JSON.parse(s.textContent); } catch { return null; } })
    .filter(Boolean);

  const doiMatch = document.body.innerText.match(/10\.\d{4,9}\/[-._;()/:A-Z0-9]+/i);

  sendResponse({
    url: location.href,
    title: meta('og:title') || document.title,
    author: meta('author') || meta('article:author') || '',
    published: meta('article:published_time') || meta('date') || meta('citation_publication_date') || '',
    site: meta('og:site_name') || location.hostname,
    doi: meta('citation_doi') || (doiMatch ? doiMatch[0] : ''),
    selection: window.getSelection().toString().trim(),
    ldJson: JSON.stringify(ldJson).slice(0, 3000)
  });
});