'use strict';

function calcStats(state, fontMap) {
    const hc = {}, fc = {};
    let maxH = 0;

    for (const { items } of state.pages) {
        for (const it of items) {
            hc[it.height] = (hc[it.height] || 0) + 1;
            fc[it.font]   = (fc[it.font]   || 0) + 1;
            if (it.height > maxH) maxH = it.height;
        }
    }

    const bodyH = +topKey(hc);
    const bodyF =  topKey(fc);

    const dc = {};
    for (const { items } of state.pages) {
        let prev = null;
        for (const it of items) {
            if (it.height === bodyH && it.text.trim()) {
                if (prev && it.y !== prev.y) {
                    const d = Math.abs(prev.y - it.y);
                    if (d > 0 && d < 100) dc[d] = (dc[d] || 0) + 1;
                }
                prev = it;
            } else {
                prev = null;
            }
        }
    }
    const lineH = +topKey(dc) || 14;

    const fontFmt = new Map();
    for (const [id, { name }] of fontMap) {
        if (id === bodyF) continue;
        const n    = name.toLowerCase();
        const bold = n.includes('bold') || n.includes('heavy') || n.includes('black');
        const ital = n.includes('italic') || n.includes('oblique');
        if (bold && ital) fontFmt.set(id, 'BI');
        else if (bold)    fontFmt.set(id, 'B');
        else if (ital)    fontFmt.set(id, 'I');
    }

    if (process.env.DEBUG) {
        console.error('[DEBUG] bodyH=%d bodyF=%s lineH=%d maxH=%d', bodyH, bodyF, lineH, maxH);
        for (const [id, { name }] of fontMap) {
            console.error('  font %s → %s → %s', id, name, fontFmt.get(id) || 'body');
        }
    }

    return { ...state, globals: { bodyH, bodyF, lineH, maxH, fontFmt } };
}

function topKey(map) {
    let mx = 0, key;
    for (const [k, v] of Object.entries(map)) {
        if (v > mx) { mx = v; key = k; }
    }
    return key;
}

function compactLines(state) {
    const { fontFmt, lineH } = state.globals;
    const tolerance = Math.max(2, lineH / 2);

    const pages = state.pages.map(page => {
        if (!page.items.length) return page;

        const sorted = [...page.items].sort((a, b) => b.y - a.y || a.x - b.x);

        const groups = [];
        for (const it of sorted) {
            const g = groups[groups.length - 1];
            if (g && Math.abs(it.y - g.y) < tolerance) {
                g.items.push(it);
            } else {
                groups.push({ y: it.y, items: [it] });
            }
        }

        const lines = groups.map(({ y, items }) => {
            items.sort((a, b) => a.x - b.x);
            return {
                y,
                x:         items[0].x,
                height:    Math.max(...items.map(i => i.height)),
                font:      items[0].font,
                text:      buildText(items, fontFmt),
                type:      null,
                removed:   false,
                listLevel: 0,
            };
        }).filter(l => l.text.trim());

        return { ...page, items: lines };
    });

    return { ...state, pages };
}

function buildText(items, fontFmt) {
    let out = '', prevFmt = null, prev = null;

    for (const it of items) {
        const fmt = fontFmt.get(it.font) || null;

        if (prev && it.x > prev.x + prev.width + 2) out += ' ';

        if (prevFmt && prevFmt !== fmt) {
            if (prevFmt === 'B' || prevFmt === 'BI') out += '**';
            if (prevFmt === 'I' || prevFmt === 'BI') out += '_';
        }
        if (fmt && fmt !== prevFmt) {
            if (fmt === 'I' || fmt === 'BI') out += '_';
            if (fmt === 'B' || fmt === 'BI') out += '**';
        }

        out += it.text;
        prevFmt = fmt;
        prev    = it;
    }

    if (prevFmt) {
        if (prevFmt === 'B' || prevFmt === 'BI') out += '**';
        if (prevFmt === 'I' || prevFmt === 'BI') out += '_';
    }

    return out;
}

