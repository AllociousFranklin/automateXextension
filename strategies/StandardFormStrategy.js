class StandardFormStrategy extends BaseStrategy {
    constructor() {
        super();
        this.name = "StandardFormStrategy";
        this.elementMap = {}; // Maps ID (int) -> DOM Element
    }

    isApplicable() {
        // Fallback strategy: Applies if any input fields OR ARIA form roles exist
        // Also apply if IFRAMES exist (as the form might be inside one, and we want to inject there too)
        if (document.querySelector("iframe")) return true;

        return document.querySelectorAll("input, textarea, select, button, [role='radiogroup'], [role='listbox'], [role='checkbox'], [role='radio']").length > 0;
    }

    extractQuestions() {
        this.elementMap = {}; // Reset map
        const items = [];
        let idCounter = 0;

        // 1. Process RADIO Groups (Standard & ARIA)
        const radioGroups = {}; // name -> { label, options: [ {val, element} ] }

        // A. Standard Radios
        document.querySelectorAll("input[type='radio']").forEach(el => {
            if (!this._isVisible(el)) return;
            const name = el.name;
            if (!name) return;

            if (!radioGroups[name]) {
                const groupLabel = this._findLabelForGroup(el);
                radioGroups[name] = { label: groupLabel, options: [], type: 'standard' };
            }

            const label = this._findLabelForElement(el) || el.value;
            radioGroups[name].options.push({ val: label, element: el });
        });

        // B. ARIA Radios (e.g. Typeform)
        document.querySelectorAll("[role='radiogroup']").forEach(group => {
            if (!this._isVisible(group)) return;
            // Use ID or randomly generated key for grouping if name is missing
            const name = group.id || `aria_group_${idCounter++}`;

            // Try to find label for the group
            let groupLabel = group.getAttribute('aria-label') || "";
            if (!groupLabel) {
                // Look for aria-labelledby
                const labelledBy = group.getAttribute('aria-labelledby');
                if (labelledBy) groupLabel = document.getElementById(labelledBy)?.innerText || "";
            }
            // Fallback: Look for preceding heading or label
            if (!groupLabel) {
                const prev = group.previousElementSibling;
                if (prev && (prev.tagName.match(/^H\d/) || prev.tagName === 'LABEL' || prev.className.includes('label'))) {
                    groupLabel = prev.innerText;
                }
            }

            radioGroups[name] = { label: groupLabel || "Choose an option", options: [], type: 'aria' };

            const options = group.querySelectorAll("[role='radio']");
            options.forEach(opt => {
                const label = opt.getAttribute('aria-label') || opt.innerText || opt.dataset.value || "Option";
                radioGroups[name].options.push({ val: label, element: opt });
            });
        });

        // Convert Groups to Items

        // Convert Unified Groups to Items
        for (const [name, group] of Object.entries(radioGroups)) {
            if (group.options.length === 0) continue;

            const currentId = idCounter++;
            this.elementMap[currentId] = { type: 'radio_group', elements: group.options };  // elements is array of {val, element}

            items.push({
                id: currentId,
                question: group.label || "Choose an option",
                type: "mcq",
                options: group.options.map(o => o.val)
            });
        }

        // 1.5 Process CHECKBOX Groups (Classic "Select all that apply")
        const checkboxGroups = {}; // name -> { question, options: [] }

        document.querySelectorAll("input[type='checkbox']").forEach(el => {
            if (!this._isVisible(el)) return;
            // Checkboxes often share a name (skills[]) or are just distinct inputs
            const name = el.name || "checkbox_group_" + Math.floor(Math.random() * 100);

            if (!checkboxGroups[name]) {
                checkboxGroups[name] = {
                    question: this._findLabelForElement(el) || "Select options",
                    options: []
                };
            }
            const label = this._findLabelForElement(el) || el.value;
            checkboxGroups[name].options.push({ val: el.value, label: label, element: el });
        });

        for (const [name, group] of Object.entries(checkboxGroups)) {
            // Treat single checkbox as a boolean text question? Or mcq with 1 option?
            // Let's treat valid groups as "grid" (Multi-select) or just comma-separated text?
            // Simplest: Treat as individual "Yes/No" or if grouped, as a text question "Which of these...?"

            // For now, let's treat each checkbox as a separate "Yes/No" logic if isolated, 
            // but if they share a name, it's a "Select Multiple".
            // The backend schema supports 'rows' for grid, but not strictly 'multiselect'.
            // HACK: Send as "Text" question: "Select all that apply: [A, B, C]"

            if (group.options.length > 1) {
                const currentId = idCounter++;
                this.elementMap[currentId] = { type: 'checkbox_group', elements: group.options };

                items.push({
                    id: currentId,
                    question: `${group.question} (Options: ${group.options.map(o => o.label).join(", ")})`,
                    type: "text", // Expect backend to return "A, B"
                    options: null
                });
            } else {
                // Single checkbox (Terms of service, etc)
                const currentId = idCounter++;
                const elInfo = group.options[0]; // {val, label, element}
                this.elementMap[currentId] = { type: 'checkbox_single', element: elInfo.element };

                items.push({
                    id: currentId,
                    question: `Should I check this box? ${elInfo.label}`,
                    type: "mcq",
                    options: ["Yes", "No"]
                });
            }
        }

        // 2. Process Text Inputs & Textareas
        const textInputs = document.querySelectorAll("input[type='text'], input[type='email'], input[type='number'], textarea");

        let processedCount = 0;
        const MAX_INPUTS = 8; // Limit to avoid filling 50 hidden fields

        textInputs.forEach(el => {
            if (processedCount >= MAX_INPUTS) return; // Stop if we have enough
            if (!this._isVisible(el)) return;

            // STRICT FILTERING:
            // 1. Ignore inputs in Navigation/Header/Footer
            if (el.closest("nav, header, footer, .navbar, .header, .footer, .search, [role='search']")) {
                return;
            }

            // 2. Ignore Search Fields (Common source of hallucinations)
            const type = (el.getAttribute("type") || "").toLowerCase();
            const name = (el.getAttribute("name") || "").toLowerCase();
            const id = (el.getAttribute("id") || "").toLowerCase();
            const placeholder = (el.getAttribute("placeholder") || "").toLowerCase();
            const classList = (el.getAttribute("class") || "").toLowerCase();
            const ariaLabel = (el.getAttribute("aria-label") || "").toLowerCase();

            if (
                name.includes("search") ||
                id.includes("search") ||
                placeholder.includes("search") ||
                classList.includes("search") ||
                ariaLabel.includes("search") ||
                type === "search" ||
                type === "hidden"
            ) {
                return;
            }

            const currentId = idCounter++;
            const question = this._findLabelForElement(el) || el.placeholder || "";

            // 3. Skip inputs with NO question context (AI will hallucinate)
            if (!question || question.trim().length < 2) {
                return;
            }

            this.elementMap[currentId] = { type: 'text', element: el };
            processedCount++;

            items.push({
                id: currentId,
                question: question,
                type: "text",
                options: null
            });
        });

        // 3. Process Selects
        document.querySelectorAll("select").forEach(el => {
            if (!this._isVisible(el)) return;

            const currentId = idCounter++;
            const question = this._findLabelForElement(el) || "";
            const options = Array.from(el.options)
                .map(o => (o.text || o.value || "").trim())
                .filter(t => t.length > 0);
            console.log(`[AutoPilotX] Extracted Select Options for ID ${currentId}:`, options);

            this.elementMap[currentId] = { type: 'select', element: el };

            items.push({
                id: currentId,
                question: question,
                type: "mcq",
                options: options
            });
        });

        // 3.5 Process ARIA Listboxes (Custom Selects)
        document.querySelectorAll("[role='listbox']").forEach(el => {
            if (!this._isVisible(el)) return;

            // Avoid listboxes that are just part of a combobox complex for now, or treat them as selects
            const currentId = idCounter++;
            let question = el.getAttribute('aria-label') || "";
            if (!question) {
                const labelledBy = el.getAttribute('aria-labelledby');
                if (labelledBy) question = document.getElementById(labelledBy)?.innerText || "";
            }
            if (!question) {
                const prev = el.previousElementSibling;
                if (prev && prev.innerText.length < 100) question = prev.innerText; // weak fallback
            }

            const options = Array.from(el.querySelectorAll("[role='option']"))
                .map(o => (o.innerText || o.getAttribute('aria-label') || "").trim())
                .filter(t => t.length > 0);

            // If empty options, it might be dynamic/lazy. We still register it but might fail to extract options.
            // For universal, we just do best effort.

            this.elementMap[currentId] = { type: 'aria_select', element: el }; // Store container

            items.push({
                id: currentId,
                question: question || "Select an option",
                type: "mcq",
                options: options.length > 0 ? options : ["(Dynamic Options)"]
            });
        });



        // 4. Process BUTTON Groups (For modern quizzes using simple <button> for options)
        // Heuristic: Buttons that are siblings or share a small parent container
        const allButtons = Array.from(document.querySelectorAll("button, div[role='button']"));
        // Filter out obviously navigation buttons
        const potentialOptionButtons = allButtons.filter(b => {
            const txt = b.innerText.toLowerCase().trim();
            return this._isVisible(b) &&
                !txt.match(/^(next|back|submit|continue|search|menu|login|sign|close)$/);
        });

        if (potentialOptionButtons.length > 1) {
            // Group by parent
            const parentMap = new Map();
            potentialOptionButtons.forEach(btn => {
                let parent = btn.parentElement;
                if (!parentMap.has(parent)) parentMap.set(parent, []);
                parentMap.get(parent).push(btn);
            });

            for (const [parent, buttons] of parentMap.entries()) {
                // Valid group if > 1 button and parent isn't huge (like body)
                if (buttons.length < 2) continue;

                // Extract options
                const options = buttons.map(b => ({
                    val: b.innerText.trim(),
                    element: b
                })).filter(o => o.val.length > 0);

                if (options.length < 2) continue;

                const currentId = idCounter++;
                // Use our greedy label finder on the first button
                const question = this._findLabelForGroup(buttons[0]) || "Choose an option";

                this.elementMap[currentId] = { type: 'button_group', elements: options };

                items.push({
                    id: currentId,
                    question: question,
                    type: "mcq",
                    options: options.map(o => o.val)
                });
            }
        }

        return items;
    }

    fillForm(answers) {
        answers.forEach(ans => {
            const target = this.elementMap[ans.id];
            if (!target) return;

            console.log(`AutoPilotX [Standard]: Filling ID ${ans.id} with`, ans.answer);

            if (target.type === 'text') {
                target.element.focus();

                // Try simple value set first, but fallback to prototype setter for React
                const proto = Object.getPrototypeOf(target.element);
                const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;

                if (setter && setter !== target.element.value) {
                    setter.call(target.element, ans.answer);
                } else {
                    target.element.value = ans.answer;
                }

                target.element.dispatchEvent(new Event('input', { bubbles: true }));
                target.element.dispatchEvent(new Event('change', { bubbles: true }));
                target.element.blur();
                target.element.dispatchEvent(new Event('input', { bubbles: true }));
                target.element.dispatchEvent(new Event('change', { bubbles: true }));
                target.element.blur();
            }
            else if (target.type === 'button_group') {
                const safeAnswer = (ans.answer || "").toLowerCase().trim();
                const best = target.elements.find(o => o.val.toLowerCase().includes(safeAnswer));
                if (best) {
                    console.log("AutoPilotX [Standard]: Clicking button option", best.val);
                    best.element.click();
                } else {
                    // Fallback: Click first if confident?? No, safer to skip.
                    console.warn("AutoPilotX: Could not find button matching answer", ans.answer);
                }
            }
            else if (target.type === 'select') {
                if (!target.element.isConnected) {
                    console.warn(`[AutoPilotX] Element ID ${ans.id} is detached from DOM. React re-render?`);
                    // Attempt simple ID-based recovery
                    if (target.element.id) {
                        const fresh = document.getElementById(target.element.id);
                        if (fresh) target.element = fresh;
                    }
                }

                const options = Array.from(target.element.options);
                const safeAnswer = (ans.answer || "").toLowerCase().trim();
                let bestMatchIndex = -1;

                // 1. Exact Match (Text or Value)
                bestMatchIndex = options.findIndex(o =>
                    o.text.toLowerCase().trim() === safeAnswer ||
                    o.value.toLowerCase().trim() === safeAnswer
                );

                // 2. Fuzzy Match (Contains)
                if (bestMatchIndex === -1) {
                    bestMatchIndex = options.findIndex(o =>
                        o.text.toLowerCase().includes(safeAnswer) ||
                        safeAnswer.includes(o.text.toLowerCase())
                    );
                }

                if (bestMatchIndex !== -1) {
                    const newValue = options[bestMatchIndex].value;
                    console.log(`[AutoPilotX] Selecting index ${bestMatchIndex} (Val: ${newValue}) for ID ${ans.id}`);

                    target.element.focus();

                    // React Hack: Call native setter to bypass synthetic event tracking
                    const proto = window.HTMLSelectElement.prototype;
                    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;

                    if (setter) {
                        setter.call(target.element, newValue);
                    } else {
                        target.element.value = newValue;
                    }

                    // Dispatch sequence
                    target.element.dispatchEvent(new Event('input', { bubbles: true }));
                    target.element.dispatchEvent(new Event('change', { bubbles: true }));
                    target.element.dispatchEvent(new Event('blur', { bubbles: true }));
                } else {
                    console.warn(`[AutoPilotX] No dropdown match for: "${ans.answer}"`);
                }
            }
            else if (target.type === 'radio_group') {
                // target.elements is [{val, label, element}]
                // ans.answer is the text of the option chosen

                const match = target.elements.find(opt => {
                    const v = (opt.val || "").toLowerCase();
                    const l = (opt.label || "").toLowerCase();
                    const a = (ans.answer || "").toLowerCase();
                    return l === a || v === a || l.includes(a) || v.includes(a);
                });

                if (match) {
                    match.element.click();
                } else {
                    console.warn(`No match found for radio answer: ${ans.answer}`);
                }
            }
            else if (target.type === 'checkbox_single') {
                if (ans.answer.toLowerCase().includes("yes")) {
                    if (!target.element.checked) target.element.click();
                } else {
                    if (target.element.checked) target.element.click();
                }
            }
            else if (target.type === 'checkbox_group') {
                // ans.answer might be "Python, Javascript"
                const separateAnswers = ans.answer.split(',').map(s => s.trim().toLowerCase());

                target.elements.forEach(opt => {
                    // Logic: If user wants it check it; if not, uncheck? 
                    // Or just check required ones. Usually "select all that apply" means verify state.
                    const isWanted = separateAnswers.includes(opt.label.toLowerCase());
                    const isChecked = opt.element.checked; // For standard

                    if (isWanted && !isChecked) {
                        opt.element.click();
                    } else if (!isWanted && isChecked) {
                        opt.element.click();
                    }
                });
            }
            else if (target.type === 'aria_select') {
                const listbox = target.element;
                const safeAnswer = (ans.answer || "").toLowerCase().trim();

                // 1. Try to find the option directly (if visible/rendered)
                let options = Array.from(listbox.querySelectorAll("[role='option']"));

                // 2. If no options found, try clicking the listbox first (lazy load)
                if (options.length === 0) {
                    listbox.click();
                    // We can't await here easily as fillForm isn't async always, but let's try assuming options might exist or appear.
                    // Ideally we'd await.
                }

                // Re-query just in case
                options = Array.from(listbox.querySelectorAll("[role='option']"));

                const match = options.find(o => {
                    const t = (o.innerText || o.getAttribute('aria-label') || "").toLowerCase();
                    return t.includes(safeAnswer) || safeAnswer.includes(t);
                });

                if (match) {
                    console.log(`AutoPilotX [Standard]: Clicking ARIA Option: "${match.innerText}"`);
                    match.click();
                    // Dispatch distinct click for robust frameworks
                    match.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
                    match.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
                } else {
                    console.warn(`[AutoPilotX] No ARIA Listbox match for: "${ans.answer}"`);
                    // Fallback: Try clicking valid buttons inside if options failed
                    const btns = listbox.querySelectorAll("button, div[role='button']");
                    const btnMatch = Array.from(btns).find(b => b.innerText.toLowerCase().includes(safeAnswer));
                    if (btnMatch) btnMatch.click();
                }
            }
        });
    }

    clickNextButton() {
        // Standard forms usually have <button type="submit"> or <input type="submit">
        // Or buttons with "Next", "Continue"
        const buttons = document.querySelectorAll("button, input[type='submit'], input[type='button']");

        for (const btn of buttons) {
            const text = (btn.innerText || btn.value || "").toLowerCase();
            if (["next", "continue", "submit", "proceed"].some(k => text.includes(k))) {
                if (this._isVisible(btn) && !btn.disabled) {
                    console.log("AutoPilotX [Standard]: Clicking button", text);
                    btn.click();
                    return true;
                }
            }
        }
        return false;
    }

    // --- Helpers ---

    _isVisible(el) {
        return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    }

    _findLabelForElement(el) {
        // 1. Explicit <label for="id">
        if (el.id) {
            const label = document.querySelector(`label[for='${el.id}']`);
            if (label) return label.innerText.trim();
        }

        // 2. Implicit <label><input></label>
        const parentLabel = el.closest("label");
        if (parentLabel) {
            const clone = parentLabel.cloneNode(true);
            const inputInClone = clone.querySelector("input, select, textarea");
            if (inputInClone) inputInClone.remove();
            return clone.innerText.trim();
        }

        // 3. ARIA Label
        if (el.getAttribute('aria-label')) return el.getAttribute('aria-label');
        if (el.getAttribute('aria-labelledby')) {
            const id = el.getAttribute('aria-labelledby');
            const labelEl = document.getElementById(id);
            if (labelEl) return labelEl.innerText.trim();
        }

        // 4. Preceding Sibling (heuristic) e.g. <span>Email:</span> <input>
        let prev = el.previousElementSibling;
        if (prev) {
            if (prev.tagName === 'LABEL' || prev.classList.contains('label') || prev.innerText.trim().endsWith(':')) {
                return prev.innerText.trim();
            }
        }

        // 5. Placeholder
        if (el.placeholder) return el.placeholder;

        return null;
    }

    _findLabelForGroup(el) {
        // GREEDY UNIVERSAL APPROACH:
        // 1. Walk up to the first "Cluster Container"
        // A cluster is a parent that likely holds the question and options.
        // We look for block-level elements.

        let parent = el.parentElement;
        const blockTags = ['DIV', 'FIELDSET', 'SECTION', 'FORM', 'LI', 'TR'];
        let bestContainer = null;

        // Walk up max 5 levels to find a container that has SOME text not belonging to inputs
        for (let i = 0; i < 5; i++) {
            if (!parent || parent === document.body) break;

            // Check if this parent has significant text content (excluding the options themselves)
            // This is a rough heuristic: Text length > 20 chars usually means a question description exists.
            const text = parent.innerText.trim();
            if (text.length > 20 && blockTags.includes(parent.tagName)) {
                bestContainer = parent;
                // Don't break immediately, maybe a higher parent is the better wrapper (e.g. Moodle card)
                // But usually the closest robust wrapper is best. 
                // Let's perform a check: if this parent contains OTHER radio buttons of a DIFFERENT group, stop.
                // If it only contains MY group (or part of it), it's good.

                const radiosInParent = parent.querySelectorAll("input[type='radio']");
                const distinctNames = new Set(Array.from(radiosInParent).map(r => r.name));

                if (distinctNames.size > 1) {
                    // This parent wraps multiple questions. The PREVIOUS (child) was better.
                    // But if bestContainer was just set, we might have overshot. 
                    // Actually, if we hit a multi-question container, we should backtrack.
                    break;
                }
            }
            parent = parent.parentElement;
        }

        if (bestContainer) {
            // Found a container. Now "Subtract" the text of the options to leave just the Question.
            // This is "Concept Extraction".
            let fullText = bestContainer.innerText;

            // ALSO EXTRACT IMAGES (Important for image-based questions)
            const images = bestContainer.querySelectorAll("img");
            images.forEach(img => {
                const alt = img.getAttribute("alt");
                const src = img.getAttribute("src");

                // If the image is significant (not a tiny icon)
                if (img.width > 30 || img.height > 30 || !img.width) {
                    if (alt && alt.length > 2) {
                        fullText += ` [Image: ${alt}]`;
                    } else if (src) {
                        // Just a marker that an image exists, AI might infer context if text is missing
                        fullText += ` [Image URL: ${src}]`;
                    }
                }
            });

            // We can simple return the full container text. 
            // The AI is smart enough to extract the question from "Question 1: What is...? a. 1 b. 2".
            // It actually helps the AI to see the whole block.

            // Cleanup: remove huge whitespace
            fullText = fullText.replace(/\s\s+/g, ' ').trim();
            // Optional: Limit length to avoid sending entire page
            return fullText.substring(0, 800);
        }

        // Fallback: Just return previous sibling text if standard fail
        const prev = el.closest('div, p')?.previousElementSibling;
        if (prev) return prev.innerText.trim();

        return "";
    }
}
