chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    chrome.tabs.create({ url: "welcome.html" });
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === "BROADCAST_TRIGGER") {
    if (sender.tab) {
      chrome.tabs.sendMessage(sender.tab.id, { action: "EXECUTE_AUTOFILL", apiKey: msg.apiKey });
    }
  }
});
