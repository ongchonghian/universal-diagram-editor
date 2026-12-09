import { describe, it, expect, vi } from 'vitest';
import { DIAGRAM_TYPES } from '../config.js';
import { getStarterCode } from '../notations.js';
import { detectSpecificModel } from '../utils.js';
import { rendererAdapter } from './RendererAdapter.js';
import {
    ARCHIFY_RENDER_PATH, ARCHIFY_UNAVAILABLE_MESSAGE,
    isArchifyDocument, readArchifyDocument, renderArchify,
    layoutProblemTitle, layoutWarningsHint, layoutWarningsSummary,
    ARCHIFY_FIX_LAYOUT_PATH, canFixLayout, fixArchifyLayout, layoutFixSummary
} from './archify.js';

const TREE = getStarterCode('archify');

const jsonResponse = (body, status = 200) => ({
    status,
    headers: { get: () => 'application/json; charset=utf-8' },
    json: async () => body
});

describe('Archify notation', () => {
    it('starts from a document that declares an Archify diagram kind', () => {
        expect(DIAGRAM_TYPES.archify.label).toBe('Archify');
        expect(readArchifyDocument(TREE)).toEqual({ type: 'tree' });
    });

    it('names the diagram kind beside the notation list', () => {
        expect(detectSpecificModel(TREE, 'archify')).toBe('Tree');
        expect(detectSpecificModel('{ "diagram_type": "erd", ', 'archify')).toBe('Entity Relationship');
        expect(detectSpecificModel('{}', 'archify')).toBe('Archify');
    });
});

describe('readArchifyDocument', () => {
    it('reports the line of a JSON syntax error', () => {
        const result = readArchifyDocument('{\n  "schema_version": 1,\n  oops\n}');
        expect(result.error).toContain('not valid JSON');
        expect(result.line).toBe(3);
    });

    it('lists the diagram kinds when "diagram_type" is missing', () => {
        const result = readArchifyDocument('{ "nodes": [] }');
        expect(result.error).toContain('workflow');
        expect(result.error).toContain('missing');
        expect(result.line).toBeNull();
    });

    it('points to the line of an unknown "diagram_type"', () => {
        const result = readArchifyDocument('{\n  "schema_version": 1,\n  "diagram_type": "gantt"\n}');
        expect(result.error).toContain('"gantt"');
        expect(result.line).toBe(3);
    });
});

describe('file detection', () => {
    it('opens a JSON file that declares an Archify diagram kind as Archify', () => {
        expect(rendererAdapter.detectType('orders.json', TREE, 'bpmn')).toBe('archify');
        expect(isArchifyDocument({ diagram_type: 'sequence' })).toBe(true);
    });

    it('leaves other JSON files with their own notation', () => {
        expect(rendererAdapter.detectType('sketch.json', '{"type":"excalidraw","elements":[]}', 'bpmn')).toBe('excalidraw');
        expect(isArchifyDocument({ diagram_type: 'pie' })).toBe(false);
        expect(isArchifyDocument([])).toBe(false);
    });
});

describe('renderArchify', () => {
    it('posts the code to the editor\'s server and returns the page', async () => {
        const fetchImpl = vi.fn(async () => jsonResponse({ ok: true, html: '<!doctype html><p>tree</p>' }));
        const result = await renderArchify(TREE, fetchImpl);
        expect(result).toEqual({ html: '<!doctype html><p>tree</p>', error: null, warnings: [] });
        const [url, request] = fetchImpl.mock.calls[0];
        expect(url).toBe(ARCHIFY_RENDER_PATH);
        expect(request.headers['Content-Type']).toBe('application/json');
        expect(JSON.parse(request.body)).toEqual({ content: TREE });
    });

    it('returns the layout problems the server found in a diagram it still drew', async () => {
        const warning = { code: 'composition/label-route-clearance', message: 'label "push stock" is 0px from connections[0]' };
        const fetchImpl = async () => jsonResponse({ ok: true, html: '<p>page</p>', warnings: [warning, { code: 'x' }, null, 'text'] });
        const result = await renderArchify(TREE, fetchImpl);
        expect(result).toEqual({ html: '<p>page</p>', error: null, warnings: [warning] });
    });

    it('returns the renderer\'s own message when the diagram cannot be drawn', async () => {
        const fetchImpl = async () => jsonResponse({ ok: false, error: '[schema/required] / must have required property \'nodes\'' });
        const result = await renderArchify(TREE, fetchImpl);
        expect(result.html).toBeNull();
        expect(result.error.message).toContain('schema/required');
    });

    it('stops before the server when the code is not an Archify document', async () => {
        const fetchImpl = vi.fn();
        const result = await renderArchify('{ "nodes": ', fetchImpl);
        expect(fetchImpl).not.toHaveBeenCalled();
        expect(result.error.message).toContain('not valid JSON');
    });

    it('explains how to start the renderer when the address serves a web page', async () => {
        const staticHost = async () => ({ status: 200, headers: { get: () => 'text/html' }, json: async () => { throw new Error('not JSON'); } });
        expect((await renderArchify(TREE, staticHost)).error.message).toBe(ARCHIFY_UNAVAILABLE_MESSAGE);
    });

    it('explains how to start the renderer when the server cannot be reached', async () => {
        const offline = async () => { throw new TypeError('Failed to fetch'); };
        expect((await renderArchify(TREE, offline)).error.message).toBe(ARCHIFY_UNAVAILABLE_MESSAGE);
    });

    it('reaches the preview through the renderer adapter', async () => {
        const original = globalThis.fetch;
        globalThis.fetch = async () => jsonResponse({ ok: true, html: '<p>page</p>' });
        try {
            const result = await rendererAdapter.render(TREE, 'archify');
            expect(result).toMatchObject({ svg: null, html: '<p>page</p>', error: null, warnings: [] });
        } finally {
            globalThis.fetch = original;
        }
    });
});

