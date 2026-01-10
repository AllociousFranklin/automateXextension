// Logic to handle saving and unlocking
document.addEventListener('DOMContentLoaded', () => {
    const input = document.getElementById('apiKeyInput');
    const saveBtn = document.getElementById('saveBtn');
    const status = document.getElementById('saveStatus');
    const demoBtn = document.getElementById('demoBtn');
    const lockMsg = document.getElementById('lockMsg');

    // Check if already saved
    chrome.storage.local.get(['gemini_api_key'], (res) => {
        if (res.gemini_api_key) {
            input.value = res.gemini_api_key;
            unlockDemo();
        }
    });

    saveBtn.addEventListener('click', () => {
        const key = input.value.trim();
        if (!key) {
            alert("Please paste a valid API Key first.");
            return;
        }

        chrome.storage.local.set({ gemini_api_key: key }, () => {
            unlockDemo();
        });
    });

    function unlockDemo() {
        status.style.display = 'block';
        saveBtn.textContent = "Saved";
        saveBtn.style.background = "#00ff88";
        saveBtn.style.color = "black";

        demoBtn.classList.remove('disabled');
        demoBtn.style.background = "#007aff";
        demoBtn.style.cursor = "pointer";
        lockMsg.style.display = "none";
    }
});
