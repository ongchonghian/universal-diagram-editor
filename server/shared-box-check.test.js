// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
    crossingPoint, sideBySide, sharedBoxWarnings, SHARED_BOX_CROSSING, SHARED_BOX_SIDE_BY_SIDE
} from './shared-box-check.js';

const nodes = [
    { id: 'hub', label: 'Hub' }, { id: 'up', label: 'Up' }, { id: 'down', label: 'Down' },
    { id: 'left', label: 'Left' }, { id: 'right', label: 'Right' }
];
const edge = (id, from, to, points, label = id) => ({ id, from, to, label, points });

describe('crossingPoint', () => {
    it('finds two segments that cross away from their ends', () => {
        expect(crossingPoint([[0, 5], [10, 5]], [[5, 0], [5, 10]])).toEqual([5, 5]);
    });

    it('leaves out segments that only meet at an end, and parallel segments', () => {
        expect(crossingPoint([[0, 5], [10, 5]], [[10, 0], [10, 10]])).toBeNull();
        expect(crossingPoint([[0, 0], [10, 0]], [[0, 3], [10, 3]])).toBeNull();
    });
});

describe('sideBySide', () => {
    it('measures the gap and shared length of two parallel segments', () => {
        expect(sideBySide([[0, 0], [100, 0]], [[40, 3], [140, 3]])).toEqual({ gap: 3, length: 60 });
        expect(sideBySide([[0, 0], [0, 50]], [[4, 10], [4, 30]])).toEqual({ gap: 4, length: 20 });
    });

    it('leaves out a horizontal segment beside a vertical one', () => {
        expect(sideBySide([[0, 0], [100, 0]], [[50, -10], [50, 10]])).toBeNull();
    });
});

describe('sharedBoxWarnings', () => {
    it('reports two connectors from one box that cross, and names both routes', () => {
        const warnings = sharedBoxWarnings({
            nodes,
            edges: [
                edge('to up', 'hub', 'up', [[0, 10], [50, 10], [50, 100]]),
                edge('to down', 'hub', 'down', [[0, 20], [30, 20], [30, 5], [80, 5]])
            ]
        });
        expect(warnings).toEqual([{
            code: SHARED_BOX_CROSSING,
            message: '"to up" (Hub → Up) crosses "to down" (Hub → Down) once. '
                + 'Move a box to another stage or row, so the two connectors leave Hub on separate paths.'
        }]);
    });

    it('reports a near-parallel run, but leaves alone a stem that two connectors share', () => {
        const run = sharedBoxWarnings({
            nodes,
            edges: [
                edge('a', 'left', 'hub', [[0, 0], [100, 0]]),
                edge('b', 'right', 'hub', [[0, 3.3], [100, 3.3]])
            ]
        });
        expect(run).toHaveLength(1);
        expect(run[0].code).toBe(SHARED_BOX_SIDE_BY_SIDE);
        expect(run[0].message).toContain('runs 3.3 px beside');
        expect(run[0].message).toContain('enter Hub');

        const stem = sharedBoxWarnings({
            nodes,
            edges: [
                edge('a', 'hub', 'up', [[0, 0], [100, 0], [100, -50]]),
                edge('b', 'hub', 'down', [[0, 0], [100, 0], [100, 50]])
            ]
        });
        expect(stem).toEqual([]);
    });

    it('reports a crossing pair once, without also reporting its side-by-side stretch', () => {
        const warnings = sharedBoxWarnings({
            nodes,
            edges: [
                edge('a', 'hub', 'up', [[0, 0], [60, 0], [60, 40]]),
                edge('b', 'hub', 'down', [[0, 3], [100, 3], [100, -20], [40, -20], [40, 20]])
            ]
        });
        expect(warnings.map(w => w.code)).toEqual([SHARED_BOX_CROSSING]);
    });

    it('leaves alone connectors that share no box, which Archify checks itself', () => {
        expect(sharedBoxWarnings({
            nodes,
            edges: [
                edge('a', 'left', 'right', [[0, 5], [10, 5]]),
                edge('b', 'up', 'down', [[5, 0], [5, 10]])
            ]
        })).toEqual([]);
    });

    it('copes with a layout that holds no usable routes', () => {
        expect(sharedBoxWarnings(null)).toEqual([]);
        expect(sharedBoxWarnings({ edges: [{ id: 'a', from: 'hub', to: 'up', points: [[0, 0]] }] })).toEqual([]);
    });
});
