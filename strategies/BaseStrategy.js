class BaseStrategy {
    constructor() {
        this.name = "BaseStrategy";
    }

    /**
     * Checks if this strategy should handle the current page.
     * @returns {boolean}
     */
    isApplicable() {
        return false;
    }

    /**
     * Extracts questions from the DOM.
     * Must return an array of objects: { id, question, type, options, rows }
     * @returns {Array}
     */
    extractQuestions() {
        return [];
    }

    /**
     * Fills the form with the provided answers.
     * @param {Array} answers 
     */
    fillForm(answers) {
        console.log("fillForm not implemented");
    }

    /**
     * Attributes "Next" or "Submit" button click.
     * @returns {boolean} true if clicked, false if finished/no button
     */
    clickNextButton() {
        return false;
    }

    /**
     * Optional: Check if page has changed (for observer).
     * @param {string} oldSignature 
     * @returns {boolean}
     */
    hasPageChanged(oldSignature) {
        return document.body.innerText.slice(0, 400) !== oldSignature;
    }
}
