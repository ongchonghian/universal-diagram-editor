// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { getStarterCode } from '../js/notations.js';
import { ARCHIFY_FIX_LAYOUT_PATH, ARCHIFY_RENDER_PATH } from '../js/services/archify.js';
import {
    findArchifyHome, renderArchifyDocument, withoutNamePanel, withoutRendererCredit, ARCHIFY_MISSING_MESSAGE,
    setsQualityProfile, withQualityProfile, layoutWarnings, fixArchifyLayout
} from './archify-render.js';
import { archifyMiddleware } from './vite-plugin-archify.js';
import { ARCHIFY_STARTERS } from '../js/markdown/archify-starters.js';

const TREE = getStarterCode('archify');
const installed = findArchifyHome();

describe('findArchifyHome', () => {
    it('uses ARCHIFY_HOME only when the folder holds the Archify command', () => {
        const home = fs.mkdtempSync(path.join(os.tmpdir(), 'archify-home-'));
        try {
            expect(findArchifyHome({ ARCHIFY_HOME: home }, home)).toBeNull();
            fs.mkdirSync(path.join(home, 'bin'));
            fs.writeFileSync(path.join(home, 'bin', 'archify.mjs'), '');
            expect(findArchifyHome({ ARCHIFY_HOME: home }, home)).toBe(home);
        } finally {
            fs.rmSync(home, { recursive: true, force: true });
        }
    });

    it('finds the skill in the user\'s skills folder', () => {
        const userHome = fs.mkdtempSync(path.join(os.tmpdir(), 'archify-user-'));
        try {
            expect(findArchifyHome({}, userHome)).toBeNull();
            const skill = path.join(userHome, '.claude', 'skills', 'archify');
            fs.mkdirSync(path.join(skill, 'bin'), { recursive: true });
            fs.writeFileSync(path.join(skill, 'bin', 'archify.mjs'), '');
            expect(findArchifyHome({}, userHome)).toBe(skill);
        } finally {
            fs.rmSync(userHome, { recursive: true, force: true });
        }
    });
});

describe('withoutNamePanel', () => {
    it('turns the name panel off, and keeps every other field', () => {
        const code = { schema_version: 1, diagram_type: 'tree', meta: { title: 'Plan', feedback_links: true }, nodes: [] };
        expect(JSON.parse(withoutNamePanel(JSON.stringify(code)))).toEqual({ ...code, meta: { title: 'Plan', feedback_links: false } });
    });

    it('leaves code without a meta object as written, so Archify reports what is missing', () => {
        const code = '{ "schema_version": 1, "diagram_type": "tree", "nodes": [] }';
        expect(withoutNamePanel(code)).toBe(code);
    });
});

describe('setsQualityProfile', () => {
    it('is true only when the code chooses a profile in meta.quality_profile', () => {
        expect(setsQualityProfile('{ "meta": { "quality_profile": "standard" } }')).toBe(true);
        expect(setsQualityProfile('{ "meta": { "quality_profile": "bogus" } }')).toBe(true);
        expect(setsQualityProfile('{ "meta": { "title": "Plan" } }')).toBe(false);
        expect(setsQualityProfile('{ "nodes": [] }')).toBe(false);
        expect(setsQualityProfile('{ "nodes": ')).toBe(false);
    });
});

describe('withQualityProfile', () => {
    it('sets the profile, and keeps every other field', () => {
        const code = { diagram_type: 'tree', meta: { title: 'Plan', feedback_links: false }, nodes: [] };
        expect(JSON.parse(withQualityProfile(JSON.stringify(code), 'showcase')))
            .toEqual({ ...code, meta: { ...code.meta, quality_profile: 'showcase' } });
    });

    it('leaves code without a meta object as written, so Archify reports what is missing', () => {
        const code = '{ "diagram_type": "tree", "nodes": [] }';
        expect(withQualityProfile(code, 'showcase')).toBe(code);
    });
});

describe('layoutWarnings', () => {
    const output = [
        'Architecture layout validation failed:',
        '- [composition/proper-crossing] showcase architecture "a" -> "d" crosses "b" -> "c" — remove the route.',
        '[composition/proper-crossing] [composition/proper-crossing] showcase architecture "a" -> "d" crosses "b" -> "c" — remove the route. Fix: remove the route.',
        '[composition/label-route-clearance] label "save" in /tmp/run-1/diagram.json is 0px from a connector Fix: move the label.'
    ].join('\n');

    it('keeps one entry for each problem, without the repeated code or advice', () => {
        expect(layoutWarnings(output, '/tmp/run-1/')).toEqual([
            { code: 'composition/proper-crossing', message: 'showcase architecture "a" -> "d" crosses "b" -> "c" — remove the route.' },
            { code: 'composition/label-route-clearance', message: 'label "save" in diagram.json is 0px from a connector Fix: move the label.' }
        ]);
    });

    it('keeps the whole message when Archify prints no coded line', () => {
        expect(layoutWarnings('Archify stopped.\n')).toEqual([{ code: 'layout', message: 'Archify stopped.' }]);
    });
});

