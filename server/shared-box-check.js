// Finds Dataflow connectors that cross, or run side by side, beside a box they share.
// Archify's stricter layout check skips every pair of connectors that share a box, so it accepts
// these layouts. The editor measures them in the layout that Archify reports, and shows them as warnings.

export const SHARED_BOX_CROSSING = 'shared-box/crossing';
export const SHARED_BOX_SIDE_BY_SIDE = 'shared-box/side-by-side';

// Two parallel lines closer than this look like one thick line.
const SIDE_BY_SIDE_GAP_PX = 8;
// Lines this close or closer are one shared stem, which Archify draws on purpose for connectors that fan out.
const SHARED_STEM_GAP_PX = 0.5;
// A shorter side-by-side stretch is a corner, not a run.
const SIDE_BY_SIDE_LENGTH_PX = 16;
// A crossing this close to the end of a segment is where two lines meet at a port.
const END_TOLERANCE_PX = 1;

const isPoint = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);

const segmentsOf = (points) => points.slice(1).map((end, i) => [points[i], end]);

/** The point where two segments cross, away from both segments' ends, or null. */
export const crossingPoint = ([a, b], [c, d]) => {
    const r = [b[0] - a[0], b[1] - a[1]];
    const s = [d[0] - c[0], d[1] - c[1]];
    const denom = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(denom) < 1e-9) return null;
    const qp = [c[0] - a[0], c[1] - a[1]];
    const t = (qp[0] * s[1] - qp[1] * s[0]) / denom;
    const u = (qp[0] * r[1] - qp[1] * r[0]) / denom;
    const lengthR = Math.hypot(...r), lengthS = Math.hypot(...s);
    const inside = (k, length) => k * length > END_TOLERANCE_PX && (1 - k) * length > END_TOLERANCE_PX;
    return inside(t, lengthR) && inside(u, lengthS) ? [a[0] + t * r[0], a[1] + t * r[1]] : null;
};

/** How far two horizontal or two vertical segments run side by side, and how far apart they are. */
export const sideBySide = ([a, b], [c, d]) => {
    const horizontal = (p, q) => p[1] === q[1] && p[0] !== q[0];
    const vertical = (p, q) => p[0] === q[0] && p[1] !== q[1];
    let along, across;
    if (horizontal(a, b) && horizontal(c, d)) [along, across] = [0, 1];
    else if (vertical(a, b) && vertical(c, d)) [along, across] = [1, 0];
    else return null;
    const low = Math.max(Math.min(a[along], b[along]), Math.min(c[along], d[along]));
    const high = Math.min(Math.max(a[along], b[along]), Math.max(c[along], d[along]));
    return { gap: Math.abs(a[across] - c[across]), length: high - low };
};

const name = (edge) => (edge.label ? `"${edge.label}"` : `the connector ${edge.id || ''}`.trim());

/**
 * Warnings for Dataflow connectors that share a box and cross, or run side by side, in a layout
 * from `archify validate dataflow <file> --layout-json`.
 * @returns {{code: string, message: string}[]}
 */
export function sharedBoxWarnings(layout) {
    const boxes = new Map((layout?.nodes || []).map(n => [n.id, n.label || n.id]));
    const edges = (layout?.edges || []).filter(e => Array.isArray(e.points) && e.points.length >= 2 && e.points.every(isPoint));
    const box = (id) => boxes.get(id) || id;
    const route = (edge) => `${name(edge)} (${box(edge.from)} → ${box(edge.to)})`;
    const warnings = [];

    for (let i = 0; i < edges.length; i++) {
        for (let j = i + 1; j < edges.length; j++) {
            const left = edges[i], right = edges[j];
            const shared = [left.from, left.to].filter(id => id === right.from || id === right.to);
            if (!shared.length) continue;
            const where = left.from === right.from ? `leave ${box(left.from)}`
                : left.to === right.to ? `enter ${box(left.to)}`
                : `meet at ${box(shared[0])}`;

            let crossings = 0, longest = null;
            for (const a of segmentsOf(left.points)) {
                for (const b of segmentsOf(right.points)) {
                    if (crossingPoint(a, b)) crossings++;
                    const run = sideBySide(a, b);
                    if (run && run.gap > SHARED_STEM_GAP_PX && run.gap < SIDE_BY_SIDE_GAP_PX && run.length >= SIDE_BY_SIDE_LENGTH_PX
                        && (!longest || run.length > longest.length)) longest = run;
                }
            }
            const fix = `Move a box to another stage or row, so the two connectors ${where} on separate paths.`;
            if (crossings) {
                const times = crossings === 1 ? 'once' : crossings === 2 ? 'twice' : `${crossings} times`;
                warnings.push({
                    code: SHARED_BOX_CROSSING,
                    message: `${route(left)} crosses ${route(right)} ${times}. ${fix}`
                });
            } else if (longest) {
                warnings.push({
                    code: SHARED_BOX_SIDE_BY_SIDE,
                    message: `${route(left)} runs ${longest.gap.toFixed(1)} px beside ${route(right)} for ${Math.round(longest.length)} px. ${fix}`
                });
            }
        }
    }
    return warnings;
}