describe('layout problem titles', () => {
    it('names the problems Archify reports most often in plain words', () => {
        expect(layoutProblemTitle('composition/proper-crossing')).toBe('Two connectors cross');
        expect(layoutProblemTitle('composition/label-route-clearance')).toBe('A label touches another connector');
    });

    it('falls back to a general title for a code it does not know', () => {
        expect(layoutProblemTitle('composition/label-something-new')).toBe('A label is crowded');
        expect(layoutProblemTitle('composition/route-something-new')).toBe('Connectors overlap');
        expect(layoutProblemTitle('layout')).toBe('Layout problem');
    });

    it('counts the problems in the summary', () => {
        expect(layoutWarningsSummary([{}])).toBe('1 layout problem to fix');
        expect(layoutWarningsSummary([{}, {}])).toBe('2 layout problems to fix');
    });

    it('names the overlaps that the editor finds beside a shared box', () => {
        expect(layoutProblemTitle('shared-box/crossing')).toBe('Two connectors that share a box cross');
        expect(layoutProblemTitle('shared-box/side-by-side')).toBe('Two connectors that share a box run side by side');
    });

    it('says which check found the problems', () => {
        const archify = { code: 'composition/proper-crossing' }, editor = { code: 'shared-box/crossing' };
        expect(layoutWarningsHint([archify])).toMatch(/^Archify's stricter layout check rejected this layout/);
        expect(layoutWarningsHint([editor])).toMatch(/^Archify's layout check accepts connectors that overlap beside a box they share/);
        expect(layoutWarningsHint([archify, editor])).toMatch(/rejected this layout.*The editor also found/);
    });
});

describe('Fix layout', () => {
    const DATAFLOW = JSON.stringify({ schema_version: 1, diagram_type: 'dataflow', nodes: [], flows: [] });

    it('is offered for Dataflow diagrams only', () => {
        expect(canFixLayout(DATAFLOW)).toBe(true);
        expect(canFixLayout(TREE)).toBe(false);
        expect(canFixLayout('{')).toBe(false);
        expect(canFixLayout(undefined)).toBe(false);
    });

    it('posts the code and the number of problems, and returns the proposal', async () => {
        const fetchImpl = vi.fn(async () => jsonResponse({ ok: true, found: true, code: '{}', moves: ['Move A up one row', 7], before: 3, after: 0 }));
        const result = await fixArchifyLayout(DATAFLOW, 3, fetchImpl);
        expect(result).toEqual({ status: 'found', code: '{}', moves: ['Move A up one row'], before: 3, after: 0 });
        const [url, request] = fetchImpl.mock.calls[0];
        expect(url).toBe(ARCHIFY_FIX_LAYOUT_PATH);
        expect(JSON.parse(request.body)).toEqual({ content: DATAFLOW, problems: 3 });
    });

    it('passes on the server\'s message when the search finds no better layout or fails', async () => {
        expect(await fixArchifyLayout(DATAFLOW, 1, async () => jsonResponse({ ok: true, found: false, message: 'Try a stage.' })))
            .toEqual({ status: 'none', message: 'Try a stage.' });
        expect(await fixArchifyLayout(DATAFLOW, 1, async () => jsonResponse({ ok: false, error: 'Broken.' }, 400)))
            .toEqual({ status: 'error', message: 'Broken.' });
    });

    it('explains that the search needs the editor\'s server', async () => {
        const offline = await fixArchifyLayout(DATAFLOW, 1, async () => { throw new Error('offline'); });
        expect(offline).toEqual({ status: 'error', message: ARCHIFY_UNAVAILABLE_MESSAGE });
        const page = await fixArchifyLayout(DATAFLOW, 1, async () => ({ headers: { get: () => 'text/html' } }));
        expect(page).toEqual({ status: 'error', message: ARCHIFY_UNAVAILABLE_MESSAGE });
    });

    it('sums up a proposal in one line', () => {
        expect(layoutFixSummary({ moves: ['a', 'b'], before: 3, after: 0 })).toBe('2 moves clear all 3 problems');
        expect(layoutFixSummary({ moves: ['a'], before: 1, after: 0 })).toBe('1 move clears the problem');
        expect(layoutFixSummary({ moves: ['a', 'b'], before: 3, after: 1 })).toBe('2 moves leave 1 of 3 problems');
    });
});
