// Markdown formatting commands for the editor's toolbar and keyboard shortcuts.
//
// Each command takes the document and the selection as character offsets, and returns the new
// document and the new selection. The commands never touch the editor, so they are easy to test;
// MarkdownToolbar applies the result to Monaco as one undo step.

/** @typedef {{ value: string, start: number, end: number }} TextState */

const lineStartOf = (value, offset) => value.lastIndexOf('\n', offset - 1) + 1;
const lineEndOf = (value, offset) => {
    const end = value.indexOf('\n', offset);
    return end === -1 ? value.length : end;
};

/**
 * Wrap the selection in a marker such as ** or `, or remove the marker when the selection
 * already has one. With nothing selected, insert the marker around a placeholder and select it.
 * @returns {TextState}
 */
export const toggleWrap = ({ value, start, end }, marker, placeholder = 'text') => {
    const m = marker.length;
    const selected = value.slice(start, end);

    // The marker sits just outside the selection: **|bold|**
    if (value.slice(start - m, start) === marker && value.slice(end, end + m) === marker
        && !(marker === '*' && (value[start - m - 1] === '*' || value[end + m] === '*'))) {
        return {
            value: value.slice(0, start - m) + selected + value.slice(end + m),
            start: start - m,
            end: end - m
        };
    }
    // The selection includes the marker: |**bold**|
    if (selected.length >= 2 * m && selected.startsWith(marker) && selected.endsWith(marker)
        && !(marker === '*' && selected.startsWith('**') && !selected.startsWith('***'))) {
        const inner = selected.slice(m, selected.length - m);
        return { value: value.slice(0, start) + inner + value.slice(end), start, end: start + inner.length };
    }

    const text = selected || placeholder;
    // Keep spaces the user selected by accident outside the markers, so **bold ** stays valid
    const lead = text.match(/^\s*/)[0];
    const trail = text.slice(lead.length).match(/\s*$/)[0];
    const core = text.slice(lead.length, text.length - trail.length) || placeholder;
    const inserted = `${lead}${marker}${core}${marker}${trail}`;
    const coreStart = start + lead.length + m;
    return {
        value: value.slice(0, start) + inserted + value.slice(end),
        start: coreStart,
        end: coreStart + core.length
    };
};

/**
 * Turn the selection into a link. Selected text becomes the link text and the address is
 * selected, ready to paste over. A selected address becomes the target instead.
 * @returns {TextState}
 */
