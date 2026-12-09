import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { getMonacoVsPath, FALLBACK_MONACO_VS_PATH } from './monaco-path.js';
import { updateLibraryUrls } from '../html-rewriter.js';

const docFrom = (html) => new DOMParser().parseFromString(html, 'text/html');

describe('getMonacoVsPath', () => {
    it('reads the vs folder from the loader script', () => {
        const doc = docFrom('<script src="https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.58.0/min/vs/loader.min.js"></script>');
        expect(getMonacoVsPath(doc)).toBe('https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.58.0/min/vs');
    });

    it('accepts an unminified loader and a query string', () => {
        const doc = docFrom('<script src="https://example.com/monaco/vs/loader.js?v=2"></script>');
        expect(getMonacoVsPath(doc)).toBe('https://example.com/monaco/vs');
    });

    it('ignores other scripts and falls back when the page has no loader', () => {
        const doc = docFrom('<script src="https://unpkg.com/dagre@0.8.5/dist/dagre.min.js"></script>');
        expect(getMonacoVsPath(doc)).toBe(FALLBACK_MONACO_VS_PATH);
    });

    it('follows the loader version after the Library updates panel rewrites index.html', () => {
        const indexHtml = fs.readFileSync(path.resolve(__dirname, '../../index.html'), 'utf8');
        const current = getMonacoVsPath(docFrom(indexHtml)).match(/monaco-editor\/([^/]+)\//)[1];
        const { html } = updateLibraryUrls(indexHtml, { monaco: { current, latest: '0.58.0' } });
        expect(getMonacoVsPath(docFrom(html))).toBe('https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.58.0/min/vs');
    });
});
