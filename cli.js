#!/usr/bin/env node
'use strict';

const fs   = require('fs');
const path = require('path');
const { pdfToMarkdown } = require('./index.js');

async function main() {
    const args = process.argv.slice(2);
    if (!args.length) {
        console.error('Usage: pdf2md <file.pdf|directory> [...]');
        console.error('');
        console.error('  Converts each PDF to a sibling .md file.');
        console.error('  Set DEBUG=1 to print font resolution details.');
        process.exit(1);
    }

    const inputs = [];
    for (const arg of args) {
        let stat;
        try { stat = fs.statSync(arg); } catch { console.error(`Not found: ${arg}`); continue; }
        if (stat.isDirectory()) {
            fs.readdirSync(arg)
                .filter(f => /\.pdf$/i.test(f))
                .sort()
                .forEach(f => inputs.push(path.join(arg, f)));
        } else {
            inputs.push(arg);
        }
    }

    if (!inputs.length) {
        console.error('No PDF files found.');
        process.exit(1);
    }

    for (const inp of inputs) {
        const out = inp.replace(/\.pdf$/i, '.md');
        process.stdout.write(`${path.basename(inp)} → ${path.basename(out)} ... `);
        try {
            fs.writeFileSync(out, await pdfToMarkdown(inp), 'utf8');
            process.stdout.write('ok\n');
        } catch (e) {
            process.stdout.write(`FAIL: ${e.message}\n`);
            if (process.env.DEBUG) console.error(e);
        }
    }
}

main().catch(e => { console.error(e); process.exit(1); });
