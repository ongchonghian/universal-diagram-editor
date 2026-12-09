// Export the Markdown reading view as one HTML file that opens in any browser.
// The file holds the formatted document as it looks in the preview: its text, its drawn
// diagrams as SVG, and only the CSS rules the document uses. The file's own page has no scripts.
// An Archify diagram is a whole viewer page, so the file keeps that page in its sandboxed frame,
// as the preview shows it. The viewer's script runs inside the frame and cannot reach the file.

const FONT_AWESOME_CSS = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css';
const katexCss = (version) => `https://cdn.jsdelivr.net/npm/katex@${version}/dist/katex.min.css`;

// Pseudo-elements and states that a static copy of the page can't match, though their rules still apply
const PSEUDO_PARTS = /::?(?:before|after|marker|placeholder|selection|first-line|first-letter|backdrop|file-selector-button|-webkit-[\w-]+|-moz-[\w-]+)|:(?:hover|focus-visible|focus-within|focus|active|visited|target)(?![\w-])/g;

// Styles for the exported page itself, where the whole window scrolls instead of the preview pane
const PAGE_CSS = `
html { scroll-padding-top: 24px; }
body { margin: 0; background: #fff; }
@media print {
    .md-outline { display: none !important; }
    .md-page, .md-page--read.has-outline { display: block; max-width: none; padding: 0; }
}`;

/**
 * Whether a CSS selector matches part of the document. A rule for a hover state or a
 * pseudo-element is kept when the element it styles is in the document.
 * When the browser can't test a selector, the rule is kept.
 */
export const selectorMatches = (doc, selectorText) => {
    try {
        if (doc.querySelector(selectorText)) return true;
    } catch (e) { /* tested again below without the parts the browser rejected */ }
    const plain = selectorText.replace(PSEUDO_PARTS, '');
    if (plain === selectorText) return false;
    try {
        return !!doc.querySelector(plain);
    } catch (e) {
        return true;
    }
};

// The text before the rule's opening brace, such as "@media (min-width: 1280px)"
const preludeOf = (rule) => rule.cssText.slice(0, rule.cssText.indexOf('{')).trim();

