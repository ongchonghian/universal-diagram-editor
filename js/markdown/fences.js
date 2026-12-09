// Which fenced code blocks in a Markdown document are diagrams, and how each one is drawn.
//
// A block such as ```mermaid or ```plantuml is drawn by the same renderer as the diagram editor:
// Mermaid in the browser, Archify by the editor's own server, and everything else by the Kroki
// server. Kroki also draws languages that have no editor of their own here (D2, DBML, Structurizr
// and others), so those names are listed too.

/**
 * Fence names, mapped to the type the renderer understands and the name shown to the reader.
 * `render` is a DIAGRAM_TYPES key or a Kroki endpoint name.
 */
const FENCE_LANGUAGES = {
    mermaid: { render: 'mermaid', label: 'Mermaid' },
    plantuml: { render: 'plantuml', label: 'PlantUML' },
    puml: { render: 'plantuml', label: 'PlantUML' },
    uml: { render: 'plantuml', label: 'PlantUML' },
    c4plantuml: { render: 'c4plantuml', label: 'C4' },
    c4: { render: 'c4plantuml', label: 'C4' },
    graphviz: { render: 'graphviz', label: 'GraphViz' },
    dot: { render: 'graphviz', label: 'GraphViz' },
    gv: { render: 'graphviz', label: 'GraphViz' },
    ditaa: { render: 'ditaa', label: 'Ditaa' },
    blockdiag: { render: 'blockdiag', label: 'BlockDiag' },
    seqdiag: { render: 'seqdiag', label: 'SeqDiag' },
    actdiag: { render: 'actdiag', label: 'ActDiag' },
    nwdiag: { render: 'nwdiag', label: 'NwDiag' },
    packetdiag: { render: 'packetdiag', label: 'PacketDiag' },
    rackdiag: { render: 'rackdiag', label: 'RackDiag' },
    bytefield: { render: 'bytefield', label: 'Bytefield' },
    erd: { render: 'erd', label: 'ERD' },
    nomnoml: { render: 'nomnoml', label: 'Nomnoml' },
    pikchr: { render: 'pikchr', label: 'Pikchr' },
    svgbob: { render: 'svgbob', label: 'Svgbob' },
    bob: { render: 'svgbob', label: 'Svgbob' },
    vega: { render: 'vega', label: 'Vega' },
    vegalite: { render: 'vegalite', label: 'Vega-Lite' },
    'vega-lite': { render: 'vegalite', label: 'Vega-Lite' },
    wavedrom: { render: 'wavedrom', label: 'WaveDrom' },
    wireviz: { render: 'wireviz', label: 'WireViz' },
    bpmn: { render: 'bpmn', label: 'BPMN' },
    excalidraw: { render: 'excalidraw', label: 'Excalidraw' },
    // Archify returns a whole viewer page instead of an SVG, which DiagramBlock shows in a frame
    archify: { render: 'archify', label: 'Archify' },
    // The same renderer, for a block named after its diagram kind, such as ```lifecycle.
    // The renderer reads the kind from the code's diagram_type, so the name only labels the block.
    // ERD, class and tree are left out: ```erd is Kroki's ERD, and "class" and "tree" are too common.
    architecture: { render: 'archify', label: 'Architecture' },
    workflow: { render: 'archify', label: 'Workflow' },
    sequence: { render: 'archify', label: 'Sequence' },
    dataflow: { render: 'archify', label: 'Data Flow' },
    lifecycle: { render: 'archify', label: 'Lifecycle' },
    timeline: { render: 'archify', label: 'Timeline' },
    waterfall: { render: 'archify', label: 'Waterfall' },
    d2: { render: 'd2', label: 'D2' },
    dbml: { render: 'dbml', label: 'DBML' },
    structurizr: { render: 'structurizr', label: 'Structurizr' },
    tikz: { render: 'tikz', label: 'TikZ' },
    umlet: { render: 'umlet', label: 'UMLet' },
    symbolator: { render: 'symbolator', label: 'Symbolator' }
};

/** The fence names a document can use for a diagram, for help text and the editor's menu. */
export const DIAGRAM_FENCE_NAMES = Object.keys(FENCE_LANGUAGES);

/**
 * The diagram a fence name stands for, or null when the block is ordinary code.
 * Accepts the name with or without the `language-` prefix that Markdown renderers add.
 * @returns {{ render: string, label: string, lang: string } | null}
 */
export const diagramForFence = (name) => {
    const lang = String(name || '').trim().toLowerCase().replace(/^language-/, '').split(/[\s{]/)[0];
    const found = FENCE_LANGUAGES[lang];
    return found ? { ...found, lang } : null;
};

const FENCE_OPEN = /^( {0,3})(`{3,}|~{3,})\s*([^`\s]*)/;

// Every fenced block, with the opening fence's indent and the number of code lines, for replaceFencedCode
const scanFences = (markdown) => {
    const lines = String(markdown || '').split('\n');
    const blocks = [];
    let open = null;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!open) {
            const m = FENCE_OPEN.exec(line);
            // A backtick fence's info string cannot itself contain a backtick
            if (m && !(m[2][0] === '`' && line.slice(m[0].length).includes('`'))) {
                open = { char: m[2][0], size: m[2].length, indent: m[1].length, lang: m[3], fenceLine: i + 1, body: [] };
            }
            continue;
        }
        const close = new RegExp(`^ {0,3}${open.char === '`' ? '`' : '~'}{${open.size},}\\s*$`);
        if (close.test(line)) {
            blocks.push(finish(open));
            open = null;
        } else {
            // Content lines lose up to the opening fence's own indent
            open.body.push(line.replace(new RegExp(`^ {0,${open.indent}}`), ''));
        }
    }
    if (open) blocks.push(finish(open));
    return blocks;
};

/**
 * Every fenced code block in a Markdown document, in order, with the line numbers the editor shows.
 * Follows CommonMark: an opening fence of three or more backticks or tildes, indented by at most
 * three spaces, closed by a fence of the same character that is at least as long. A block left
 * open runs to the end of the document.
 * @returns {Array<{ lang: string, code: string, fenceLine: number, codeLine: number }>}
 *   fenceLine is the opening fence's line; codeLine is the first line of the code (both from 1)
 */
export const findFencedBlocks = (markdown) =>
    scanFences(markdown).map(({ indent, lineCount, ...block }) => block);

const finish = (open) => ({
    lang: open.lang,
    code: open.body.join('\n'),
    fenceLine: open.fenceLine,
    codeLine: open.fenceLine + 1,
    indent: open.indent,
    lineCount: open.body.length
});

/**
 * The document with the code of the fenced block that opens on `fenceLine` replaced by `newCode`.
 * The block must still hold `oldCode`, so a change the writer made since the preview drew the block
 * is never overwritten; otherwise the result is null. The new lines keep the opening fence's indent.
 */
export const replaceFencedCode = (markdown, fenceLine, oldCode, newCode) => {
    const block = scanFences(markdown).find(b => b.fenceLine === Number(fenceLine));
    if (!block || block.code !== oldCode) return null;
    const lines = String(markdown).split('\n');
    const pad = ' '.repeat(block.indent);
    const body = String(newCode).split('\n').map(l => (l ? pad + l : l));
    lines.splice(block.codeLine - 1, block.lineCount, ...body);
    return lines.join('\n');
};

/** The fenced blocks that are diagrams, each with how it is drawn. */
export const findDiagramBlocks = (markdown) =>
    findFencedBlocks(markdown)
        .map(block => ({ ...block, diagram: diagramForFence(block.lang) }))
        .filter(block => block.diagram);
