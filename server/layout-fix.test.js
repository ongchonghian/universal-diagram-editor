// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { layoutScore, moveCandidates, searchLayout, describeChanges } from './layout-fix.js';

const box = (id, x, y, width = 100, height = 50) => ({ id, label: id, x, y, width, height });
const edge = (id, from, to, points) => ({ id, from, to, label: id, points });

describe('layoutScore', () => {
    it('counts nothing for a straight connector between two boxes', () => {
        const layout = { nodes: [box('a', 0, 0), box('b', 200, 0)], edges: [edge('ab', 'a', 'b', [[100, 25], [200, 25]])] };
        expect(layoutScore(layout)).toMatchObject({ problems: 0 });
        expect(layoutScore(layout).penalty).toBeCloseTo(2, 5);
    });

    it('penalises a connector that hugs a box it does not connect to', () => {
        const nodes = [box('a', 0, 0), box('b', 0, 200), box('c', 0, 100)];
        // The connector from a to b runs down 10 px to the right of c
        const hugging = { nodes, edges: [edge('ab', 'a', 'b', [[100, 25], [110, 25], [110, 225], [100, 225]])] };
        const clear = { nodes, edges: [edge('ab', 'a', 'b', [[100, 25], [160, 25], [160, 225], [100, 225]])] };
        expect(layoutScore(hugging).penalty - layoutScore(clear).penalty).toBeGreaterThan(90);
    });

    it('penalises a long stem that two connectors to different boxes share', () => {
        const nodes = [box('a', 0, 0), box('b', 300, 0), box('c', 300, 200)];
        const shared = { nodes, edges: [
            edge('ab', 'a', 'b', [[100, 25], [150, 25], [150, 120], [250, 120], [250, 25], [300, 25]]),
            edge('ac', 'a', 'c', [[100, 25], [150, 25], [150, 120], [250, 120], [250, 225], [300, 225]])
        ] };
        const apart = { nodes, edges: [
            edge('ab', 'a', 'b', [[100, 25], [300, 25]]),
            edge('ac', 'a', 'c', [[100, 40], [150, 40], [150, 225], [300, 225]])
        ] };
        expect(layoutScore(shared).penalty).toBeGreaterThan(layoutScore(apart).penalty + 90);
    });

    it('penalises a flow that runs up the page inside one stage', () => {
        const nodes = [box('a', 0, 0), box('b', 0, 100)];
        const down = layoutScore({ nodes, edges: [edge('ab', 'a', 'b', [[50, 50], [50, 100]])] });
        const up = layoutScore({ nodes, edges: [edge('ba', 'b', 'a', [[50, 100], [50, 50]])] });
        expect(up.penalty - down.penalty).toBe(30);
    });

    it('ranks any layout problem above every amount of untidiness', () => {
        const nodes = [box('a', 0, 0), box('b', 200, 0), box('c', 200, 200)];
        // Two connectors from a cross each other, which the shared-box check reports
        const crossing = { nodes, edges: [
            edge('ab', 'a', 'b', [[100, 20], [150, 20], [150, 60], [180, 60], [180, 25], [200, 25]]),
            edge('ac', 'a', 'c', [[100, 40], [170, 40], [170, 225], [200, 225]])
        ] };
        const score = layoutScore(crossing);
        expect(score.problems).toBeGreaterThan(0);
        expect(score.total).toBeGreaterThanOrEqual(1000);
    });
});

