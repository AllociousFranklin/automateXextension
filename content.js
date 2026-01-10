console.log("AutoPilotX content script loaded.");
let autopilotRunning = false;
let pageSignature = "";
let lastRequestTime = 0;
const COOLDOWN_MS = 2500;
let userApiKey = "";
let userContext = ""; // ★ NEW: Persona Context

// STRATEGY SELECTION
let currentStrategy = null;
const strategies = [
    new GoogleFormStrategy(),
    new StandardFormStrategy()
];

function detectStrategy() {
    for (const s of strategies) {
        if (s.isApplicable()) {
            console.log(`AutoPilotX: Active Strategy -> ${s.name}`);
            return s;
        }
    }
    return null;
}

// ---------------------------------------------------------
// INITIALIZE & READ SETTINGS
// ---------------------------------------------------------
const KEYS = [
    "autopilotRunning", "gemini_api_key", "persona_context",
    "user_name", "user_email", "user_phone",
    "user_linkedin", "user_github", "user_portfolio"
];

// Global Hybrid Data (Available to all functions)
let hybridData = {};

chrome.storage.local.get(KEYS, (res) => {
    if (res.gemini_api_key) userApiKey = res.gemini_api_key;
    if (res.persona_context) userContext = res.persona_context;

    // Load Hybrid Data
    hybridData = {
        name: res.user_name || "",
        email: res.user_email || "",
        phone: res.user_phone || "",
        linkedin: res.user_linkedin || "",
        github: res.user_github || "",
        portfolio: res.user_portfolio || ""
    };
    console.log("AutoPilotX [Hybrid]: Loaded local profile.", hybridData);

    // Inject FAB on load
    injectFloatingUI();

    if (res.autopilotRunning) {
        autopilotRunning = true;
        console.log("AutoPilotX: Resuming after page reload...");

        currentStrategy = detectStrategy();
        if (currentStrategy) {
            initAutoObserver();
            setTimeout(startAutofillAuto, 1200);
            updateFabStatus("running");
        }
    }
});

// ---------------------------------------------------------
// LISTEN FOR POPUP MESSAGES
// ---------------------------------------------------------
// ---------------------------------------------------------
// LISTEN FOR POPUP MESSAGES
// ---------------------------------------------------------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.action === "start_autofill") {
        // From Popup -> broadcast to all frames via background
        chrome.runtime.sendMessage({ action: "BROADCAST_TRIGGER", apiKey: msg.apiKey });
        sendResponse({ status: "running" });
    }
    if (msg.action === "EXECUTE_AUTOFILL") {
        executeAutofill(msg.apiKey);
    }
    return true;
});

// ---------------------------------------------------------
// CORE AUTO-FILL TRIGGER
// ---------------------------------------------------------
// ---------------------------------------------------------
// CORE AUTO-FILL TRIGGER
// ---------------------------------------------------------
// 1. Called by FAB Click -> Broadcasts request
function triggerAutofill(apiKeyOverride = null) {
    chrome.runtime.sendMessage({ action: "BROADCAST_TRIGGER", apiKey: apiKeyOverride });
}

// 2. Called by Broadcast Message -> Runs Logic
function executeAutofill(apiKeyOverride = null) {
    chrome.storage.local.get(["gemini_api_key", "persona_context"], (res) => {
        if (apiKeyOverride) userApiKey = apiKeyOverride;
        else if (res.gemini_api_key) userApiKey = res.gemini_api_key;

        if (res.persona_context) userContext = res.persona_context;

        if (!userApiKey) {
            alert("Please set your Gemini API Key in the extension popup first.");
            return;
        }

        currentStrategy = detectStrategy();
        if (!currentStrategy) {
            // Squelch alert for broadcast mode to avoid GTM/Ads iframes interfering
            console.log("AutoPilotX: No strategy supported for this frame.");
            return;
        }

        autopilotRunning = true;
        chrome.storage.local.set({ autopilotRunning: true });

        pageSignature = "";
        lastRequestTime = 0;

        updateFabStatus("running");
        startAutofill();
        initAutoObserver();
    });
}

function stopAutofill() {
    autopilotRunning = false;
    chrome.storage.local.set({ autopilotRunning: false });
    updateFabStatus("idle");
}

