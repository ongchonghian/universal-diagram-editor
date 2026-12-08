import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkFrontmatter from 'remark-frontmatter';
import { remarkAlert } from 'remark-github-blockquote-alert';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import rehypeSlug from 'rehype-slug';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';
import { DIAGRAM_FENCE_NAMES } from './fences.js';

// Block elements that carry their source line, so the preview can find the text that made them
const LINED_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'pre', 'table', 'tr', 'hr', 'div', 'dl', 'details', 'figure', 'img']);

/** A rehype plugin: copy each block's first source line into a data-line attribute. */
export const rehypeSourceLines = () => (tree) => {
    const walk = (node) => {
        if (node.type === 'element' && LINED_TAGS.has(node.tagName) && node.position?.start?.line) {
            node.properties = { ...node.properties, dataLine: node.position.start.line };
        }
        node.children?.forEach(walk);
    };
    walk(tree);
};

const base = defaultSchema.attributes;

/**
 * The HTML a document may contain. It starts from GitHub's rules, which allow formatting
 * tags but never scripts, event handlers, styles or javascript: links. It adds a few
 * formatting tags GitHub also renders, such as <small> and <mark>, and the classes and
 * icons that the Markdown plugins themselves produce.
 */
export const HTML_SCHEMA = {
    ...defaultSchema,
    tagNames: [
        ...defaultSchema.tagNames,
        'small', 'mark', 'u', 'abbr', 'cite', 'dfn', 'figure', 'figcaption', 'caption', 'colgroup', 'col', 'wbr',
        // The icons in GitHub alerts such as > [!NOTE]
        'svg', 'path'
    ],
    // These tags are removed with their content; any other tag outside the list keeps its text
    strip: ['script', 'style', 'template', 'noscript', 'textarea', 'title'],
    attributes: {
        ...base,
        // Code blocks name their language; maths blocks carry math-inline or math-display
        code: [['className', /^language-./, 'math-inline', 'math-display']],
        div: [...base.div, ['className', 'markdown-alert', /^markdown-alert-[a-z]+$/]],
        p: [['className', 'markdown-alert-title']],
        svg: [['className', 'octicon'], 'viewBox', 'width', 'height', 'ariaHidden'],
        path: ['d']
    }
};

export const REMARK_PLUGINS = [
    // Frontmatter is drawn as a Properties panel, so the Markdown itself skips it
    [remarkFrontmatter, ['yaml']],
    remarkGfm,
    // Only $$…$$ starts maths, so prices such as $5 and $10 stay as text
    [remarkMath, { singleDollarTextMath: false }],
    remarkAlert
];

// The sanitiser prefixes every id with user-content-, so a document cannot replace the app's
// own elements. Footnotes are left unprefixed here, so they are not prefixed twice.
export const REMARK_REHYPE_OPTIONS = { clobberPrefix: '' };

const TRUSTED_REHYPE_PLUGINS = [
    rehypeSlug,
    [rehypeKatex, { throwOnError: false, strict: false }],
    // Diagram blocks are drawn, not highlighted
    [rehypeHighlight, { detect: false, plainText: DIAGRAM_FENCE_NAMES }],
    rehypeSourceLines
];

/**
 * The rehype plugins, given rehype-raw when the document holds HTML. rehype-raw turns HTML such
 * as <small> or <details> into real elements; without it, react-markdown leaves HTML out.
 * The sanitiser then removes anything unsafe, before the trusted plugins add their own markup.
 */
export const rehypePluginsFor = (rehypeRaw) => [
    ...(rehypeRaw ? [rehypeRaw] : []),
    [rehypeSanitize, HTML_SCHEMA],
    ...TRUSTED_REHYPE_PLUGINS
];

/** True when the text may hold an HTML tag or comment, so the HTML parser is worth loading. */
export const mayContainHtml = (text) => /<(?:[a-z][\w-]*[\s/>]|\/[a-z]|!--)/i.test(text || '');

/** rehype-raw is about 58 KB gzipped, so it is loaded only for documents that hold HTML. */
export const loadRehypeRaw = () => import('rehype-raw').then(m => m.default);

/** True when line 1 opens a frontmatter block, so the YAML parser is worth loading. */
export const mayHaveFrontmatter = (text) => /^---[ \t]*\r?\n/.test(text || '');

/** The element an in-document link such as #evidence points to, given the sanitiser's id prefix. */
export const findAnchorTarget = (root, hash) => {
    if (!root || !hash) return null;
    const id = CSS.escape(decodeURIComponent(hash.replace(/^#/, '')));
    return root.querySelector(`[id="${id}"]`) || root.querySelector(`[id="user-content-${id}"]`);
};
