// Archify diagrams: JSON documents that the Archify renderer turns into a standalone HTML page.
// The renderer needs Node, so the editor's own server runs it (see server/vite-plugin-archify.js).
// This file has no imports, because the browser and that server both load it.

/** The diagram kinds Archify draws, with the name shown beside the notation list. */
export const ARCHIFY_DIAGRAM_LABELS = {
    architecture: 'Architecture',
    workflow: 'Workflow',
    sequence: 'Sequence',
    dataflow: 'Data Flow',
    lifecycle: 'Lifecycle',
    erd: 'Entity Relationship',
    class: 'Class Diagram',
    tree: 'Tree',
    timeline: 'Timeline',
    waterfall: 'Waterfall'
};

export const ARCHIFY_DIAGRAM_TYPES = Object.keys(ARCHIFY_DIAGRAM_LABELS);

export const ARCHIFY_RENDER_PATH = '/api/archify/render';

// The editor's server searches here for box moves that clear a Dataflow diagram's layout problems
export const ARCHIFY_FIX_LAYOUT_PATH = '/api/archify/fix-layout';

export const ARCHIFY_UNAVAILABLE_MESSAGE =
    'Archify diagrams are drawn by the Archify renderer on this computer. Start the editor with "npm run dev" to draw this diagram.';

/** True when a parsed JSON value declares one of Archify's diagram kinds. */
export const isArchifyDocument = (json) =>
    !!json && typeof json === 'object' && !Array.isArray(json) && ARCHIFY_DIAGRAM_TYPES.includes(json.diagram_type);

/** The line a JSON syntax error points to, read from the parser's message. */
const jsonErrorLine = (message, code) => {
    const line = /line (\d+)/i.exec(message);
    if (line) return Number(line[1]);
    const position = /position (\d+)/i.exec(message);
    if (position) return code.slice(0, Number(position[1])).split('\n').length;
    return null;
};

/**
 * Read the diagram kind from Archify code.
 * @returns {{type: string} | {error: string, line: number|null}}
 */
export const readArchifyDocument = (code) => {
    let json;
    try {
        json = JSON.parse(code);
    } catch (e) {
        return { error: `The code is not valid JSON: ${e.message}`, line: jsonErrorLine(e.message, code) };
    }
    if (!isArchifyDocument(json)) {
        const found = json && typeof json === 'object' && typeof json.diagram_type === 'string' ? `"${json.diagram_type}"` : 'missing';
        const at = code.indexOf('"diagram_type"');
        return {
            error: `"diagram_type" must be one of: ${ARCHIFY_DIAGRAM_TYPES.join(', ')}. The value in the code is ${found}.`,
            line: at >= 0 ? code.slice(0, at).split('\n').length : null
        };
    }
    return { type: json.diagram_type };
};

// Short titles for the layout problems Archify's stricter check reports most often, keyed by code
const LAYOUT_PROBLEM_TITLES = {
    'composition/proper-crossing': 'Two connectors cross',
    'composition/label-route-clearance': 'A label touches another connector',
    'composition/label-gap': 'A label has too little room',
    'composition/ambiguous-corridor': 'Two connectors run along the same line',
    'composition/arrowhead-collision': 'Two arrowheads overlap',
    'composition/excessive-route-detour': 'A connector takes a long detour',
    'layout/route-out-of-bounds': 'A connector runs off the page',
    'layout/boundary-encloses-non-member': 'A boundary box encloses a component outside the boundary',
    // Found by the editor's own check (server/shared-box-check.js), not by Archify
    'shared-box/crossing': 'Two connectors that share a box cross',
    'shared-box/side-by-side': 'Two connectors that share a box run side by side'
};

const EDITOR_CHECK = /^shared-box\//;

/**
 * One sentence on where a diagram's warnings come from: Archify's stricter check, which rejected the
 * layout, or the editor's check for connectors that share a box, which Archify accepts.
 */
export const layoutWarningsHint = (warnings) => {
    const fromEditor = warnings.some(w => EDITOR_CHECK.test(w.code));
    const fromArchify = warnings.some(w => !EDITOR_CHECK.test(w.code));
    const rejected = "Archify's stricter layout check rejected this layout, so the diagram is drawn with the standard check.";
    if (!fromEditor) return rejected;
    if (!fromArchify) return "Archify's layout check accepts connectors that overlap beside a box they share, so the editor checks for them.";
    return `${rejected} The editor also found connectors that overlap beside a box they share.`;
};