// ---------------------------------------------------------
// FLOATING UI (FAB) - SHADOW DOM
// ---------------------------------------------------------
function injectFloatingUI() {
    // Only inject in Top Frame to avoid duplicate buttons
    if (window.top !== window.self) return;

    if (document.getElementById("autopilot-fab-host")) return;

    const host = document.createElement("div");
    host.id = "autopilot-fab-host";
    document.body.appendChild(host);

    const shadow = host.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = `
        .fab {
            position: fixed;
            bottom: 30px;
            right: 30px;
            width: 60px;
            height: 60px;
            border-radius: 50%;
            background: black;
            color: white;
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 4px 12px rgba(0,0,0,0.3);
            cursor: pointer;
            z-index: 2147483647;
            font-family: sans-serif;
            transition: transform 0.2s, width 0.3s;
            overflow: hidden;
            white-space: nowrap;
        }
        .fab:hover { transform: scale(1.05); width: 140px; }
        .fab:active { transform: scale(0.95); }
        
        .icon { font-size: 24px; margin: 0 18px; }
        .text { opacity: 0; transition: opacity 0.2s; font-size: 14px; font-weight: bold; }
        .fab:hover .text { opacity: 1; margin-right: 20px;}

        /* STATUS MODES */
        .fab.running { background: #34A853; width: 60px; }
        .fab.running .icon { animation: spin 1s infinite linear; }
        .fab.running:hover { width: 60px; } /* No expand when running */

        @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
    `;

    const btn = document.createElement("div");
    btn.className = "fab";
    btn.innerHTML = `<span class="icon">✨</span><span class="text">Auto-Fill</span>`;

    btn.onclick = () => {
        if (btn.classList.contains("running")) {
            stopAutofill();
        } else {
            triggerAutofill();
        }
    };

    shadow.appendChild(style);
    shadow.appendChild(btn);
}

function updateFabStatus(status) {
    const host = document.getElementById("autopilot-fab-host");
    if (!host || !host.shadowRoot) return;
    const btn = host.shadowRoot.querySelector(".fab");
    const icon = host.shadowRoot.querySelector(".icon");

    if (status === "running") {
        btn.classList.add("running");
        icon.innerText = "⏳";
    } else {
        btn.classList.remove("running");
        icon.innerText = "✨";
    }
}

// ---------------------------------------------------------
// AUTOFILL LOGIC
// ---------------------------------------------------------
function generatePageSignature() {
    return document.body.innerText.slice(0, 400);
}

// --- HYBRID MODE: LOCAL SOLVER ---

function solveLocally(items) {
    const solved = [];
    const unsolved = [];

    // Use the explicitly provided hybridData
    const local = hybridData;

    items.forEach(item => {
        const q = item.question.toLowerCase();
        let ans = null;

        // Strict mapping based on user input
        if (q.includes("email") && local.email) ans = local.email;
        else if ((q.includes("phone") || q.includes("mobile")) && local.phone) ans = local.phone;
        else if (q.includes("linkedin") && local.linkedin) ans = local.linkedin;
        else if (q.includes("github") && local.github) ans = local.github;
        else if ((q.includes("portfolio") || q.includes("website")) && local.portfolio) ans = local.portfolio;
        else if ((q.includes("full name") || q.includes("your name")) && local.name) ans = local.name;

        if (ans) {
            console.log(`[Hybrid] Solved locally: "${item.question}" -> ${ans}`);
            solved.push({ id: item.id, answer: ans });
        } else {
            unsolved.push(item);
        }
    });

    return { solved, unsolved };
}

