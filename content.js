console.log("AutoPilotX content script loaded.");

let autopilotRunning = false;
let pageSignature = "";
let lastRequestTime = 0;
const COOLDOWN_MS = 8000; // Gemini free tier protection
let userApiKey = "";       // ★ NEW: store API key

// ---------------------------------------------------------
// RESTORE AUTOPILOT AFTER PAGE RELOAD
// ---------------------------------------------------------
chrome.storage.local.get(["autopilotRunning", "gemini_api_key"], (res) => {
    if (res.gemini_api_key) {
        userApiKey = res.gemini_api_key; // restore key
    }

    if (res.autopilotRunning) {
        autopilotRunning = true;
        console.log("AutoPilotX: Resuming after page reload...");
        initAutoObserver();
        setTimeout(startAutofillAuto, 1200);
    }
});

// ---------------------------------------------------------
// Start from popup
// ---------------------------------------------------------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.action === "start_autofill") {
        autopilotRunning = true;
        chrome.storage.local.set({ autopilotRunning: true });

        // ★ NEW: Save API key from popup
        if (msg.apiKey) {
            userApiKey = msg.apiKey;
            chrome.storage.local.set({ gemini_api_key: msg.apiKey });
        }

        pageSignature = "";
        lastRequestTime = 0;

        startAutofill();
        initAutoObserver();
        sendResponse({ status: "running" });
    }
    return true;
});

// ---------------------------------------------------------
// Generate page signature
// ---------------------------------------------------------
function generatePageSignature() {
    return document.body.innerText.slice(0, 400);
}

// ---------------------------------------------------------
// First page autofill
// ---------------------------------------------------------
async function startAutofill() {
    if (!autopilotRunning) return;

    if (!(await cooldownReady())) return;

    const items = extractQuestions();
    console.log("Extracted (page 1):", items);

    const answers = await getAnswersFromBackend(items);
    console.log("Received answers:", answers);

    fillForm(answers);
    setTimeout(clickNextButton, 1200);
}

// ---------------------------------------------------------
// Auto mode for next pages
// ---------------------------------------------------------
async function startAutofillAuto() {
    if (!autopilotRunning) return;

    const sig = generatePageSignature();
    if (sig === pageSignature) return;
    pageSignature = sig;

    if (!(await cooldownReady())) return;

    const items = extractQuestions();
    console.log("AutoPilotX AUTO: Extracted:", items);

    const answers = await getAnswersFromBackend(items);
    console.log("AutoPilotX AUTO: Received:", answers);

    fillForm(answers);
    setTimeout(clickNextButton, 1200);
}

// ---------------------------------------------------------
// 8-second cooldown protection
// ---------------------------------------------------------
async function cooldownReady() {
    const now = Date.now();
    const diff = now - lastRequestTime;

    if (diff < COOLDOWN_MS) {
        const wait = COOLDOWN_MS - diff;
        console.log(`⏳ Cooldown active → waiting ${wait}ms`);
        await new Promise(res => setTimeout(res, wait));
    }

    lastRequestTime = Date.now();
    return true;
}

// ---------------------------------------------------------
// Extract questions (grid + mcq + text)
// ---------------------------------------------------------
function extractQuestions() {
    const items = [];
    const blocks = document.querySelectorAll(".Qr7Oae");
    let id = 0;

    blocks.forEach(block => {
        const qEl = block.querySelector(".M7eMe");
        const question = qEl ? qEl.innerText.trim() : "";

        const radiogroups = block.querySelectorAll("div[role='radiogroup']");
        const radios = block.querySelectorAll("div[role='radio']");

        // GRID DETECTED
        if (radiogroups.length > 1) {
            console.log("🔥 TRUE GRID DETECTED");

            const rows = new Set();
            const cols = new Set();

            radiogroups.forEach(rg => {
                const aria = rg.getAttribute("aria-label") || "";
                if (aria.trim()) rows.add(aria.trim());
            });

            radios.forEach(r => {
                const val = r.dataset.value;
                if (val) cols.add(val.trim());
            });

            items.push({
                id: id++,
                question,
                type: "grid",
                rows: [...rows],
                options: [...cols]
            });
            return;
        }

        // MCQ
        if (radiogroups.length === 1 && radios.length > 0) {
            const opts = [];
            radios.forEach(r => {
                if (r.dataset.value) opts.push(r.dataset.value);
            });

            items.push({
                id: id++,
                question,
                type: "mcq",
                options: opts
            });
            return;
        }

        // TEXT
        items.push({
            id: id++,
            question,
            type: "text",
            options: null
        });
    });

    return items;
}

