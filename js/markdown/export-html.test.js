import { describe, it, expect } from 'vitest';
import { buildHtml, cleanCopy, collectCss, fileNameFor, selectorMatches, titleOf } from './export-html.js';

const ARTICLE = `
<article class="md-doc prose is-stale" data-line="1">
  <h1>Release plan</h1>
  <h2 id="scope">Scope<a href="#scope" class="md-anchor">#</a></h2>
  <ul><li data-line="5"><input type="checkbox" class="md-task" aria-label="Not done"> Ship it</li></ul>
  <h3 id="dates">Dates<a href="#dates" class="md-anchor">#</a></h3>
  <figure class="md-diagram is-busy" aria-busy="true" data-line="9">
    <div class="md-diagram-bar"><span class="md-diagram-lang">Mermaid</span><span class="md-diagram-tools"><button>Download</button></span></div>
    <div class="md-diagram-canvas"><svg><rect width="4" height="4"></rect></svg></div>
    <dialog class="md-lightbox"></dialog>
  </figure>
  <div class="md-code-block"><div class="md-code-head"><span>js</span><button>Copy</button></div><pre>let a = 1;</pre></div>
  <img src="pics/a.png"><a href="docs/b.html">B</a>
</article>`;

const mount = (html = ARTICLE) => {
    document.body.innerHTML = html;
    return document.querySelector('article');
};

const sheet = (css) => {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
    return style.sheet;
};

describe('cleanCopy', () => {
    it('removes the editor-only parts and keeps what the reader sees', () => {
        const article = mount();
        article.querySelector('input').checked = true;
        const copy = cleanCopy(article);
        expect(copy.querySelector('button, dialog, .md-diagram-tools')).toBeNull();
        expect(copy.querySelector('[data-line], [aria-busy], .is-busy')).toBeNull();
        expect(copy.classList.contains('is-stale')).toBe(false);
        expect(copy.querySelector('svg rect')).not.toBeNull();
        const box = copy.querySelector('input');
        expect(box.hasAttribute('checked')).toBe(true);
        expect(box.hasAttribute('disabled')).toBe(true);
        expect(copy.querySelector('img').getAttribute('src')).toMatch(/^http.*\/pics\/a\.png$/);
        expect(copy.querySelector('a[href^="http"]').textContent).toBe('B');
        expect(copy.querySelector('a.md-anchor').getAttribute('href')).toBe('#scope');
    });
});

describe('Archify diagrams in the exported file', () => {
    const PAGE = '<!doctype html><html><body><svg></svg><script>window.viewer = 1;</script></body></html>';
    const withFrame = () => {
        const article = mount('<article class="md-doc"><h1>Plan</h1><figure class="md-diagram" data-line="3">'
            + '<div class="md-diagram-bar"><span class="md-diagram-lang">Archify</span><span class="md-diagram-tools"><button>Download</button></span></div>'
            + '<div class="md-diagram-canvas is-page"><iframe class="md-diagram-frame" title="Archify diagram" sandbox="allow-scripts allow-downloads"></iframe></div>'
            + '<dialog class="md-lightbox"></dialog></figure></article>');
        // React sets srcDoc as an attribute, as here
        article.querySelector('iframe').setAttribute('srcdoc', PAGE);
        return article;
    };

    it('keeps the viewer page in its sandboxed frame', () => {
        const copy = cleanCopy(withFrame());
        const frame = copy.querySelector('iframe');
        expect(frame.getAttribute('srcdoc')).toBe(PAGE);
        expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-downloads');
        expect(copy.querySelector('button, dialog')).toBeNull();
    });

    it('leaves the editor\'s note about layout problems out of the file', () => {
        const article = withFrame();
        article.querySelector('.md-diagram-canvas').insertAdjacentHTML('afterend',
            '<details class="md-diagram-warnings"><summary>1 layout problem to fix</summary><ul><li>Two connectors cross</li></ul></details>');
        const copy = cleanCopy(article);
        expect(copy.querySelector('.md-diagram-warnings')).toBeNull();
        expect(copy.textContent).not.toContain('layout problem');
        expect(copy.querySelector('iframe')).not.toBeNull();
    });

    it('writes the frame into the file, with its page and sandbox', () => {
        const { html } = buildHtml(withFrame(), { styleSheets: [sheet('.md-diagram-frame { height: 560px; }')] });
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const frame = doc.querySelector('iframe.md-diagram-frame');
        expect(frame.getAttribute('srcdoc')).toBe(PAGE);
        expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-downloads');
        expect(html).not.toContain('allow-same-origin');
        expect(html).toContain('.md-diagram-frame { height: 560px; }');
        // The viewer's script stays inside the frame's page; the file's own page has none
        expect(doc.querySelector('script')).toBeNull();
    });
});

