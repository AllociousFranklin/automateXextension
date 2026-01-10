console.log("AutoPilotX Popup Script v1.3 Loaded");
document.addEventListener("DOMContentLoaded", () => {

  // 1. Load Saved Settings
  const keysToLoad = [
    "gemini_api_key", "persona_context",
    "user_name", "user_email", "user_phone",
    "user_linkedin", "user_github", "user_portfolio"
  ];

  chrome.storage.local.get(keysToLoad, (res) => {
    if (res.gemini_api_key) document.getElementById("apiKeyInput").value = res.gemini_api_key;
    if (res.persona_context) document.getElementById("personaInput").value = res.persona_context;

    // Load Structured Profile
    if (res.user_name) document.getElementById("userName").value = res.user_name;
    if (res.user_email) document.getElementById("userEmail").value = res.user_email;
    if (res.user_phone) document.getElementById("userPhone").value = res.user_phone;
    if (res.user_linkedin) document.getElementById("userLinkedin").value = res.user_linkedin;
    if (res.user_github) document.getElementById("userGithub").value = res.user_github;
    if (res.user_portfolio) document.getElementById("userPortfolio").value = res.user_portfolio;
  });

  // 2. Save Settings Logic
  const saveBtn = document.getElementById("saveKey");
  if (saveBtn) {
    saveBtn.addEventListener("click", () => {
      const data = {
        gemini_api_key: document.getElementById("apiKeyInput").value.trim(),
        persona_context: document.getElementById("personaInput").value.trim(),
        user_name: document.getElementById("userName").value.trim(),
        user_email: document.getElementById("userEmail").value.trim(),
        user_phone: document.getElementById("userPhone").value.trim(),
        user_linkedin: document.getElementById("userLinkedin").value.trim(),
        user_github: document.getElementById("userGithub").value.trim(),
        user_portfolio: document.getElementById("userPortfolio").value.trim()
      };

      chrome.storage.local.set(data, () => {
        const status = document.getElementById("status");
        if (status) {
          status.innerText = "Saved Successfully!";
          status.style.display = "block";
          setTimeout(() => { status.style.display = "none"; }, 1500);
        }
      });
    });
  }

  // 3. Trigger Auto-Fill Logic
  const autofillBtn = document.getElementById("autofill");
  if (autofillBtn) {
    autofillBtn.addEventListener("click", () => {
      chrome.storage.local.get(["gemini_api_key"], (res) => {
        const key = res.gemini_api_key;

        if (!key) {
          alert("Please save your Gemini API key first.");
          return;
        }

        // Send key + command to content script
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          if (tabs.length === 0) return;

          chrome.tabs.sendMessage(
            tabs[0].id,
            {
              action: "start_autofill",
              apiKey: key
            },
            (response) => {
              console.log("AutoPilotX started:", response);
            }
          );
        });
      });
    });
  }
});