function removeRepetitive(state) {
    const { pages } = state;
    if (pages.length < 3) return state;

    const pageInfo = pages.map(({ items }) => {
        const vis  = items.filter(i => !i.removed);
        if (!vis.length) return null;
        const ys     = vis.map(i => i.y);
        const minY   = Math.min(...ys);
        const maxY   = Math.max(...ys);
        const botTxt = vis.filter(i => i.y === minY).map(i => i.text).join('');
        const topTxt = vis.filter(i => i.y === maxY).map(i => i.text).join('');
        return {
            minY, maxY,
            botH: botTxt.trim() ? hashLine(botTxt) : null,
            topH: topTxt.trim() ? hashLine(topTxt) : null,
        };
    });

    const botCnt = {}, topCnt = {};
    for (const info of pageInfo) {
        if (!info) continue;
        if (info.botH !== null) botCnt[info.botH] = (botCnt[info.botH] || 0) + 1;
        if (info.topH !== null) topCnt[info.topH] = (topCnt[info.topH] || 0) + 1;
    }

    const threshold = Math.max(3, pages.length * 2 / 3);

    const newPages = pages.map((page, idx) => {
        const info = pageInfo[idx];
        if (!info) return page;
        return {
            ...page,
            items: page.items.map(it => {
                if (it.removed) return it;
                if (it.y === info.minY && info.botH !== null && botCnt[info.botH] >= threshold)
                    return { ...it, removed: true };
                if (it.y === info.maxY && info.topH !== null && topCnt[info.topH] >= threshold)
                    return { ...it, removed: true };
                return it;
            }),
        };
    });

    return { ...state, pages: newPages };
}

function hashLine(str) {
    const s = str.toUpperCase().replace(/[\d\s]/g, '');
    let h = 0;
    for (let i = 0; i < s.length; i++) h = Math.imul(31, h) + s.charCodeAt(i) | 0;
    return h;
}

function detectTOC(state) {
    const tocPages = new Set();
    for (const page of state.pages.slice(0, 20)) {
        const vis    = page.items.filter(i => !i.removed);
        if (!vis.length) continue;
        const endNum = vis.filter(i => /\d+\s*$/.test(i.text)).length;
        if (endNum / vis.length > 0.75) tocPages.add(page.index);
    }

    const pages = state.pages.map(page =>
        tocPages.has(page.index)
            ? { ...page, items: page.items.map(i => ({ ...i, removed: true })) }
            : page
    );

    return { ...state, pages, globals: { ...state.globals, tocPages } };
}

function detectHeaders(state) {
    const { bodyH } = state.globals;

    const heights = [...new Set(
        state.pages.flatMap(p => p.items
            .filter(i => !i.removed && !i.type && i.height > bodyH)
            .map(i => i.height)
        )
    )].sort((a, b) => b - a);

    // H1 is intentionally skipped — it is reserved for document-title-level text
    // that most content PDFs do not have. Largest heading maps to H2.
    const H = ['H2', 'H3', 'H4', 'H5', 'H6'];

    const pages = state.pages.map(page => ({
        ...page,
        items: page.items.map(it => {
            if (it.removed || it.type) return it;
            const lvl = heights.indexOf(it.height);
            return lvl >= 0 && lvl < H.length ? { ...it, type: H[lvl] } : it;
        }),
    }));

    return { ...state, pages };
}

const BULLET_CHARS = new Set(['-', '•', '·', '▪', '▸', '◦', '○', '●', '■', '►', '▶', '–']);
const NUMBERED_RE  = /^(\d+[.)]\s+|[a-z][.)]\s+)/;

function detectListItems(state) {
    const pages = state.pages.map(page => ({
        ...page,
        items: page.items.map(it => {
            if (it.removed || it.type) return it;
            const t = it.text.trimStart();

            if (t.startsWith('**') || t.startsWith('_')) return it;

            if (BULLET_CHARS.has(t[0])) {
                return { ...it, type: 'LIST', isBullet: true, text: t.slice(1).trimStart() || it.text };
            }
            if (NUMBERED_RE.test(t)) {
                return { ...it, type: 'LIST', isBullet: false };
            }
            return it;
        }),
    }));
    return { ...state, pages };
}