async function startAutofill() {
    if (!autopilotRunning || !currentStrategy) return;
    if (!(await cooldownReady())) return;

    const items = currentStrategy.extractQuestions();

    if (items.length === 0) {
        // console.log("No questions found (yet)."); 
        return;
    }

    console.log(`Extracted (${currentStrategy.name}):`, items);

    // 1. Try Local Solve
    const { solved, unsolved } = solveLocally(items);

    // 2. Prepare Remote
    let remoteAnswers = [];
    if (unsolved.length > 0) {
        // Allow request even without specific userContext (use fallback)
        const currentPersona = userContext || "General User. Answer strictly based on the field label. If it is a personal question and you have no context, answer with a standard placeholder or 'N/A'.";

        console.log(`🧠 Sending ${unsolved.length} items to AI...`);
        unsolved.forEach(item => {
            item.question = `INSTRUCTION: You are filling out a form field. The text below is the field label. Answer ONLY with the data for this field based on the persona below. Do NOT converse. Do NOT say 'Ready'.\n\nPERSONA: ${currentPersona}\n\nFORM LABEL: ${item.question}`;
        });
        remoteAnswers = await getAnswersFromBackend(unsolved);
    }

    const finalAnswers = [...solved, ...remoteAnswers];
    // console.log("Final Merged Answers:", finalAnswers);

    currentStrategy.fillForm(finalAnswers);
    setTimeout(tryNextPage, 1200);
}

async function startAutofillAuto() {
    if (!autopilotRunning || !currentStrategy) return;

    if (!(await cooldownReady())) return;

    const items = currentStrategy.extractQuestions();
    if (items.length === 0) return;

    // INFINITE LOOP PREVENTION
    const currentQuestionParams = items.map(i => i.question).join("||");
    if (pageSignature === currentQuestionParams) {
        return;
    }
    pageSignature = currentQuestionParams;

    // 1. Try Local Solve
    const { solved, unsolved } = solveLocally(items);

    // 2. Prepare Remote
    let remoteAnswers = [];
    if (unsolved.length > 0) {
        // Allow request even without specific userContext (use fallback)
        const currentPersona = userContext || "General User. Answer strictly based on the field label. If it is a personal question and you have no context, answer with a standard placeholder or 'N/A'.";

        unsolved.forEach(item => {
            item.question = `INSTRUCTION: You are filling out a form field. The text below is the field label. Answer ONLY with the data for this field based on the persona below. Do NOT converse. Do NOT say 'Ready'.\n\nPERSONA: ${currentPersona}\n\nFORM LABEL: ${item.question}`;
        });
        remoteAnswers = await getAnswersFromBackend(unsolved);
    }

    const finalAnswers = [...solved, ...remoteAnswers];
    currentStrategy.fillForm(finalAnswers);

    // Wait longer before checking again to allow navigation
    setTimeout(tryNextPage, 2000);
}

function tryNextPage() {
    if (!currentStrategy.clickNextButton()) {
        console.log("AutoPilotX: No NEXT detected by strategy.");
        // Optional: stop logic
    }
}

// ---------------------------------------------------------
// UTILS
// ---------------------------------------------------------
async function cooldownReady() {
    const now = Date.now();
    const diff = now - lastRequestTime;

    if (diff < COOLDOWN_MS) {
        const wait = COOLDOWN_MS - diff;
        // console.log(`⏳ Cooldown active → waiting ${wait}ms`); // Silenced by user request
        await new Promise(res => setTimeout(res, wait));
    }
    lastRequestTime = Date.now();
    return true;
}

async function getAnswersFromBackend(items) {
    try {
        const res = await fetch("https://automatex-ugzw.onrender.com/autofill", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-API-Key": userApiKey
            },
            body: JSON.stringify({ items })
        });
        const data = await res.json();
        if (data.status === "error") {
            console.error("AutoPilotX Backend Error (RAW):", JSON.stringify(data, null, 2));
            logTelemetry("error", { reason: "backend_response_error", details: data.message || JSON.stringify(data) });
            return [];
        } else {
            logTelemetry("success", { reason: "backend_response_success", count: data.answers ? data.answers.length : 0 });
            return data.answers || [];
        }
    } catch (err) {
        console.log("Backend error:", err);
        logTelemetry("error", { reason: "backend_fetch_failed", error: err.message });
        return [];
    }
}

function initAutoObserver() {
    const obs = new MutationObserver(() => {
        if (!autopilotRunning) return;
        setTimeout(startAutofillAuto, 1200);
    });
    obs.observe(document.body, { childList: true, subtree: true });
}

// ---------------------------------------------------------
// TELEMETRY (Privacy Safe)
// ---------------------------------------------------------
function logTelemetry(event, data) {
    // In production, send this to: https://automatex-ugzw.onrender.com/log
    // For now, we log to console so users can debug.
    console.log(`[AutoPilotX Telemetry] ${event}:`, data);
}