/** A @font-face rule with each url() made absolute, so the exported file can still fetch its fonts. */
const absoluteFontFace = (rule, base) => rule.cssText.replace(/url\((['"]?)([^'")]+)\1\)/g, (match, quote, url) => {
    if (/^(data|blob):/i.test(url)) return match;
    try {
        return `url("${new URL(url, base).href}")`;
    } catch (e) {
        return match;
    }
});

const keepRules = (rules, doc, base, out) => {
    for (const rule of rules) {
        if (rule.selectorText !== undefined && rule.style) {
            if (selectorMatches(doc, rule.selectorText)) out.rules.push(rule.cssText);
        } else if (rule.type === 5 /* @font-face */) {
            // KaTeX's fonts come from KaTeX's own style sheet, which the file links to
            if (/KaTeX_/i.test(rule.style?.getPropertyValue('font-family') || rule.cssText)) continue;
            out.fontFaces.push(absoluteFontFace(rule, base));
        } else if (rule.type === 7 /* @keyframes */) {
            out.keyframes.push({ name: rule.name, text: rule.cssText });
        } else if (rule.type === 3 /* @import */) {
            try {
                if (rule.styleSheet?.cssRules) keepRules(rule.styleSheet.cssRules, doc, rule.styleSheet.href || base, out);
            } catch (e) { /* the imported sheet is on another site and the browser hides its rules */ }
        } else if (rule.cssRules) {
            // @media, @supports, @layer and similar: keep the block when a rule inside it is kept
            const inner = { rules: [], fontFaces: out.fontFaces, keyframes: out.keyframes };
            keepRules(rule.cssRules, doc, base, inner);
            if (inner.rules.length) out.rules.push(`${preludeOf(rule)} {\n${inner.rules.join('\n')}\n}`);
        } else if (/^@property\b/.test(rule.cssText || '')) {
            out.rules.push(rule.cssText);
        }
    }
};

/**
 * The CSS the document needs, taken from the page's style sheets.
 * Style sheets from other sites hide their rules; the exported file links to those it needs instead.
 * @param {Document} doc         the document to export, to test selectors against
 * @param {Iterable<CSSStyleSheet>} sheets  the app's style sheets
 * @param {string} base          the address that relative font URLs are resolved against
 */
export const collectCss = (doc, sheets, base) => {
    const out = { rules: [], fontFaces: [], keyframes: [] };
    for (const sheet of sheets) {
        let rules;
        try {
            rules = sheet.cssRules;
        } catch (e) {
            continue;
        }
        if (rules) keepRules(rules, doc, sheet.href || base, out);
    }
    const css = out.rules.join('\n');
    // An animation's steps are kept only when a kept rule names the animation
    const keyframes = out.keyframes.filter(k => css.includes(k.name)).map(k => k.text);
    return [...out.fontFaces, ...keyframes, css].join('\n');
};

/** The document's title: its first top-level heading, or "Document". */
export const titleOf = (article) => {
    const h1 = article.querySelector('h1');
    const text = h1?.textContent.replace(/#\s*$/, '').replace(/\s+/g, ' ').trim();
    return text || 'Document';
};

/** A file name from the title, such as "release-plan.html". */
export const fileNameFor = (title) => {
    const slug = title.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
    return `${slug || 'document'}.html`;
};

/**
 * A copy of the reading view without the parts that only work inside the editor:
 * buttons, the larger-diagram dialog, loading states and source line numbers.
 * The copy keeps the state the reader sees, such as ticked task boxes.
 * @param {HTMLElement} article  the preview's article element
 */
export const cleanCopy = (article) => {
    const copy = article.cloneNode(true);

    // React sets a task box's tick as a property, which cloning loses
    const liveInputs = article.querySelectorAll('input');
    copy.querySelectorAll('input').forEach((input, i) => {
        const live = liveInputs[i];
        if (input.type === 'checkbox') {
            input.toggleAttribute('checked', !!live?.checked);
            input.setAttribute('disabled', '');
            input.removeAttribute('aria-label');
        }
    });

    // The editor's own controls, and its notes about a diagram's layout, stay out of the file
    copy.querySelectorAll('button, dialog, .md-diagram-tools, .md-diagram-warnings, .md-diagram-fix-proposal').forEach(el => el.remove());
    copy.classList.remove('is-stale');
    copy.querySelectorAll('.is-busy').forEach(el => el.classList.remove('is-busy'));
    for (const el of [copy, ...copy.querySelectorAll('[aria-busy], [data-line]')]) {
        el.removeAttribute('aria-busy');
        el.removeAttribute('data-line');
    }

    // Relative links and pictures point at the app's address, so they still load from the file
    copy.querySelectorAll('img[src]').forEach(img => img.setAttribute('src', img.src));
    copy.querySelectorAll('a[href]:not([href^="#"])').forEach(a => a.setAttribute('href', a.href));
    copy.querySelectorAll('img[srcset], source[srcset]').forEach(el => el.removeAttribute('srcset'));
    return copy;
};

const escapeHtml = (text) => text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** The "On this page" list, built from the document's second- and third-level headings. */
const outlineHtml = (article) => {
    const headings = [...article.querySelectorAll('h2[id], h3[id]')];
    if (headings.length < 2) return '';
    const items = headings.map(h => {
        const text = h.textContent.replace(/#\s*$/, '').trim();
        const sub = h.tagName === 'H3' ? ' class="is-sub"' : '';
        return `<li${sub}><a href="#${escapeHtml(h.id)}">${escapeHtml(text)}</a></li>`;
    }).join('');
    return `<nav class="md-outline" aria-label="On this page"><p class="md-outline-title">On this page</p><ul>${items}</ul></nav>`;
};

/**
 * The reading view as the text of a complete HTML file.
 * @param {HTMLElement} article   the preview's article element
 * @param {object} [options]
 * @param {Iterable<CSSStyleSheet>} [options.styleSheets]  where the CSS comes from; the app's own by default
 * @param {string} [options.katexVersion]  the KaTeX release whose style sheet the file links to
 */
export const buildHtml = (article, { styleSheets = article.ownerDocument.styleSheets, katexVersion } = {}) => {
    const copy = cleanCopy(article);
    const title = titleOf(copy);
    const outline = outlineHtml(copy);

    // The exported page has the reading layout's structure, so the app's rules match it
    const doc = article.ownerDocument.implementation.createHTMLDocument(title);
    doc.documentElement.setAttribute('lang', article.ownerDocument.documentElement.lang || 'en');
    doc.body.innerHTML = `<div class="md-scroller"><div class="md-page md-page--read${outline ? ' has-outline' : ''}">${copy.outerHTML}${outline}</div></div>`;

    const base = article.ownerDocument.baseURI;
    const css = collectCss(doc, styleSheets, base);

    const links = [];
    if (katexVersion && doc.querySelector('.katex')) links.push(katexCss(katexVersion));
    if (doc.querySelector('i[class*="fa-"]')) links.push(FONT_AWESOME_CSS);

    const head = doc.head;
    const meta = (attrs) => {
        const el = doc.createElement('meta');
        for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
        head.prepend(el);
    };
    meta({ name: 'generator', content: 'Universal Diagram Editor' });
    meta({ name: 'viewport', content: 'width=device-width, initial-scale=1' });
    meta({ charset: 'utf-8' });
    for (const href of links) {
        const link = doc.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        head.append(link);
    }
    const style = doc.createElement('style');
    style.textContent = `${css}\n${PAGE_CSS}`;
    head.append(style);

    return { html: `<!DOCTYPE html>\n${doc.documentElement.outerHTML}\n`, title };
};

/**
 * Wait until every diagram in the reading view has finished drawing.
 * @returns {Promise<boolean>} false when a diagram is still drawing after the time limit
 */
export const waitForDiagrams = async (article, timeoutMs = 15000) => {
    const started = Date.now();
    const drawing = () => article.classList.contains('is-stale') || article.querySelector('[aria-busy="true"]');
    while (drawing()) {
        if (Date.now() - started > timeoutMs) return false;
        await new Promise(resolve => setTimeout(resolve, 150));
    }
    return true;
};

/** Save the reading view as an HTML file. */
export const exportMarkdownHtml = async (article) => {
    await waitForDiagrams(article);
    let katexVersion;
    if (article.querySelector('.katex')) {
        katexVersion = (await import('katex')).default?.version;
    }
    const { html, title } = buildHtml(article, { katexVersion });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileNameFor(title);
    a.click();
    // Some browsers start the download after this task ends, so the address stays valid a little longer
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { title };
};
