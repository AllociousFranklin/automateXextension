// ===============================
// Load saved API key on popup open
// ===============================
document.addEventListener("DOMContentLoaded", () => {
  chrome.storage.local.get(["gemini_api_key"], (res) => {
    if (res.gemini_api_key) {
      document.getElementById("apiKeyInput").value = res.gemini_api_key;
    }
  });
});

// ===============================
// Save API Key
// ===============================
document.getElementById("saveKey").addEventListener("click", () => {
  const key = document.getElementById("apiKeyInput").value.trim();

  if (!key) {
    alert("Please enter a valid API Key.");
    return;
  }

  chrome.storage.local.set({ gemini_api_key: key }, () => {
    const status = document.getElementById("status");
    status.innerText = "Saved!";
    status.style.display = "block";

    setTimeout(() => {
      status.style.display = "none";
    }, 1500);
  });
});

// ===============================
// Trigger Auto-Fill Logic
// ===============================
document.getElementById("autofill").addEventListener("click", () => {
  chrome.storage.local.get(["gemini_api_key"], (res) => {
    const key = res.gemini_api_key;

    if (!key) {
      alert("Please save your Gemini API key first.");
      return;
    }

    // Send key + command to content script
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      chrome.tabs.sendMessage(
        tabs[0].id,
        {
          action: "start_autofill",
          apiKey: key
        },
        (response) => {
          console.log("Content script replied:", response);
        }
      );
    });
  });
});
