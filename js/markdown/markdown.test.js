import { describe, it, expect } from 'vitest';
import { DIAGRAM_FENCE_NAMES, diagramForFence, findFencedBlocks, findDiagramBlocks, replaceFencedCode } from './fences.js';
import { toggleWrap, insertLink, toggleLinePrefix, setHeading, insertBlock, toggleTaskAt, tableBlock } from './format.js';

// A selection written into the text: [ and ] mark its ends, | marks a cursor
const sel = (marked) => {
    const cursor = marked.indexOf('|');
    if (cursor !== -1) return { value: marked.replace('|', ''), start: cursor, end: cursor };
    const start = marked.indexOf('[');
    const end = marked.indexOf(']') - 1;
    return { value: marked.replace('[', '').replace(']', ''), start, end };
};
const show = ({ value, start, end }) => (start === end
    ? value.slice(0, start) + '|' + value.slice(start)
    : value.slice(0, start) + '[' + value.slice(start, end) + ']' + value.slice(end));

describe('diagram fences', () => {
    it('recognises diagram languages and their aliases', () => {
        expect(diagramForFence('mermaid')).toMatchObject({ render: 'mermaid', label: 'Mermaid' });
        expect(diagramForFence('language-puml')).toMatchObject({ render: 'plantuml' });
        expect(diagramForFence('dot')).toMatchObject({ render: 'graphviz' });
        expect(diagramForFence('vega-lite')).toMatchObject({ render: 'vegalite' });
        expect(diagramForFence('D2')).toMatchObject({ render: 'd2' });
        expect(diagramForFence('c4')).toMatchObject({ render: 'c4plantuml' });
    });

    it('draws ```archify blocks with the Archify renderer', () => {
        expect(diagramForFence('archify')).toEqual({ render: 'archify', label: 'Archify', lang: 'archify' });
        expect(diagramForFence('language-Archify')).toMatchObject({ render: 'archify' });
        expect(DIAGRAM_FENCE_NAMES).toContain('archify');
        expect(findDiagramBlocks('# Plan\n\n```archify\n{ "diagram_type": "lifecycle" }\n```\n')).toEqual([{
            lang: 'archify', code: '{ "diagram_type": "lifecycle" }', fenceLine: 3, codeLine: 4,
            diagram: { render: 'archify', label: 'Archify', lang: 'archify' }
        }]);
    });

    it('draws a block named after an Archify diagram kind with the Archify renderer', () => {
        expect(diagramForFence('lifecycle')).toEqual({ render: 'archify', label: 'Lifecycle', lang: 'lifecycle' });
        for (const kind of ['architecture', 'workflow', 'sequence', 'dataflow', 'timeline', 'waterfall']) {
            expect(diagramForFence(kind)).toMatchObject({ render: 'archify' });
            expect(DIAGRAM_FENCE_NAMES).toContain(kind);
        }
        // ```erd stays Kroki's ERD; "class" and "tree" stay ordinary code
        expect(diagramForFence('erd')).toMatchObject({ render: 'erd' });
        expect(diagramForFence('class')).toBeNull();
        expect(diagramForFence('tree')).toBeNull();
    });

    it('treats other languages as ordinary code', () => {
        expect(diagramForFence('js')).toBeNull();
        expect(diagramForFence('')).toBeNull();
        expect(diagramForFence(undefined)).toBeNull();
    });

    it('finds fenced blocks with their line numbers', () => {
        const doc = '# Title\n\n```mermaid\ngraph TD\n  A --> B\n```\n\nText\n\n~~~js\nlet a = 1;\n~~~\n';
        const blocks = findFencedBlocks(doc);
        expect(blocks).toEqual([
            { lang: 'mermaid', code: 'graph TD\n  A --> B', fenceLine: 3, codeLine: 4 },
            { lang: 'js', code: 'let a = 1;', fenceLine: 10, codeLine: 11 }
        ]);
        expect(findDiagramBlocks(doc).map(b => b.diagram.render)).toEqual(['mermaid']);
    });

    it('closes a fence only with the same character, at least as long', () => {
        const doc = '````md\n```mermaid\ngraph TD\n```\n````';
        const blocks = findFencedBlocks(doc);
        expect(blocks).toHaveLength(1);
        expect(blocks[0].lang).toBe('md');
        expect(blocks[0].code).toBe('```mermaid\ngraph TD\n```');
    });

    it('runs an unclosed fence to the end of the document', () => {
        expect(findFencedBlocks('```dot\ndigraph { a -> b }')).toEqual([
            { lang: 'dot', code: 'digraph { a -> b }', fenceLine: 1, codeLine: 2 }
        ]);
    });
});