describe('moveCandidates', () => {
    const doc = { nodes: [
        { id: 'a', label: 'Alpha', stage: 0, row: 0 },
        { id: 'b', label: 'Bravo', stage: 0, row: 1 },
        { id: 'c', label: 'Charlie', stage: 1, row: 0 },
        { id: 'free', label: 'Free', stage: 1 }
    ] };

    it('moves boxes between rows inside their stage, and lists each swap once', () => {
        const descriptions = moveCandidates(doc).map(m => m.description);
        expect(descriptions.filter(d => d === 'Swap Alpha and Bravo' || d === 'Swap Bravo and Alpha')).toHaveLength(1);
        expect(descriptions).toContain('Move Alpha down two rows');
        expect(descriptions).toContain('Move Charlie down one row');
        expect(descriptions.some(d => d.includes('Free'))).toBe(false);
    });

    it('changes only rows when applied', () => {
        for (const move of moveCandidates(doc)) {
            const draft = structuredClone(doc);
            move.apply(draft);
            expect(draft.nodes.map(n => n.stage)).toEqual(doc.nodes.map(n => n.stage));
        }
    });
});

describe('searchLayout', () => {
    // A stand-in for Archify: each box out of its target row costs one layout problem
    const target = { a: 1, b: 0, c: 0 };
    const fakeLayoutOf = (rejectRow) => async (doc) => {
        if (doc.nodes.some(n => n.row === rejectRow)) return null;
        const wrong = doc.nodes.filter(n => target[n.id] !== n.row).length;
        // A crossing pair of connectors from box x for each wrong box
        const nodes = [box('x', 0, 0), box('y', 200, 0), box('z', 200, 200)];
        const edges = [];
        for (let i = 0; i < wrong; i++) {
            const dy = i * 300;
            nodes.push(box(`p${i}`, 0, dy + 400), box(`q${i}`, 200, dy + 400), box(`r${i}`, 200, dy + 600));
            edges.push(
                edge(`pq${i}`, `p${i}`, `q${i}`, [[100, dy + 420], [150, dy + 420], [150, dy + 460], [180, dy + 460], [180, dy + 425], [200, dy + 425]]),
                edge(`pr${i}`, `p${i}`, `r${i}`, [[100, dy + 440], [170, dy + 440], [170, dy + 625], [200, dy + 625]])
            );
        }
        return { nodes, edges };
    };
    const doc = () => ({ nodes: [
        { id: 'a', label: 'Alpha', stage: 0, row: 0 },
        { id: 'b', label: 'Bravo', stage: 0, row: 1 },
        { id: 'c', label: 'Charlie', stage: 1, row: 0 }
    ] });

    it('finds the moves that clear the problems and describes the net change', async () => {
        const result = await searchLayout(doc(), { layoutOf: fakeLayoutOf(), problemsNow: 2 });
        expect(result).toMatchObject({ before: 2, after: 0 });
        expect(result.doc.nodes.map(n => n.row)).toEqual([1, 0, 0]);
        expect(result.moves).toEqual(['Move Alpha down one row', 'Move Bravo up one row']);
    });

    it('skips layouts Archify rejects', async () => {
        const result = await searchLayout(doc(), { layoutOf: fakeLayoutOf(2), problemsNow: 2 });
        expect(result.doc.nodes.every(n => n.row !== 2)).toBe(true);
    });

    it('proposes nothing when no move leaves fewer problems', async () => {
        const solved = doc();
        solved.nodes[0].row = 1;
        solved.nodes[1].row = 0;
        expect(await searchLayout(solved, { layoutOf: fakeLayoutOf(), problemsNow: 0 })).toBeNull();
    });

    it('stops at the deadline', async () => {
        expect(await searchLayout(doc(), { layoutOf: fakeLayoutOf(), problemsNow: 2, deadline: Date.now() - 1 })).toBeNull();
    });
});

describe('describeChanges', () => {
    it('names each box that ends in another row once', () => {
        const before = { nodes: [{ id: 'a', label: 'Alpha', row: 0 }, { id: 'b', row: 3 }, { id: 'c', row: 1 }] };
        const after = { nodes: [{ id: 'a', label: 'Alpha', row: 2 }, { id: 'b', row: 2 }, { id: 'c', row: 1 }] };
        expect(describeChanges(before, after)).toEqual(['Move Alpha down two rows', 'Move b up one row']);
    });
});