export const insertLink = ({ value, start, end }) => {
    const selected = value.slice(start, end);
    if (/^(https?:\/\/|mailto:|#|\/)\S*$/i.test(selected.trim()) && selected.trim()) {
        const inserted = `[link text](${selected.trim()})`;
        return { value: value.slice(0, start) + inserted + value.slice(end), start: start + 1, end: start + 10 };
    }
    const text = selected || 'link text';
    const inserted = `[${text}](https://)`;
    const urlStart = start + text.length + 3;
    return { value: value.slice(0, start) + inserted + value.slice(end), start: urlStart, end: urlStart + 8 };
};

const LIST_MARKER = /^(\s*)([-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)/;
const PREFIX_RULES = {
    // Each rule: the pattern that shows a line already has the prefix, and how to add it
    bullet: { has: /^\s*[-*+]\s+(?!\[[ xX]\])/, add: () => '- ' },
    numbered: { has: /^\s*\d+[.)]\s+/, add: (i) => `${i + 1}. ` },
    task: { has: /^\s*[-*+]\s+\[[ xX]\]\s+/, add: () => '- [ ] ' },
    quote: { has: /^\s*>\s?/, add: () => '> ' }
};

/**
 * Add a line prefix to every line the selection touches: a bullet, number, task box or quote mark.
 * When every line already has that prefix, remove it instead. A line with another kind of list
 * marker swaps to the new one, so a bullet list becomes a numbered list in one step.
 * @param {'bullet'|'numbered'|'task'|'quote'} kind
 * @returns {TextState}
 */
export const toggleLinePrefix = ({ value, start, end }, kind) => {
    const rule = PREFIX_RULES[kind];
    const from = lineStartOf(value, start);
    // A selection that ends at the very start of a line does not include that line
    const to = lineEndOf(value, end > start && value[end - 1] === '\n' ? end - 1 : end);
    const lines = value.slice(from, to).split('\n');
    const content = lines.filter(l => l.trim());
    const removing = content.length > 0 && content.every(l => rule.has.test(l));

    let n = 0;
    const next = lines.map(line => {
        if (!line.trim() && lines.length > 1) return line;
        if (removing) return line.replace(rule.has, (match) => match.match(/^\s*/)[0]);
        const indent = line.match(/^\s*/)[0];
        let body = line.slice(indent.length);
        if (kind !== 'quote') body = body.replace(LIST_MARKER, '');
        return `${indent}${rule.add(n++)}${body}`;
    });
    const replaced = next.join('\n');
    const result = value.slice(0, from) + replaced + value.slice(to);
    if (lines.length === 1) {
        // Keep the cursor on the same text, wherever the prefix moved it
        const shift = replaced.length - lines[0].length;
        return { value: result, start: Math.max(start + shift, from), end: Math.max(end + shift, from) };
    }
    return { value: result, start: from, end: from + replaced.length };
};

/**
 * Make the current line a heading of the given level (1 to 6), or plain text at level 0.
 * Choosing the level the line already has turns the heading back into plain text.
 * @returns {TextState}
 */
export const setHeading = ({ value, start, end }, level) => {
    const from = lineStartOf(value, start);
    const to = lineEndOf(value, start);
    const line = value.slice(from, to);
    const current = (line.match(/^(#{1,6})\s/) || [])[1]?.length || 0;
    const body = line.replace(/^#{1,6}\s+/, '');
    const target = current === level ? 0 : level;
    const replaced = target ? `${'#'.repeat(target)} ${body}` : body;
    const shift = replaced.length - line.length;
    return {
        value: value.slice(0, from) + replaced + value.slice(to),
        start: Math.max(start + shift, from + (target ? target + 1 : 0)),
        end: Math.max(end + shift, from + (target ? target + 1 : 0))
    };
};

/**
 * Insert a block (a table, code block, diagram or rule) on lines of its own, with a blank line
 * before and after it so Markdown reads it as a separate block.
 * @param {string} block  the block's text; the first `$0…$0` pair, if any, marks the text to select
 * @returns {TextState}
 */
export const insertBlock = ({ value, start, end }, block) => {
    let text = block;
    let selStart = -1;
    let selEnd = -1;
    const first = text.indexOf('$0');
    if (first !== -1) {
        const second = text.indexOf('$0', first + 2);
        text = text.replace('$0', '');
        selStart = first;
        selEnd = second === -1 ? first : second - 2;
        text = text.replace('$0', '');
    }

    // Insert after the line the selection ends on; an empty line is replaced by the block
    const lineStart = lineStartOf(value, end);
    const lineEnd = lineEndOf(value, end);
    const lineIsEmpty = !value.slice(lineStart, lineEnd).trim();
    const before = value.slice(0, lineIsEmpty ? lineStart : lineEnd);
    const after = value.slice(lineEnd);

    // A blank line must separate the block from the text on either side
    const gapBefore = !before.trim() ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    const gapAfter = after === '' ? '\n' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';

    const inserted = gapBefore + text + gapAfter;
    const base = before.length + gapBefore.length;
    const caret = selStart === -1 ? base + text.length : base + selStart;
    return {
        value: before + inserted + after,
        start: caret,
        end: selStart === -1 ? caret : base + selEnd
    };
};

/**
 * Tick or clear the task box on a line, as when the reader selects the box in the preview.
 * @param {number} lineNumber  from 1, as the editor counts lines
 * @returns {string} the new document, or the same document when the line has no task box
 */
export const toggleTaskAt = (value, lineNumber) => {
    const lines = value.split('\n');
    const index = lineNumber - 1;
    const line = lines[index];
    if (line === undefined) return value;
    const m = /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/.exec(line);
    if (!m) return value;
    lines[index] = m[1] + (m[2] === ' ' ? 'x' : ' ') + m[3] + line.slice(m[0].length);
    return lines.join('\n');
};

/** A table with the given number of columns and body rows, its first header cell selected. */
export const tableBlock = (columns = 3, rows = 2) => {
    const header = Array.from({ length: columns }, (_, i) => (i === 0 ? '$0Column 1$0' : `Column ${i + 1}`));
    const rule = Array.from({ length: columns }, () => '---');
    const body = Array.from({ length: rows }, () => Array.from({ length: columns }, () => '   '));
    const row = (cells) => `| ${cells.join(' | ')} |`;
    return [row(header), row(rule), ...body.map(row)].join('\n');
};
