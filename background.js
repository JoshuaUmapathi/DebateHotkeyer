chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((err) => console.error(err));

const commandActions = [
  'condense', 'pocket', 'hat', 'block', 'tag',
  'cite', 'underline', 'emphasis', 'highlight', 'shrink'
];

function sendMacroToActiveDoc(id, tabId) {
  const deliver = (targetTabId) => {
    if (targetTabId == null) return;
    chrome.tabs.sendMessage(targetTabId, { type: 'runMacro', id }, { frameId: 0 }, () => {
      if (chrome.runtime.lastError) console.debug('DebateCut command unavailable in active tab:', chrome.runtime.lastError.message);
    });
  };
  if (tabId != null) return deliver(tabId);
  chrome.tabs.query({ active: true, lastFocusedWindow: true }, (tabs) => deliver(tabs[0]?.id));
}

chrome.commands.onCommand.addListener((command) => {
  const index = Number(command.replace(/^slot/, '')) - 1;
  const id = command.startsWith('slot') ? commandActions[index] : null;
  if (id) sendMacroToActiveDoc(id);
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== 'runMacro' || !message.id || sender.tab?.id == null) return;
  sendMacroToActiveDoc(message.id, sender.tab.id);
});