describe('formatting commands', () => {
    it('wraps the selection in bold, and unwraps it again', () => {
        const bold = toggleWrap(sel('Make [this] stand out'), '**');
        expect(show(bold)).toBe('Make **[this]** stand out');
        expect(show(toggleWrap(bold, '**'))).toBe('Make [this] stand out');
    });

    it('unwraps a selection that includes the markers', () => {
        expect(show(toggleWrap(sel('A [*word*] here'), '*'))).toBe('A [word] here');
    });

    it('inserts a placeholder when nothing is selected', () => {
        expect(show(toggleWrap(sel('Say |'), '`', 'code'))).toBe('Say `[code]`');
    });

    it('keeps selected spaces outside the markers', () => {
        expect(show(toggleWrap(sel('A[bold ]word'), '**'))).toBe('A**[bold]** word');
    });

    it('makes a link and selects the address', () => {
        expect(show(insertLink(sel('See [the guide] now')))).toBe('See [the guide]([https://]) now');
        expect(show(insertLink(sel('[https://example.com]')))).toBe('[[link text]](https://example.com)');
    });

    it('adds and removes list prefixes on every selected line', () => {
        const listed = toggleLinePrefix(sel('[One\nTwo]'), 'bullet');
        expect(listed.value).toBe('- One\n- Two');
        expect(toggleLinePrefix(listed, 'bullet').value).toBe('One\nTwo');
    });

    it('numbers lines in order and swaps one kind of list for another', () => {
        expect(toggleLinePrefix(sel('[- One\n- Two]'), 'numbered').value).toBe('1. One\n2. Two');
        expect(toggleLinePrefix(sel('[1. One]'), 'task').value).toBe('- [ ] One');
    });

    it('keeps the cursor on the same text when a prefix is added', () => {
        expect(show(toggleLinePrefix(sel('Quo|te'), 'quote'))).toBe('> Quo|te');
    });

    it('sets a heading level, and clears it when the level is chosen again', () => {
        const h2 = setHeading(sel('Intro|'), 2);
        expect(show(h2)).toBe('## Intro|');
        expect(setHeading(h2, 3).value).toBe('### Intro');
        expect(setHeading(h2, 2).value).toBe('Intro');
    });

    it('inserts a block with blank lines around it and selects its placeholder', () => {
        const result = insertBlock(sel('Text above|\nText below'), '```mermaid\n$0graph TD$0\n```');
        expect(show(result)).toBe('Text above\n\n```mermaid\n[graph TD]\n```\n\nText below');
    });

    it('replaces an empty line with the block', () => {
        expect(insertBlock(sel('Para\n\n|\n\nNext'), '---').value).toBe('Para\n\n---\n\nNext');
        expect(insertBlock(sel('|'), '---').value).toBe('---\n');
    });

    it('builds a table whose first header cell is selected', () => {
        const result = insertBlock(sel('|'), tableBlock(2, 1));
        expect(show(result)).toBe('| [Column 1] | Column 2 |\n| --- | --- |\n|     |     |\n');
    });

    it('ticks and clears task boxes by line', () => {
        const doc = '- [ ] Write\n- [x] Review\nPlain line';
        expect(toggleTaskAt(doc, 1)).toBe('- [x] Write\n- [x] Review\nPlain line');
        expect(toggleTaskAt(doc, 2)).toBe('- [ ] Write\n- [ ] Review\nPlain line');
        expect(toggleTaskAt(doc, 3)).toBe(doc);
        expect(toggleTaskAt(doc, 9)).toBe(doc);
    });
});

describe('opening a Markdown file', () => {
    it('keeps a .md file as Markdown even when its code blocks hold diagram code', async () => {
        const { rendererAdapter } = await import('../services/RendererAdapter.js');
        const content = '# Plan\n\n```mermaid\nflowchart TD\n  A --> B\n```\n';
        expect(rendererAdapter.detectType('plan.md', content, 'bpmn')).toBe('markdown');
        expect(rendererAdapter.detectType('flow.mmd', 'flowchart TD\n  A --> B', 'bpmn')).toBe('mermaid');
    });
});

describe('replaceFencedCode', () => {
    const doc = ['# Title', '', '```dataflow', '{', '  "row": 1', '}', '```', '', 'After'].join('\n');

    it('replaces the code of the block that opens on the given line, and keeps the rest', () => {
        const next = replaceFencedCode(doc, 3, '{\n  "row": 1\n}', '{\n  "row": 0,\n  "stage": 2\n}');
        expect(next).toBe(['# Title', '', '```dataflow', '{', '  "row": 0,', '  "stage": 2', '}', '```', '', 'After'].join('\n'));
    });

    it('accepts the line as the string the preview reads from data-line', () => {
        expect(replaceFencedCode(doc, '3', '{\n  "row": 1\n}', '{}')).toContain('```dataflow\n{}\n```');
    });

    it('leaves a block alone when its code has changed, or when no block opens on the line', () => {
        expect(replaceFencedCode(doc, 3, '{ "row": 2 }', '{}')).toBeNull();
        expect(replaceFencedCode(doc, 4, '{\n  "row": 1\n}', '{}')).toBeNull();
    });

    it('keeps the opening fence\'s indent on each new line', () => {
        const listed = ['- Item', '', '  ```dataflow', '  {', '  }', '  ```'].join('\n');
        expect(replaceFencedCode(listed, 3, '{\n}', '{\n  "a": 1\n}')).toBe(['- Item', '', '  ```dataflow', '  {', '    "a": 1', '  }', '  ```'].join('\n'));
    });
});
