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
    'layout/boundary-encloses-non-member': 'A boundary box encloses a component outside the boundary'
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
 * `warnings` lists the layout problems that Archify's stricter check found in a diagram it still drew,
 * such as crossing connectors or a label on another connector, as { code, message } pairs.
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