// ---------------------------------------------------------
// Backend call WITH USER API KEY
// ---------------------------------------------------------
async function getAnswersFromBackend(items) {
    try {
        const res = await fetch("https://automatex-ugzw.onrender.com/autofill", {
            method: "POST",
            headers: { 
                "Content-Type": "application/json",
                "X-API-Key": userApiKey      // ★ include user key
            },
            body: JSON.stringify({ items })
        });

        const data = await res.json();

        if (data.status === "error") {
            console.log("🚫 Backend Error:", data.reason);
            return [];
        }

        return data.answers || [];

    } catch (err) {
        console.log("Backend error:", err);
        return [];
    }
}

// ---------------------------------------------------------
// Fill form (grid + mcq + text)
// ---------------------------------------------------------
function fillForm(answers) {
    const blocks = document.querySelectorAll(".Qr7Oae");

    const gridMap = {};
    answers.forEach(a => {
        if (a.row) {
            if (!gridMap[a.id]) gridMap[a.id] = [];
            gridMap[a.id].push(a);
        }
    });

    answers.forEach(ans => {
        const block = blocks[ans.id];
        if (!block) return;

        // GRID
        if (gridMap[ans.id]) {
            console.log("AutoPilotX GRID: Filling", gridMap[ans.id]);

            const radiogroups = block.querySelectorAll("div[role='radiogroup']");

            radiogroups.forEach(rg => {
                const rowLabel = (rg.getAttribute("aria-label") || "").toLowerCase();

                gridMap[ans.id].forEach(pair => {
                    if (rowLabel === pair.row.toLowerCase()) {
                        const radios = rg.querySelectorAll("div[role='radio']");
                        radios.forEach(r => {
                            const val = (r.dataset.value || "").toLowerCase();
                            if (val === pair.answer.toLowerCase()) {
                                r.click();
                            }
                        });
                    }
                });
            });

            return;
        }

        // MCQ
        if (typeof ans.answer === "string") {
            const radios = block.querySelectorAll("div[role='radio']");
            radios.forEach(r => {
                if ((r.dataset.value || "").toLowerCase() === ans.answer.toLowerCase()) {
                    r.click();
                }
            });
        }

        // TEXT
        const input = block.querySelector("input[type=text]");
        if (input) input.value = ans.answer;

        const textarea = block.querySelector("textarea");
        if (textarea) textarea.value = ans.answer;
    });
}

// ---------------------------------------------------------
// Click NEXT button
// ---------------------------------------------------------
function clickNextButton() {
    const spans = document.querySelectorAll('div[role="button"] span');

    for (let s of spans) {
        const t = s.innerText.trim().toLowerCase();
        if (["next", "continue", "proceed"].includes(t)) {
            console.log("AutoPilotX: Clicking NEXT");
            s.parentElement.click();
            return true;
        }
    }

    console.log("AutoPilotX: No NEXT → End of form");
    autopilotRunning = false;
    chrome.storage.local.set({ autopilotRunning: false });
    return false;
}

// ---------------------------------------------------------
// Mutation Observer for auto-paging
// ---------------------------------------------------------
let observerStarted = false;

function initAutoObserver() {
    if (observerStarted) return;
    observerStarted = true;

    console.log("AutoPilotX: MutationObserver Active.");

    const obs = new MutationObserver(() => {
        if (!autopilotRunning) return;
        console.log("AutoPilotX: Detected page change.");
        setTimeout(startAutofillAuto, 1200);
    });

    obs.observe(document.body, { childList: true, subtree: true });
}