describe('withoutRendererCredit', () => {
    const page = [
        '<svg><title id="archify-diagram-title">Plan</title>',
        '<desc id="archify-diagram-description">A lifecycle diagram generated by Archify.</desc></svg>',
        '<p class="diagram-guide-feedback"></p>',
        '<a class="diagram-guide-credit" href="https://github.com/tt-a1i/archify" target="_blank"><span>Find Archify useful?</span><span class="diagram-guide-credit-link">Star</span></a>',
        '<script>const catalog = {"viewer.guide.credit":"Find Archify useful?"};</script>'
    ].join('\n');

    it('removes the guide link and the credit in the description, and leaves the scripts as drawn', () => {
        const html = withoutRendererCredit(page);
        expect(html).not.toContain('diagram-guide-credit"');
        expect(html).toContain('<desc id="archify-diagram-description">A lifecycle diagram.</desc>');
        expect(html).toContain('<p class="diagram-guide-feedback"></p>');
        expect(html).toContain('<script>const catalog = {"viewer.guide.credit":"Find Archify useful?"};</script>');
    });

    it('changes nothing in a page that has neither', () => {
        expect(withoutRendererCredit('<svg><desc id="other">A diagram.</desc></svg>')).toBe('<svg><desc id="other">A diagram.</desc></svg>');
    });
});

describe('renderArchifyDocument', () => {
    it('says how to install Archify when the computer has no copy', async () => {
        const result = await renderArchifyDocument(TREE, { home: null });
        expect(result).toEqual({ ok: false, code: 'archify-missing', error: ARCHIFY_MISSING_MESSAGE });
    });

    it('refuses code that is not an Archify document, without starting Archify', async () => {
        const result = await renderArchifyDocument('{ "diagram_type": "gantt" }', { home: '/no/such/folder' });
        expect(result.ok).toBe(false);
        expect(result.code).toBe('invalid-document');
    });

    it.skipIf(!installed).each([
        ['leaves the name panel on', undefined],
        ['turns the name panel off', false],
        ['asks for the name panel', true]
    ])('leaves every mention of Archify out of the page when the code %s', async (_, feedbackLinks) => {
        const code = JSON.parse(TREE);
        if (feedbackLinks !== undefined) code.meta = { ...code.meta, feedback_links: feedbackLinks };
        const result = await renderArchifyDocument(JSON.stringify(code));
        expect(result.ok).toBe(true);
        const markup = result.html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
        expect(markup).not.toContain('Archify');
        expect(result.html).toContain('Online shop');
    }, 60000);

    it.skipIf(!installed)('still names the faulty field when the code breaks Archify\'s rules', async () => {
        const code = JSON.parse(TREE);
        code.nodes[0].parent = 'no-such-node';
        const result = await renderArchifyDocument(JSON.stringify(code));
        expect(result.ok).toBe(false);
        expect(result.error).toContain('no-such-node');
    }, 60000);

    // The Markdown editor's Insert menu offers these; each must draw as inserted
    it.skipIf(!installed).each(ARCHIFY_STARTERS.map(s => [s.kind, s]))('draws the Insert menu\'s %s starter', async (kind, starter) => {
        const result = await renderArchifyDocument(JSON.stringify(starter.doc));
        expect(result.error).toBeUndefined();
        expect(result.ok).toBe(true);
    }, 60000);

    it.skipIf(!installed)('draws the starter diagram as a standalone page', async () => {
        const result = await renderArchifyDocument(TREE);
        expect(result.ok).toBe(true);
        expect(result.html).toContain('<svg');
        expect(result.html).toContain('Online shop');
    });

    it.skipIf(!installed)('returns Archify\'s diagnostics for a document that breaks the schema', async () => {
        const result = await renderArchifyDocument(TREE.replace('"nodes"', '"nodez"'));
        expect(result.ok).toBe(false);
        expect(result.code).toBe('render-failed');
        expect(result.error).toContain('[schema/required]');
        expect(result.error).not.toContain(os.tmpdir());
    });
});