function gatherBlocks(state) {
    const { lineH } = state.globals;

    const pages = state.pages.map(page => {
        const vis = page.items.filter(i => !i.removed);
        if (!vis.length) return { ...page, blocks: [] };

        const minX   = Math.min(...vis.map(i => i.x));
        const blocks = [];
        let cur      = null;

        const flush = () => { if (cur) { blocks.push(cur); cur = null; } };

        for (const it of vis) {
            if (!cur) { cur = { type: it.type, items: [it] }; continue; }

            const last       = cur.items[cur.items.length - 1];
            const gap        = last.y - it.y;
            const indented   = last.x > minX && it.x > minX;
            const allowedGap = lineH + 1 + (indented ? lineH / 2 : 0);
            const bigGap     = gap < -(lineH / 2) || gap > allowedGap;

            // Only absorb as a list continuation if the line is indented away from
            // the left margin; left-margin text following a list starts a new paragraph.
            if (cur.type === 'LIST' && !it.type && !bigGap && it.x > minX) {
                cur.items.push({ ...it, isContinuation: true });
                continue;
            }
            if (it.type === cur.type && (it.type === 'LIST' || it.type === 'CODE') && !bigGap) {
                cur.items.push(it);
                continue;
            }
            if (!it.type && !cur.type && !bigGap) {
                cur.items.push(it);
                continue;
            }

            flush();
            cur = { type: it.type, items: [it] };
        }
        flush();

        return { ...page, blocks };
    });

    return { ...state, pages };
}

function detectListLevels(state) {
    const pages = state.pages.map(page => {
        const blocks = (page.blocks || []).map(block => {
            if (block.type !== 'LIST') return block;

            let lastX, curLevel = 0;
            const xToLevel = {};

            const items = block.items.map(it => {
                if (it.isContinuation) return it;
                if (lastX == null) {
                    xToLevel[it.x] = 0;
                    curLevel = 0;
                } else if (it.x > lastX) {
                    curLevel = xToLevel[it.x] != null ? xToLevel[it.x] : curLevel + 1;
                    xToLevel[it.x] = curLevel;
                } else if (it.x < lastX) {
                    curLevel = xToLevel[it.x] ?? 0;
                }
                lastX = it.x;
                return { ...it, listLevel: curLevel };
            });

            return { ...block, items };
        });

        return { ...page, blocks };
    });

    return { ...state, pages };
}

function toMarkdown(state) {
    const pages = state.pages.map(page => {
        const blocks = page.blocks || [];
        if (!blocks.length) return { ...page, md: '' };

        const parts = [];

        for (let bi = 0; bi < blocks.length; bi++) {
            const block = blocks[bi];
            const prev  = bi > 0 ? blocks[bi - 1] : null;

            if (prev && needsBlank(prev, block)) parts.push('');

            switch (block.type) {
                case 'H1': parts.push(`# ${headText(block)}`);      break;
                case 'H2': parts.push(`## ${headText(block)}`);     break;
                case 'H3': parts.push(`### ${headText(block)}`);    break;
                case 'H4': parts.push(`#### ${headText(block)}`);   break;
                case 'H5': parts.push(`##### ${headText(block)}`);  break;
                case 'H6': parts.push(`###### ${headText(block)}`); break;

                case 'LIST':
                    for (const it of block.items) {
                        if (it.isContinuation) {
                            parts.push('    ' + it.text);
                        } else if (it.isBullet) {
                            parts.push('   '.repeat(it.listLevel || 0) + `- ${it.text}`);
                        } else {
                            parts.push('   '.repeat(it.listLevel || 0) + it.text);
                        }
                    }
                    break;

                case 'CODE':
                    parts.push('```');
                    for (const it of block.items) parts.push(it.text);
                    parts.push('```');
                    break;

                default:
                    for (const it of block.items) parts.push(it.text);
            }
        }

        return { ...page, md: parts.join('\n') };
    });

    return { ...state, pages };
}

function needsBlank(prev, curr) {
    if (!prev.type && !curr.type) return true;
    if ((prev.type && prev.type.startsWith('H')) || (curr.type && curr.type.startsWith('H'))) return true;
    if (prev.type === 'LIST' && curr.type !== 'LIST') return true;
    if (prev.type !== 'LIST' && curr.type === 'LIST') return true;
    if (prev.type === 'CODE' || curr.type === 'CODE') return true;
    return false;
}

function headText(block) {
    return block.items
        .map(it => it.text.replace(/^\*\*(.+)\*\*$/, '$1').replace(/^_(.+)_$/, '$1'))
        .join(' ');
}

module.exports = {
    calcStats,
    compactLines,
    removeRepetitive,
    detectTOC,
    detectHeaders,
    detectListItems,
    gatherBlocks,
    detectListLevels,
    toMarkdown,
};
