// Searches for box moves that clear the layout problems in a Dataflow diagram, without an LLM.
// Each candidate is drawn by Archify, so a proposal always passes Archify's own checks.
// The search only moves boxes between rows inside their stage: a stage says what a box does,
// so moving a box to another stage would change what the diagram means.
import { sharedBoxWarnings } from './shared-box-check.js';

// A layout problem outweighs any amount of tidiness
const PROBLEM_COST = 1000;
// A connector that runs this close along a box it does not connect to looks as if it belongs to that box
const HUG_GAP_PX = 20;
const HUG_LENGTH_PX = 24;
const HUG_COST = 100;
// Archify draws a short shared stem on purpose when connectors fan out; a long one hides where each goes
const LONG_STEM_PX = 60;
const LONG_STEM_COST = 100;
// A flow that runs up the page inside one stage reads against the page
const UPWARD_COST = 30;
const BEND_COST = 5;
const LENGTH_COST = 0.02;
// Each move changes the author's diagram, so fewer moves win a tie
const MOVE_COST = 10;

const isPoint = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const segmentsOf = (points) => points.slice(1).map((end, i) => [points[i], end]);
const overlap = (a1, a2, b1, b2) => Math.min(Math.max(a1, a2), Math.max(b1, b2)) - Math.max(Math.min(a1, a2), Math.min(b1, b2));

/** The gap between a segment and a box side it runs along, and how far it runs beside the box, or null. */
const besideBox = ([a, b], box) => {
    const right = box.x + box.width, bottom = box.y + box.height;
    if (a[0] === b[0]) {
        const x = a[0];
        const gap = x < box.x ? box.x - x : x > right ? x - right : 0;
        return { gap, length: overlap(a[1], b[1], box.y, bottom) };
    }
    if (a[1] === b[1]) {
        const y = a[1];
        const gap = y < box.y ? box.y - y : y > bottom ? y - bottom : 0;
        return { gap, length: overlap(a[0], b[0], box.x, right) };
    }
    return null;
};

/**
 * How good a Dataflow layout from `archify validate --layout-json` looks, lower being better.
 * `problems` counts the connectors that overlap beside a box they share. `penalty` adds the
 * things that make a layout hard to read without breaking a rule: a connector that hugs a box
 * it does not connect to, a long stem that two connectors to different boxes share, a flow that
 * runs up the page inside one stage, and every bend and pixel of route.
 */
export function layoutScore(layout) {
    const boxes = (layout?.nodes || []).filter(n => [n.x, n.y, n.width, n.height].every(Number.isFinite));
    const byId = new Map(boxes.map(b => [b.id, b]));
    const edges = (layout?.edges || []).filter(e => Array.isArray(e.points) && e.points.length >= 2 && e.points.every(isPoint));
    const problems = sharedBoxWarnings(layout).length;
    let penalty = 0;

    for (const edge of edges) {
        const segments = segmentsOf(edge.points);
        penalty += (edge.points.length - 2) * BEND_COST;
        penalty += segments.reduce((sum, [a, b]) => sum + Math.hypot(b[0] - a[0], b[1] - a[1]), 0) * LENGTH_COST;
        for (const box of boxes) {
            if (box.id === edge.from || box.id === edge.to) continue;
            const hugs = segments.some(s => {
                const run = besideBox(s, box);
                return run && run.gap > 0 && run.gap <= HUG_GAP_PX && run.length >= HUG_LENGTH_PX;
            });
            if (hugs) penalty += HUG_COST;
        }
        const from = byId.get(edge.from), to = byId.get(edge.to);
        if (from && to && Math.abs((from.x + from.width / 2) - (to.x + to.width / 2)) < 1 && to.y < from.y) penalty += UPWARD_COST;
    }

    for (let i = 0; i < edges.length; i++) {
        for (let j = i + 1; j < edges.length; j++) {
            const left = edges[i], right = edges[j];
            const shares = [left.from, left.to].some(id => id === right.from || id === right.to);
            const sameEnds = (left.from === right.from && left.to === right.to) || (left.from === right.to && left.to === right.from);
            if (!shares || sameEnds) continue;
            const stem = segmentsOf(left.points).some(([a, b]) => segmentsOf(right.points).some(([c, d]) => {
                if (a[0] === b[0] && c[0] === d[0] && Math.abs(a[0] - c[0]) <= 0.5) return overlap(a[1], b[1], c[1], d[1]) > LONG_STEM_PX;
                if (a[1] === b[1] && c[1] === d[1] && Math.abs(a[1] - c[1]) <= 0.5) return overlap(a[0], b[0], c[0], d[0]) > LONG_STEM_PX;
                return false;
            }));
            if (stem) penalty += LONG_STEM_COST;
        }
    }
    return { problems, penalty, total: problems * PROBLEM_COST + penalty };
}