describe('titles and file names', () => {
    it('takes the title from the first heading', () => {
        expect(titleOf(mount())).toBe('Release plan');
        expect(titleOf(mount('<article><p>Hi</p></article>'))).toBe('Document');
    });
    it('makes a safe file name', () => {
        expect(fileNameFor('Release plan: Q3 / 2027')).toBe('release-plan-q3-2027.html');
        expect(fileNameFor('Café ✨')).toBe('cafe.html');
        expect(fileNameFor('✨')).toBe('document.html');
    });
});

describe('selectorMatches', () => {
    it('matches hover states and pseudo-elements by the element they style', () => {
        mount();
        expect(selectorMatches(document, '.md-doc h2')).toBe(true);
        expect(selectorMatches(document, '.md-doc :where(h2):hover .md-anchor')).toBe(true);
        expect(selectorMatches(document, '.md-task::before')).toBe(true);
        expect(selectorMatches(document, '.excalidraw .island')).toBe(false);
        expect(selectorMatches(document, '.missing:hover')).toBe(false);
    });
});

describe('collectCss', () => {
    it('keeps only the rules the document uses', () => {
        mount();
        const css = collectCss(document, [sheet(`
            .md-doc h2 { color: red; }
            .excalidraw { color: blue; }
            @media (min-width: 10px) { .md-anchor { opacity: 0; } .other { color: green; } }
            @media print { .unused { color: pink; } }
            @keyframes spin { to { transform: rotate(1turn); } }
            @keyframes unused-steps { to { opacity: 0; } }
            .md-diagram { animation: spin 1s; }
        `)], 'http://localhost/');
        expect(css).toContain('.md-doc h2');
        expect(css).toContain('.md-anchor');
        expect(css).toContain('@keyframes spin');
        expect(css).not.toContain('excalidraw');
        expect(css).not.toContain('.other');
        expect(css).not.toContain('@media print');
        expect(css).not.toContain('unused-steps');
    });
});

describe('buildHtml', () => {
    it('makes a complete page with the reading layout and an outline', () => {
        const article = mount();
        const { html, title } = buildHtml(article, { styleSheets: [sheet('.md-page { max-width: 46rem; } .md-outline { display: none; }')] });
        expect(title).toBe('Release plan');
        expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
        expect(html).toContain('<title>Release plan</title>');
        expect(html).toContain('<meta charset="utf-8">');
        expect(html).toContain('class="md-page md-page--read has-outline"');
        expect(html).toContain('<a href="#scope">Scope</a>');
        expect(html).toContain('.md-page { max-width: 46rem; }');
        expect(html).not.toContain('<script');
        expect(html).not.toContain('<button');
    });

    it('links the KaTeX and icon style sheets only when the document uses them', () => {
        const plain = buildHtml(mount('<article class="md-doc"><p>x</p></article>'), { styleSheets: [], katexVersion: '0.18.10' }).html;
        expect(plain).not.toContain('katex');
        expect(plain).not.toContain('font-awesome');
        const rich = buildHtml(mount('<article class="md-doc"><span class="katex">x</span><i class="fas fa-chevron-right"></i></article>'), { styleSheets: [], katexVersion: '0.18.10' }).html;
        expect(rich).toContain('https://cdn.jsdelivr.net/npm/katex@0.18.10/dist/katex.min.css');
        expect(rich).toContain('font-awesome/6.4.0/css/all.min.css');
    });
});