/** A short title for one of Archify's layout problems, from its code. */
export const layoutProblemTitle = (code) => LAYOUT_PROBLEM_TITLES[code]
    || (/label/.test(code || '') ? 'A label is crowded' : /cross|corridor|route|arrow/.test(code || '') ? 'Connectors overlap' : 'Layout problem');

/** One line that sums up a diagram's layout warnings, such as "2 layout problems to fix". */
export const layoutWarningsSummary = (warnings) =>
    `${warnings.length} layout problem${warnings.length === 1 ? '' : 's'} to fix`;

/** The well-formed { code, message } pairs in a server reply's warnings. */
const readWarnings = (warnings) => (Array.isArray(warnings) ? warnings : [])
    .filter(w => w && typeof w.message === 'string' && w.message.trim())
    .map(w => ({ code: typeof w.code === 'string' ? w.code : 'layout', message: w.message }));

/**
 * Ask the editor's server to draw Archify code.
 * `warnings` lists the layout problems in a diagram that still drew, as { code, message } pairs: those that
 * Archify's stricter check found, such as crossing connectors or a label on another connector, and the
 * Dataflow connectors that overlap beside a box they share, which the editor's own check finds.
 * @returns {Promise<{html: string|null, error: {message: string}|null, errorLine?: number|null, warnings?: {code: string, message: string}[]}>}
 */
export async function renderArchify(code, fetchImpl = globalThis.fetch) {
    const doc = readArchifyDocument(code);
    if (doc.error) return { html: null, error: { message: doc.error }, errorLine: doc.line };

    const unavailable = { html: null, error: { message: ARCHIFY_UNAVAILABLE_MESSAGE } };
    let response;
    try {
        response = await fetchImpl(ARCHIFY_RENDER_PATH, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: code })
        });
    } catch (e) {
        return unavailable;
    }
    // A static host answers this address with a web page, or with "not found"
    if (!(response.headers.get('content-type') || '').includes('application/json')) return unavailable;

    let body;
    try {
        body = await response.json();
    } catch (e) {
        return unavailable;
    }
    if (body.ok && typeof body.html === 'string') return { html: body.html, error: null, warnings: readWarnings(body.warnings) };
    return { html: null, error: { message: body.error || 'Archify could not draw the diagram.' }, errorLine: body.line ?? null };
}

/** True when the editor can search for box moves that clear the code's layout problems: Dataflow diagrams only. */
export const canFixLayout = (code) => readArchifyDocument(code || '').type === 'dataflow';

/**
 * Ask the editor's server to search for box moves that clear a Dataflow diagram's layout problems,
 * with no LLM. `problems` is the number of problems the warning bar shows, which a proposal must reduce.
 * The server only moves boxes between rows inside their stage, and draws every candidate with Archify.
 * @returns {Promise<{status: 'found', code: string, moves: string[], before: number, after: number} | {status: 'none' | 'error', message: string}>}
 */
export async function fixArchifyLayout(code, problems, fetchImpl = globalThis.fetch) {
    let body;
    try {
        const response = await fetchImpl(ARCHIFY_FIX_LAYOUT_PATH, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: code, problems })
        });
        if (!(response.headers.get('content-type') || '').includes('application/json')) {
            return { status: 'error', message: ARCHIFY_UNAVAILABLE_MESSAGE };
        }
        body = await response.json();
    } catch (e) {
        return { status: 'error', message: ARCHIFY_UNAVAILABLE_MESSAGE };
    }
    if (!body.ok) return { status: 'error', message: body.error || 'The editor could not search for a better layout.' };
    if (!body.found || typeof body.code !== 'string') return { status: 'none', message: body.message || 'The editor found no row change that leaves fewer problems.' };
    return {
        status: 'found',
        code: body.code,
        moves: Array.isArray(body.moves) ? body.moves.filter(m => typeof m === 'string') : [],
        before: body.before,
        after: body.after
    };
}

/** One line that sums up a layout proposal, such as "2 moves clear all 3 problems". */
export const layoutFixSummary = ({ moves, before, after }) => {
    const changes = `${moves.length} move${moves.length === 1 ? '' : 's'}`;
    const verb = moves.length === 1 ? 'clears' : 'clear';
    if (after === 0) return before === 1 ? `${changes} ${verb} the problem` : `${changes} ${verb} all ${before} problems`;
    return `${changes} leave${moves.length === 1 ? 's' : ''} ${after} of ${before} problems`;
};
