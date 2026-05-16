# pdf-to-markdown-cli

A fast Node.js CLI that converts PDF files to clean Markdown. Preserves bold/italic formatting, detects headings by font size, and handles bullet and numbered lists with proper continuation indentation.

Built on [pdfjs-dist](https://www.npmjs.com/package/pdfjs-dist) with real font name resolution for accurate formatting detection.

## Install

```bash
npm install -g pdf-to-markdown-cli
```

Or run without installing:

```bash
npx pdf-to-markdown-cli file.pdf
```

## Usage

```bash
# Single file — outputs file.md next to file.pdf
pdf2md file.pdf

# Whole directory — converts every .pdf in the folder
pdf2md path/to/folder/

# Multiple arguments
pdf2md file1.pdf file2.pdf path/to/folder/
```

Output is written as a sibling `.md` file next to each PDF.

## Features

- **Bold and italic** — resolved from actual embedded font names (e.g. `Aptos,Bold`), not guessed from font metrics
- **Headings** — detected by font size; largest = `##`, scaled down to `######`
- **Bullet lists** — `•`, `-`, `▪`, and other common bullet characters
- **Numbered lists** — `1.`, `1)`, `a.`, `a)` patterns
- **List continuations** — wrapped list text indented correctly
- **Headers/footers** — repetitive top/bottom lines removed across pages
- **TOC pages** — detected and skipped
- **Fast** — ~150ms per page via async pdfjs pipeline

## Requirements

- Node.js >= 14

## License

MIT
