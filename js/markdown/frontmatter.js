import { parseDocument, isMap, isSeq, isScalar, isAlias } from 'yaml';

// The same rule as remark-frontmatter: a line of three dashes on line 1 opens the block,
// and the next line of three dashes closes it
const FENCE = /^---[ \t]*$/;

/** A YAML comment without its # and spaces, or null. */
const cleanComment = (comment) => {
    const text = (comment || '').replace(/^\s*#\s?/gm, '').trim();
    return text || null;
};

/** One YAML node as plain data the Properties panel can draw. */
const toValue = (node) => {
    if (node == null) return { kind: 'empty' };
    if (isAlias(node)) return { kind: 'scalar', value: `*${node.source}`, comment: cleanComment(node.comment) };
    if (isScalar(node)) {
        const empty = node.value === null || node.value === '';
        return empty
            ? { kind: 'empty', comment: cleanComment(node.comment) }
            : { kind: 'scalar', value: node.value, comment: cleanComment(node.comment) };
    }
    if (isSeq(node)) {
        return node.items.length
            ? { kind: 'list', items: node.items.map(toValue), comment: cleanComment(node.comment) }
            : { kind: 'empty', comment: cleanComment(node.comment) };
    }
    if (isMap(node)) return { kind: 'map', entries: node.items.map(toEntry), comment: cleanComment(node.comment) };
    return { kind: 'scalar', value: String(node) };
};

const toEntry = (pair) => {
    const key = isScalar(pair.key) ? String(pair.key.value) : String(pair.key);
    return { key, value: toValue(pair.value) };
};

/**
 * Find the YAML frontmatter at the top of a Markdown document.
 *
 * @param {string} markdown
 * @returns {null | { raw: string, endLine: number, entries: Array, error: string|null }}
 *   null when the document has no frontmatter. endLine is the line of the closing fence, from 1.
 *   entries holds the top-level fields; error is set, and entries is empty, when the YAML is invalid.
 */
export const findFrontmatter = (markdown) => {
    const lines = (markdown || '').split(/\r?\n/);
    if (!FENCE.test(lines[0])) return null;
    const close = lines.findIndex((line, i) => i > 0 && FENCE.test(line));
    if (close === -1) return null;

    const raw = lines.slice(1, close).join('\n');
    const result = { raw, endLine: close + 1, entries: [], error: null };
    if (!raw.trim()) return result;

    const doc = parseDocument(raw);
    if (doc.errors.length) {
        result.error = doc.errors[0].message.split('\n')[0];
        return result;
    }
    if (isMap(doc.contents)) {
        result.entries = doc.contents.items.map(toEntry);
    } else {
        // Frontmatter that is a single value or a list, not a set of fields
        result.entries = [{ key: 'value', value: toValue(doc.contents) }];
    }
    return result;
};
