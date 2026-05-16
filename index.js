'use strict';

const { extractPages } = require('./lib/extract');
const {
    calcStats,
    compactLines,
    removeRepetitive,
    detectTOC,
    detectHeaders,
    detectListItems,
    gatherBlocks,
    detectListLevels,
    toMarkdown,
} = require('./lib/transform');

/**
 * Convert a PDF file to Markdown.
 *
 * @param {string} filePath - Path to the source PDF.
 * @returns {Promise<string>} Markdown string.
 */
async function pdfToMarkdown(filePath) {
    const { rawPages, fontMap } = await extractPages(filePath);

    let state = { pages: rawPages, globals: {} };

    for (const step of [
        s => calcStats(s, fontMap),
        compactLines,
        removeRepetitive,
        detectTOC,
        detectHeaders,
        detectListItems,
        gatherBlocks,
        detectListLevels,
        toMarkdown,
    ]) {
        state = step(state);
    }

    return state.pages
        .map(p => (p.md || '').trimEnd())
        .filter(Boolean)
        .join('\n\n')
        .replace(/\n{3,}/g, '\n\n') + '\n';
}

module.exports = { pdfToMarkdown };
