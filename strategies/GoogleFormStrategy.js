class GoogleFormStrategy extends BaseStrategy {
    constructor() {
        super();
        this.name = "GoogleFormStrategy";
    }

    isApplicable() {
        return window.location.hostname.includes("docs.google.com");
    }

    extractQuestions() {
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
                    // Robust extraction: Check data-value OR aria-label OR innerText
                    const val = r.dataset.value || r.getAttribute("aria-label") || r.innerText.trim();
                    if (val && val.toLowerCase() !== "choose") opts.push(val);
                });

                console.log(`[GoogleFormStrategy] Extracted Options for "${question}":`, opts);

                items.push({
                    id: id++,
                    question,
                    type: "mcq",
                    options: opts
                });
                return;
            }

            // CHECK FOR DROPDOWNS (Google Forms uses custom divs matching .MocG8c)
            const dropdownOptions = block.querySelectorAll(".MocG8c");
            if (dropdownOptions.length > 0) {
                const opts = [];
                dropdownOptions.forEach(d => {
                    const val = d.dataset.value || d.innerText.trim();
                    // Strip non-alpha chars to catch "Choose " or invisible spaces
                    const simpleVal = val.replace(/[^a-zA-Z]/g, "").toLowerCase();

                    if (val && simpleVal !== "choose") opts.push(val);
                });

                console.log(`[GoogleFormStrategy] Extracted Dropdown Options for "${question}":`, opts);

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

    async fillForm(answers) {
        const blocks = document.querySelectorAll(".Qr7Oae");

        const gridMap = {};
        answers.forEach(a => {
            if (a.row) {
                if (!gridMap[a.id]) gridMap[a.id] = [];
                gridMap[a.id].push(a);
            }
        });

        for (const ans of answers) {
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

            // DROPDOWNS & RADIOS
            if (typeof ans.answer === "string") {
                // 1. Try finding a direct radio match
                let matchFound = false;
                const radios = block.querySelectorAll("div[role='radio'], div[role='checkbox']");
                radios.forEach(r => {
                    const val = r.dataset.value || r.getAttribute("aria-label") || r.innerText;
                    if (val && val.trim().toLowerCase() === ans.answer.toLowerCase()) {
                        r.click();
                        matchFound = true;
                    }
                });

                if (matchFound) {
                    await new Promise(r => setTimeout(r, 50));
                    continue;
                }

                // 2. Try Dropdown Logic
                // Try multiple potential triggers for the dropdown
                const listbox = block.querySelector("div[role='listbox'], div[role='combobox'], .MocG8c.LMgvRb, .quantumWizMenuPaperselectOptionList");

                if (listbox) {
                    const ansVal = ans.answer.trim().toLowerCase();

                    // Define the Runner Function (User's Exact Magic Formula)
                    const runScript = async () => {
                        // 1. Open
                        listbox.click();
                        await new Promise(r => setTimeout(r, 600));

                        // 2. Find
                        const allOptions = Array.from(document.querySelectorAll('[role="option"]'));
                        const target = allOptions.find(opt => {
                            const t = (opt.innerText || opt.dataset.value || "").toLowerCase();
                            return t.trim() && (t.includes(ansVal) || ansVal.includes(t));
                        });

                        if (target && target.innerText.toLowerCase().trim() !== "choose") {
                            console.log("AutoPilotX [Google]: 🎯 Target Found:", target.innerText.split('\n')[0]);
                            matchFound = true;

                            const rect = target.getBoundingClientRect();
                            const eventDetails = {
                                bubbles: true,
                                cancelable: true,
                                view: window,
                                clientX: rect.left + rect.width / 2,
                                clientY: rect.top + rect.height / 2,
                                buttons: 1
                            };

                            target.dispatchEvent(new MouseEvent('mousedown', eventDetails));
                            target.dispatchEvent(new MouseEvent('mouseup', eventDetails));
                            target.click();

                            await new Promise(r => setTimeout(r, 300));
                            document.body.click();
                        }
                    };

                    // Execute Double Run Pattern
                    console.log("AutoPilotX: Run 1 (Init)...");
                    await runScript();

                    await new Promise(r => setTimeout(r, 500));

                    console.log("AutoPilotX: Run 2 (Lock)...");
                    await runScript();

                    continue;


                }
            }

            // TEXT
            const input = block.querySelector("input[type=text], input[type=email], input[type=url]");
            if (input) {
                this._simulateInput(input, ans.answer);
                await new Promise(r => setTimeout(r, 100));
            }

            const textarea = block.querySelector("textarea");
            if (textarea) {
                this._simulateInput(textarea, ans.answer);
                await new Promise(r => setTimeout(r, 100));
            }
        }
    }

    _simulateInput(element, value) {
        // 1. Focus & Click
        element.focus();
        element.click();

        // 2. Set Value (Framework Hack)
        const proto = Object.getPrototypeOf(element);
        const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;

        if (setter) {
            setter.call(element, value);
        } else {
            element.value = value;
        }

        // 3. Dispatch Events (Robust)
        // Google Forms listens for 'input' with composed: true
        element.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        element.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
        element.dispatchEvent(new Event('blur', { bubbles: true }));
    }

    clickNextButton() {
        // User's exact logic: Find button with "Next" match
        const nextBtn = Array.from(document.querySelectorAll('[role="button"]'))
            .find(b => b.innerText && (b.innerText.includes('Next') || b.innerText.includes('Submit')));

        if (nextBtn) {
            console.log("AutoPilotX [Google]: ➡️ Clicking Next/Submit now!");
            nextBtn.click();
            return true;
        }
        return false;
    }

    _isVisible(el) {
        return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    }
}
