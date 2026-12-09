// Draws the diagrams inside a Markdown document, and remembers each drawing.
//
// The preview redraws the whole document on every keystroke, and a block can remount when the
// text above it changes. The cache means an unchanged diagram never goes back to the server, and
// it reappears at once with no loading state.
import { rendererAdapter } from '../services/RendererAdapter.js';
import { ARCHIFY_UNAVAILABLE_MESSAGE } from '../services/archify.js';

const MAX_ENTRIES = 80;
const NETWORK_ERROR = /failed to fetch|fetch failed|networkerror|load failed|network request failed|^HTTP (429|5\d\d)\b/i;

/** Finished drawings, newest last: key -> { svg, html, error, errorLine } */
const done = new Map();
/** Drawings in progress: key -> Promise */
const pending = new Map();

const keyOf = (render, code) => `${render}\u0000${code}`;

/** Kroki's C4 endpoint needs the PlantUML start and end lines; a reader may leave them out. */
const sourceFor = (render, code) => (
    render === 'c4plantuml' && !/@startuml/.test(code) ? `@startuml\n${code}\n@enduml` : code
);

/** A drawing already in the cache, or undefined. */
export const cachedDiagram = (render, code) => {
    const key = keyOf(render, code);
    const hit = done.get(key);
    if (hit) {
        // Refresh its place, so the oldest unused drawing leaves first
        done.delete(key);
        done.set(key, hit);
    }
    return hit;
};

/**
 * Draw a diagram, or return the drawing already made for the same code.
 * @param {string} render  the renderer type from diagramForFence
 * @returns {Promise<{ svg: string|null, html: string|null, error: string|null, errorLine: number|null, warnings: {code: string, message: string}[] }>}
 *   html is a whole page, which Archify returns instead of an SVG.
 *   warnings lists the layout problems Archify found in a diagram it still drew.
 *   errorLine counts from the first line of the diagram's code
 */
export const renderDiagram = (render, code) => {
    const key = keyOf(render, code);
    const hit = cachedDiagram(render, code);
    if (hit) return Promise.resolve(hit);
    if (pending.has(key)) return pending.get(key);

    const source = sourceFor(render, code);
    const work = rendererAdapter.render(source, render)
        .then((result) => {
            const message = result.error?.message || null;
            const wrapped = source !== code;
            const svg = result.svg || null;
            const html = result.html || null;
            const drawing = {
                svg,
                html,
                error: message || (svg || html ? null : 'The diagram server returned no drawing.'),
                errorLine: result.errorLine ? result.errorLine - (wrapped ? 1 : 0) : null,
                warnings: result.warnings || []
            };
            // A dropped connection is not a fault in the code, so the next attempt tries again.
            // The same goes for a missing Archify renderer, which starts with the editor's server.
            if (!message || !(NETWORK_ERROR.test(message) || message === ARCHIFY_UNAVAILABLE_MESSAGE)) {
                done.set(key, drawing);
                while (done.size > MAX_ENTRIES) done.delete(done.keys().next().value);
            }
            return drawing;
        })
        .catch((e) => ({ svg: null, html: null, error: e?.message || String(e), errorLine: null, warnings: [] }))
        .finally(() => pending.delete(key));
    pending.set(key, work);
    return work;
};

/** Forget every drawing, for example after the Kroki server address changes. */
export const clearDiagramCache = () => {
    done.clear();
    pending.clear();
};
