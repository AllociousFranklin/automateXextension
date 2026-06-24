# ✨ AutoPilotX

> **AI-Powered Agentic Form Filler** — The world's first agentic form filler that automates web forms, surveys, and job applications using local profile heuristics combined with remote LLM reasoning.

AutoPilotX is a privacy-first **Google Chrome Extension (Manifest V3)** that seamlessly reads forms, selects relevant choices, fills input text fields, and navigates multi-step wizard processes automatically.

---

## 🚀 Key Features

* **⚡ Hybrid Solving Mode (Free & Fast)**: AutoPilotX is built to protect your wallet and your privacy. It first checks your saved **Quick Profile** (Name, Email, Phone, LinkedIn, GitHub, etc.) to solve matching questions locally on your machine instantly—saving LLM latency and API costs.
* **🧠 Agentic Remote Solver**: For complex or highly contextual questions, AutoPilotX harnesses a remote **Gemini API** backend to analyze questions against your uploaded **Resume/Bio/Job History Persona**.
* **📝 Specialized Google Forms Strategy**: Fully optimized for `docs.google.com/forms`. Recognizes complex layouts, including multi-select grids, radio groups, and custom dropdown menus.
* **🌐 Universal Standard Form Strategy**: Fallback engine that uses advanced DOM traversal and concept extraction to handle standard inputs, ARIA role-based groups, comboboxes, checkboxes, and quiz button groups.
* **🔄 Dynamic Mutation Monitoring**: Utilizes a `MutationObserver` to automatically auto-fill new fields as they appear or after transitioning to a new step.
* **🛡️ Smart Safety Loops**: Implements request cooldown timers (`2.5s`) and serialized page signature verification to eliminate infinite API call loops on dynamic pages.

---

## 🛠️ How It Works

AutoPilotX coordinates actions between your browser's DOM, local extension storage, and the Gemini API backend:

```mermaid
graph TD
    User([User Form Page]) --> Content[content.js]
    Content --> Setup{Strategy Applicable?}
    Setup -- docs.google.com --> GStrat[GoogleFormStrategy.js]
    Setup -- Other websites --> SStrat[StandardFormStrategy.js]
    
    GStrat & SStrat --> Extract[Extract Questions & Options]
    Extract --> HybridSolve{1. Check Quick Profile}
    
    HybridSolve -- Matches Local Info --> LocalFill[Fill Instantly]
    HybridSolve -- Needs Logic/Persona --> RemoteSolve[2. Fetch from Gemini API]
    
    RemoteSolve --> Merge[Merge Answers]
    LocalFill --> Merge
    
    Merge --> FillDOM[Simulate DOM Inputs & Click Events]
    FillDOM --> Next{Auto-Navigate?}
    Next -- Yes --> ClickNext[Click Next / Submit]
    ClickNext --> User
```

---

## 📂 Project Structure

```bash
├── manifest.json              # Extension Manifest V3 metadata & permissions
├── background.js              # Service Worker for cross-iframe message broadcasting
├── content.js                 # Orchestration script & hybrid solving controller
├── popup.html / popup.js      # Configuration UI (API keys, Quick Profile, Persona)
├── welcome.html / welcome.js  # Onboarding walkthrough for newly installed users
└── strategies/
    ├── BaseStrategy.js        # Base interface specifying strategy methods
    ├── GoogleFormStrategy.js  # Google Forms specialized selector & fill algorithms
    └── StandardFormStrategy.js# General web page parser (ARIA, dropdowns, inputs)
```

---

## ⚙️ Installation & Setup

### 1. Install the Extension
1. Clone this repository to your local machine:
   ```bash
   git clone https://github.com/AllociousFranklin/automateXextension.git
   ```
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** (toggle in the top-right corner).
4. Click **Load unpacked** and select the root directory of this project.

### 2. Connect Your Gemini API Key
Upon installation, the welcome page will open automatically:
1. Go to [Google AI Studio](https://aistudio.google.com/app/apikey) and click **Create API Key** (free of charge).
2. Paste the API key into the onboarding setup screen or the extension popup.
3. Save your settings.

### 3. Build Your Persona & Quick Profile
1. Click the AutoPilotX extension icon in your toolbar to open the settings popup.
2. Fill out your **Quick Profile** (used to instantly solve standard inputs like full name, email, social links).
3. Paste your resume, job history, or bios into the **Persona (The Brain)** text area.
4. Click **Save Settings**.

---

## 🎯 Usage

1. Navigate to any web form or survey (e.g., [Google Forms Demo](https://forms.gle/DDUC96SVMX88cweK7)).
2. Open the extension popup and click **Trigger Auto-Fill (Manual)**.
3. Watch the assistant dynamically analyze, fill out, and progress through multi-step form screens!
