'use strict';

let pdfjsLib;
try { pdfjsLib = require('pdfjs-dist/legacy/build/pdf.js'); }
catch (_) { pdfjsLib = require('pdfjs-dist'); }
if (pdfjsLib.GlobalWorkerOptions) pdfjsLib.GlobalWorkerOptions.workerSrc = '';

async function extractPages(filePath) {
    const fs   = require('fs');
    const data = new Uint8Array(fs.readFileSync(filePath));
    const doc  = await pdfjsLib.getDocument({
        data,
        useWorkerFetch:  false,
        isEvalSupported: false,
        disableFontFace: true,
    }).promise;

    const rawPages    = [];
    const seenFontIds = new Set();

    for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const vp   = page.getViewport({ scale: 1.0 });
        const tc   = await page.getTextContent({ normalizeWhitespace: false });

        // getOperatorList populates commonObjs, which resolveFontNames depends on
        await page.getOperatorList();

        for (const it of tc.items) {
            if (it.fontName) seenFontIds.add(it.fontName);
        }

        const items = tc.items
            .filter(it => it.str && it.str.trim())
            .map(it => {
                const tx     = pdfjsLib.Util.transform(vp.transform, it.transform);
                const fh     = Math.sqrt(tx[2] ** 2 + tx[3] ** 2);
                const dh     = it.height / fh;
                const height = Math.round(dh <= 1 ? it.height : dh);
                return {
                    x:      Math.round(it.transform[4]),
                    y:      Math.round(it.transform[5]),
                    width:  Math.round(it.width),
                    height: height > 0 ? height : Math.round(Math.abs(tx[3])),
                    text:   it.str,
                    font:   it.fontName,
                };
            });

        rawPages.push({ index: n - 1, items });
    }

    const fontMap = await resolveFontNames(doc, seenFontIds);
    return { rawPages, fontMap };
}

// doc._transport.commonObjs is an internal pdf.js API, but it is the only way to
// resolve font IDs to their PostScript names (e.g. "BCDGEE+Aptos,Bold") in Node.
// textContent.styles only yields generic family names like "sans-serif".
async function resolveFontNames(doc, fontIds) {
    const fontMap = new Map();
    for (const id of fontIds) {
        try {
            await new Promise(resolve => {
                doc._transport.commonObjs.get(id, font => {
                    fontMap.set(id, { name: font ? (font.name || id) : id });
                    resolve();
                });
            });
        } catch {
            fontMap.set(id, { name: id });
        }
    }
    return fontMap;
}

module.exports = { extractPages };