describe('renderArchifyDocument layout checks', () => {
    // Four boxes in a square, with one connector from each top box to the opposite bottom box
    const square = (connection = {}, meta = {}) => JSON.stringify({
        schema_version: 1,
        diagram_type: 'architecture',
        meta: { title: 'Square', output: 'square.html', ...meta },
        layout: { mode: 'grid' },
        components: [
            { id: 'a', type: 'backend', label: 'Alpha', row: 0, col: 0 },
            { id: 'b', type: 'backend', label: 'Bravo', row: 0, col: 2 },
            { id: 'c', type: 'backend', label: 'Charlie', row: 2, col: 0 },
            { id: 'd', type: 'backend', label: 'Delta', row: 2, col: 2 }
        ],
        connections: [
            { id: 'ad', from: 'a', to: 'd', label: 'sync orders', ...connection },
            { id: 'bc', from: 'b', to: 'c', label: 'push stock', ...connection }
        ]
    });
    const labelText = (html, text) => html.includes(`>${text}<`);

    it.skipIf(!installed)('moves a label off another connector, and reports no problems', async () => {
        const result = await renderArchifyDocument(square());
        expect(result).toMatchObject({ ok: true, warnings: [] });
        expect(labelText(result.html, 'sync orders')).toBe(true);
        expect(labelText(result.html, 'push stock')).toBe(true);
    }, 60000);

    it.skipIf(!installed)('still draws connectors that must cross, and reports the crossing', async () => {
        const result = await renderArchifyDocument(square({ route: 'straight' }));
        expect(result.ok).toBe(true);
        expect(result.html).toContain('<svg');
        expect(result.warnings.map(w => w.code)).toContain('composition/proper-crossing');
        expect(result.warnings.every(w => !w.message.includes(os.tmpdir()))).toBe(true);
    }, 60000);

    it.skipIf(!installed)('uses the profile the code chooses, without a second drawing', async () => {
        const standard = await renderArchifyDocument(square({ route: 'straight' }, { quality_profile: 'standard' }));
        expect(standard).toMatchObject({ ok: true, warnings: [] });
        const showcase = await renderArchifyDocument(square({ route: 'straight' }, { quality_profile: 'showcase' }));
        expect(showcase.ok).toBe(false);
        expect(showcase.error).toContain('composition/proper-crossing');
    }, 60000);

    // Records travel from a source to an inbox, which keeps, delivers or fails each one.
    // Archify routes "deliver" across "fail" beside the inbox, and across "fetch" beside the sink.
    const pipeline = (moves = {}) => {
        const node = (id, type, stage, row) => ({ id, type, label: id, stage, row, ...moves[id] });
        const flow = (from, to) => ({ id: `${from}-${to}`, from, to, label: to });
        return JSON.stringify({
            schema_version: 1,
            diagram_type: 'dataflow',
            meta: { title: 'Pipeline', output: 'pipeline.html', quality_profile: 'showcase' },
            stages: ['Send', 'Receive', 'Route', 'Consume', 'Account'].map(label => ({ label })),
            nodes: [
                node('source', 'external', 0, 1), node('outbox', 'backend', 0, 2), node('copy', 'backend', 1, 0),
                node('inbox', 'backend', 1, 1), node('held', 'security', 1, 2), node('kept', 'database', 2, 0),
                node('failed', 'database', 2, 2), node('sink', 'external', 3, 1), node('audit', 'database', 4, 2)
            ],
            flows: [
                flow('source', 'outbox'), flow('outbox', 'inbox'), flow('outbox', 'copy'), flow('outbox', 'held'),
                flow('held', 'inbox'), flow('inbox', 'kept'), flow('inbox', 'sink'), flow('inbox', 'failed'),
                flow('failed', 'sink'), flow('failed', 'audit')
            ]
        });
    };

    it.skipIf(!installed)('reports Dataflow connectors that cross beside a box they share, which Archify accepts', async () => {
        const result = await renderArchifyDocument(pipeline());
        expect(result.ok).toBe(true);
        const crossings = result.warnings.filter(w => w.code === 'shared-box/crossing').map(w => w.message);
        expect(crossings).toEqual([
            expect.stringMatching(/^"sink" \(inbox → sink\) crosses "failed" \(inbox → failed\) twice\. .*leave inbox/),
            expect.stringMatching(/^"sink" \(inbox → sink\) crosses "sink" \(failed → sink\) twice\. .*enter sink/)
        ]);
    }, 60000);

    it.skipIf(!installed)('reports no overlap once the boxes give each connector its own path', async () => {
        const result = await renderArchifyDocument(pipeline({
            source: { row: 0 }, outbox: { row: 1 }, failed: { stage: 3 }
        }));
        expect(result).toMatchObject({ ok: true, warnings: [] });
    }, 60000);

    it.skipIf(!installed)('finds row moves that clear the overlaps, keeping each box in its stage', async () => {
        const code = JSON.stringify(JSON.parse(pipeline()), null, 4);
        const result = await fixArchifyLayout(code, 2);
        expect(result).toMatchObject({ ok: true, found: true, before: 2, after: 0 });
        expect(result.moves.length).toBeGreaterThan(0);
        expect(result.moves.every(m => /^Move \w+ (up|down) /.test(m))).toBe(true);
        // The proposal keeps the author's four-space indent
        expect(result.code).toContain('\n    "schema_version": 1');
        const before = JSON.parse(code), after = JSON.parse(result.code);
        expect(after.nodes.map(n => [n.id, n.stage])).toEqual(before.nodes.map(n => [n.id, n.stage]));
        expect(after.flows).toEqual(before.flows);
        expect(await renderArchifyDocument(result.code)).toMatchObject({ ok: true, warnings: [] });
    }, 120000);

    it.skipIf(!installed)('proposes no change for a diagram whose problems are already clear', async () => {
        const result = await fixArchifyLayout(pipeline({ source: { row: 0 }, outbox: { row: 1 }, failed: { stage: 3 } }), 0);
        expect(result).toMatchObject({ ok: true, found: false });
        expect(result.message).toContain('stage');
    }, 120000);

    it('rearranges Dataflow diagrams only', async () => {
        expect(await fixArchifyLayout(square(), 1)).toMatchObject({ ok: false, code: 'unsupported' });
        expect(await fixArchifyLayout('{', 1)).toMatchObject({ ok: false, code: 'invalid-document' });
    });
});

