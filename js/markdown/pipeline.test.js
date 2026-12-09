import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import { REMARK_PLUGINS, REMARK_REHYPE_OPTIONS, rehypePluginsFor, mayContainHtml, mayHaveFrontmatter } from './pipeline.js';
import { findFrontmatter } from './frontmatter.js';

const html = (markdown) => renderToStaticMarkup(React.createElement(ReactMarkdown, {
    remarkPlugins: REMARK_PLUGINS,
    remarkRehypeOptions: REMARK_REHYPE_OPTIONS,
    rehypePlugins: rehypePluginsFor(rehypeRaw),
    children: markdown
}));

describe('HTML inside a document', () => {
    it('renders formatting tags such as <small>, with Markdown inside them', () => {
        const out = html('<small>**Status:** Proposed · **Priority:** Must</small>');
        expect(out).toContain('<small><strong>Status:</strong> Proposed · <strong>Priority:</strong> Must</small>');
        expect(out).not.toContain('&lt;small&gt;');
    });

    it('renders <details>, <kbd>, <mark> and <sup>', () => {
        const out = html('<details><summary>More</summary>\n\nHidden text\n\n</details>\n\nPress <kbd>Ctrl</kbd>, see <mark>this</mark>, x<sup>2</sup>');
        expect(out).toContain('<summary>More</summary>');
        expect(out).toContain('<kbd>Ctrl</kbd>');
        expect(out).toContain('<mark>this</mark>');
        expect(out).toContain('<sup>2</sup>');
    });

    it('removes scripts, styles, event handlers and javascript: links', () => {
        const out = html('<script>alert(1)</script>\n\n<style>body{display:none}</style>\n\n<img src="x.png" onerror="alert(2)">\n\n<a href="javascript:alert(3)">link</a>');
        expect(out).not.toMatch(/<script|alert\(1\)|<style|display:none|onerror|javascript:/);
        expect(out).toContain('<img src="x.png"');
    });

    it('prefixes ids from the document, so they cannot replace the app’s own elements', () => {
        expect(html('<a id="monaco">anchor</a>')).toContain('id="user-content-monaco"');
    });

    it('keeps the maths, alerts, footnotes and code highlighting that the plugins add', () => {
        const out = html('$$\nx^2\n$$\n\n> [!NOTE]\n> Read this.\n\nText[^1]\n\n[^1]: A note.\n\n```js\nlet a = 1;\n```');
        expect(out).toContain('katex-display');
        expect(out).toContain('markdown-alert markdown-alert-note');
        expect(out).toContain('<svg class="octicon"');
        expect(out).toContain('href="#fn-1"');
        expect(out).toContain('id="user-content-fn-1"');
        expect(out).toContain('hljs');
    });

    it('leaves HTML out until the HTML parser has loaded', () => {
        const out = renderToStaticMarkup(React.createElement(ReactMarkdown, {
            remarkPlugins: REMARK_PLUGINS,
            rehypePlugins: rehypePluginsFor(null),
            children: 'A <small>note</small>'
        }));
        expect(out).toBe('<p data-line="1">A note</p>');
    });

    it('loads the HTML parser only for text that may hold HTML', () => {
        expect(mayContainHtml('A <small>note</small>')).toBe(true);
        expect(mayContainHtml('<!-- hidden -->')).toBe(true);
        expect(mayContainHtml('If a < b and c > d, use => arrows')).toBe(false);
        expect(mayHaveFrontmatter('---\ntitle: A\n---')).toBe(true);
        expect(mayHaveFrontmatter('Intro\n---')).toBe(false);
    });

    it('keeps task boxes and source lines', () => {
        const out = html('- [ ] Write\n\nPara');
        expect(out).toContain('type="checkbox"');
        expect(out).toContain('<p data-line="3">Para</p>');
    });

    it('leaves an ```archify block as plain text for the diagram block to draw', () => {
        const json = '{ "diagram_type": "lifecycle", "states": [] }';
        const archify = html('```archify\n' + json + '\n```');
        expect(archify).toContain('class="language-archify"');
        expect(archify).not.toContain('hljs-');
        // The same JSON in an ordinary block is highlighted
        expect(html('```json\n' + json + '\n```')).toContain('hljs-');
    });
});

describe('frontmatter', () => {
    const doc = [
        '---',
        'title: "Fail-fetch recovery"',
        'tier: L          # shared services',
        'products: [PLAT, SGTX]',
        'jira_epics: []   # none raised yet',
        'related:',
        '  research:',
        '    - https://example.com/guide   # Behaviour guide',
        '---',
        '',
        '# Heading',
        '',
        'Body text'
    ].join('\n');

    it('reads the fields, keeping each YAML comment as a note', () => {
        const found = findFrontmatter(doc);
        expect(found.endLine).toBe(9);
        expect(found.error).toBeNull();
        expect(found.entries.map(e => e.key)).toEqual(['title', 'tier', 'products', 'jira_epics', 'related']);
        expect(found.entries[1].value).toEqual({ kind: 'scalar', value: 'L', comment: 'shared services' });
        expect(found.entries[2].value.items.map(i => i.value)).toEqual(['PLAT', 'SGTX']);
        expect(found.entries[3].value).toEqual({ kind: 'empty', comment: 'none raised yet' });
        const research = found.entries[4].value.entries[0].value.items[0];
        expect(research).toEqual({ kind: 'scalar', value: 'https://example.com/guide', comment: 'Behaviour guide' });
    });

    it('keeps the frontmatter out of the document and the line numbers right', () => {
        const out = html(doc);
        expect(out).not.toContain('tier');
        expect(out).not.toContain('<hr');
        expect(out).toContain('<h1 id="heading" data-line="11">Heading</h1>');
        expect(out).toContain('<p data-line="13">Body text</p>');
    });

    it('reports invalid YAML and keeps the raw text', () => {
        const found = findFrontmatter('---\ntitle: [unclosed\n---\n');
        expect(found.error).toBeTruthy();
        expect(found.raw).toBe('title: [unclosed');
    });

    it('needs the opening dashes on line 1 and a closing line', () => {
        expect(findFrontmatter('Intro\n---\na: 1\n---')).toBeNull();
        expect(findFrontmatter('---\na: 1\nno closing line')).toBeNull();
        expect(findFrontmatter('# Plain document')).toBeNull();
    });
});