const boxName = (node) => node.label || node.id;
const rowsText = (rows) => ({ 1: 'one row', 2: 'two rows', 3: 'three rows' }[rows] || `${rows} rows`);

/**
 * The single moves the search tries: each box with a row moves up or down one or two rows inside
 * its stage, or swaps with the box already in that row. Boxes without a row are left where Archify puts them.
 */
export function moveCandidates(doc) {
    const nodes = (doc?.nodes || []).filter(n => Number.isInteger(n.stage) && Number.isInteger(n.row) && n.row >= 0);
    if (!nodes.length) return [];
    const lastRow = Math.max(...nodes.map(n => n.row)) + 1;
    const moves = [];
    const seen = new Set();
    for (const node of nodes) {
        for (const step of [-1, 1, -2, 2]) {
            const row = node.row + step;
            if (row < 0 || row > lastRow) continue;
            const other = nodes.find(n => n !== node && n.stage === node.stage && n.row === row);
            const key = other ? ['swap', ...[node.id, other.id].sort()].join('\u0000') : `${node.id}\u0000${row}`;
            if (seen.has(key)) continue;
            seen.add(key);
            moves.push({
                description: other
                    ? `Swap ${boxName(node)} and ${boxName(other)}`
                    : `Move ${boxName(node)} ${step < 0 ? 'up' : 'down'} ${rowsText(Math.abs(step))}`,
                apply: (draft) => {
                    const a = draft.nodes.find(n => n.id === node.id);
                    if (other) draft.nodes.find(n => n.id === other.id).row = a.row;
                    a.row = row;
                }
            });
        }
    }
    return moves;
}

const inBatches = async (items, size, work) => {
    const results = new Array(items.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
        while (next < items.length) {
            const index = next++;
            results[index] = await work(items[index]);
        }
    }));
    return results;
};

/**
 * Greedy search for box moves that leave fewer layout problems.
 * `layoutOf(doc)` draws a candidate with Archify and returns its layout, or null when Archify rejects it.
 * `problemsNow` is the number of problems the editor shows for the current drawing. A proposal must
 * leave fewer, because Archify rejects every candidate that its own stricter check would warn about.
 * @returns {Promise<{doc: object, moves: string[], before: number, after: number} | null>}
 */
export async function searchLayout(doc, { layoutOf, problemsNow, maxMoves = 4, concurrency = 6, deadline = Infinity }) {
    let current = { doc, moves: [], score: null };
    const startLayout = await layoutOf(doc);
    if (startLayout) current.score = layoutScore(startLayout);
    const before = problemsNow ?? current.score?.problems ?? 0;
    // A drawing that only the standard check accepts has Archify's problems too: count every one the editor shows
    if (!current.score) current.score = { problems: before, penalty: Infinity, total: Infinity };

    while (current.moves.length < maxMoves && Date.now() < deadline) {
        const candidates = moveCandidates(current.doc);
        const scored = await inBatches(candidates, concurrency, async (move) => {
            if (Date.now() >= deadline) return null;
            const draft = structuredClone(current.doc);
            move.apply(draft);
            const layout = await layoutOf(draft);
            if (!layout) return null;
            const score = layoutScore(layout);
            return { doc: draft, moves: [...current.moves, move.description], score: { ...score, total: score.total + (current.moves.length + 1) * MOVE_COST } };
        });
        const best = scored.filter(Boolean).sort((a, b) => a.score.total - b.score.total)[0];
        if (!best || best.score.total >= current.score.total) break;
        // Moves continue while one still improves the score, so a clear layout can still get tidier
        current = best;
    }
    if (!current.moves.length || current.score.problems >= before) return null;
    return { doc: current.doc, moves: describeChanges(doc, current.doc), before, after: current.score.problems };
}

/**
 * The net change for each box that ends in another row, such as "Move Fetch list up one row".
 * The search can move a box more than once, so its steps would repeat themselves.
 */
export function describeChanges(before, after) {
    const changes = [];
    for (const node of after.nodes || []) {
        const old = (before.nodes || []).find(n => n.id === node.id);
        if (!old || old.row === node.row) continue;
        const rows = Math.abs(node.row - old.row);
        changes.push(`Move ${boxName(node)} ${node.row < old.row ? 'up' : 'down'} ${rowsText(rows)}`);
    }
    return changes;
}
