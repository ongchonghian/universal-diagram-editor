import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseVersionsFromHtml } from './library-registry.js';
import { updateLibraryUrls } from './html-rewriter.js';

const html = `<html><head>
<link href="https://unpkg.com/@xyflow/react@12.10.0/dist/style.css" rel="stylesheet">
<script src="https://cdnjs.cloudflare.com/ajax/libs/pako/2.1.0/pako.min.js"></script>
<script src="https://unpkg.com/dagre@0.8.5/dist/dagre.min.js"></script>
<script type="module">import * as MermaidAST from 'https://esm.sh/jsr/@emily/mermaid-ast@0.8.2';</script>
</head><body></body></html>`;

describe('parseVersionsFromHtml', () => {
    it('reads each library from its own URL only', () => {
        const versions = parseVersionsFromHtml(html);
        expect(versions.xyflow).toBe('12.10.0');
        expect(versions.pako).toBe('2.1.0');
        expect(versions.dagre).toBe('0.8.5');
        expect(versions['mermaid-ast']).toBe('0.8.2');
        // 'react@12.10.0' appears inside the @xyflow/react URL, but React itself isn't loaded
        expect(versions.react).toBeUndefined();
    });

    it('finds only the CDN libraries that the real index.html loads', () => {
        const indexHtml = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8');
        const versions = parseVersionsFromHtml(indexHtml);
        // The app uses these three from the CDN: icons, the Monaco loader and the Mermaid parser
        expect(Object.keys(versions).sort()).toEqual(['fontawesome', 'mermaid-ast', 'monaco']);
    });
});

describe('updateLibraryUrls', () => {
    it('leaves the @xyflow/react URL alone when React is updated', () => {
        const { html: out, changes } = updateLibraryUrls(html, { react: { current: '12.10.0', latest: '19.3.1' } });
        expect(out).toBe(html);
        expect(changes).toEqual([]);
    });

    it('rewrites unpkg, cdnjs and esm.sh URLs for the libraries named', () => {
        const { html: out, changes } = updateLibraryUrls(html, {
            dagre: { current: '0.8.5', latest: '0.8.6' },
            pako: { current: '2.1.0', latest: '2.2.0' },
            'mermaid-ast': { current: '0.8.2', latest: '0.9.0' }
        });
        expect(out).toContain('unpkg.com/dagre@0.8.6/');
        expect(out).toContain('/ajax/libs/pako/2.2.0/');
        expect(out).toContain("esm.sh/jsr/@emily/mermaid-ast@0.9.0'");
        expect(out).toContain('@xyflow/react@12.10.0/');
        expect(changes).toHaveLength(3);
    });
});