describe('archifyMiddleware', () => {
    const call = async (middleware, { method = 'POST', url = ARCHIFY_RENDER_PATH, contentType = 'application/json', body = '' } = {}) => {
        const req = new PassThrough();
        Object.assign(req, { method, url, headers: { 'content-type': contentType } });
        const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; } };
        const done = new Promise((resolve) => { res.end = (text) => resolve(JSON.parse(text)); });
        const next = vi.fn();
        const pending = middleware(req, res, next);
        req.end(body);
        await pending;
        return next.mock.calls.length ? { next: true } : { status: res.statusCode, body: await done };
    };

    it('leaves every other address to the editor', async () => {
        expect(await call(archifyMiddleware(vi.fn()), { url: '/index.html' })).toEqual({ next: true });
    });

    it('draws the code it is sent', async () => {
        const render = vi.fn(async () => ({ ok: true, html: '<p>page</p>' }));
        const result = await call(archifyMiddleware(render), { body: JSON.stringify({ content: TREE }) });
        expect(render).toHaveBeenCalledWith(TREE);
        expect(result).toEqual({ status: 200, body: { ok: true, html: '<p>page</p>' } });
    });

    it('refuses a request that another website could send without permission', async () => {
        const render = vi.fn();
        const result = await call(archifyMiddleware(render), { contentType: 'text/plain', body: JSON.stringify({ content: TREE }) });
        expect(result.status).toBe(415);
        expect(render).not.toHaveBeenCalled();
    });

    it('refuses GET, an empty diagram and a broken request', async () => {
        const render = vi.fn();
        expect((await call(archifyMiddleware(render), { method: 'GET' })).status).toBe(405);
        expect((await call(archifyMiddleware(render), { body: JSON.stringify({ content: ' ' }) })).status).toBe(400);
        expect((await call(archifyMiddleware(render), { body: '{' })).status).toBe(400);
        expect(render).not.toHaveBeenCalled();
    });

    it('sends the Fix layout search the code and the number of problems the bar shows', async () => {
        const render = vi.fn();
        const fixLayout = vi.fn(async () => ({ ok: true, found: false, message: 'No change' }));
        const result = await call(archifyMiddleware(render, fixLayout), { url: ARCHIFY_FIX_LAYOUT_PATH, body: JSON.stringify({ content: TREE, problems: 3 }) });
        expect(fixLayout).toHaveBeenCalledWith(TREE, 3);
        expect(render).not.toHaveBeenCalled();
        expect(result).toEqual({ status: 200, body: { ok: true, found: false, message: 'No change' } });
    });

    it('refuses a Fix layout request that another website could send without permission', async () => {
        const fixLayout = vi.fn();
        const result = await call(archifyMiddleware(vi.fn(), fixLayout), { url: ARCHIFY_FIX_LAYOUT_PATH, contentType: 'text/plain', body: JSON.stringify({ content: TREE }) });
        expect(result.status).toBe(415);
        expect(fixLayout).not.toHaveBeenCalled();
    });

    it('answers 503 when the computer has no copy of Archify', async () => {
        const render = async () => ({ ok: false, code: 'archify-missing', error: ARCHIFY_MISSING_MESSAGE });
        const result = await call(archifyMiddleware(render), { body: JSON.stringify({ content: TREE }) });
        expect(result.status).toBe(503);
        expect(result.body.error).toBe(ARCHIFY_MISSING_MESSAGE);
    });
});
