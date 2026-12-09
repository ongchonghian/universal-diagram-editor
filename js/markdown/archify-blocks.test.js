import React, { act } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoot } from 'react-dom/client';

// The renderer draws Mermaid with the browser, Archify with the editor's server and other types
// with Kroki; all three are replaced here
vi.mock('../services/RendererAdapter.js', () => ({
    rendererAdapter: { render: vi.fn() }
}));

import { rendererAdapter } from '../services/RendererAdapter.js';
import { ARCHIFY_UNAVAILABLE_MESSAGE } from '../services/archify.js';
import { cachedDiagram, clearDiagramCache, renderDiagram } from './diagram-cache.js';
import { diagramForFence } from './fences.js';
import { DiagramBlock, MIN_PAGE_WIDTH, PAGE_HEIGHT, pageScale } from '../components/markdown/DiagramBlock.jsx';
import { DIAGRAMS, menuGroups } from '../components/markdown/MarkdownToolbar.jsx';
import { ARCHIFY_STARTERS, archifyBlock } from './archify-starters.js';

const LIFECYCLE = JSON.stringify({
    schema_version: 3,
    diagram_type: 'lifecycle',
    meta: { title: 'Order lifecycle' },
    states: [
        { id: 'new', type: 'start', label: 'New' },
        { id: 'paid', type: 'success', label: 'Paid' }
    ],
    transitions: [{ id: 'pay', from: 'new', to: 'paid', label: 'pay' }]
}, null, 2);

const PAGE = '<!doctype html><html><body><svg id="archify"></svg><script>window.viewer = 1;</script></body></html>';

const block = (code = LIFECYCLE) => React.createElement(DiagramBlock, {
    ...diagramForFence('archify'), code, line: 3, onGoToLine: () => {}
});

beforeEach(() => {
    clearDiagramCache();
    rendererAdapter.render.mockReset();
    rendererAdapter.render.mockResolvedValue({ svg: null, html: PAGE, error: null });
});

describe('Archify blocks in the diagram cache', () => {
    it('keeps the page Archify returns, and counts the page as a drawing', async () => {
        const drawing = await renderDiagram('archify', LIFECYCLE);
        expect(rendererAdapter.render).toHaveBeenCalledWith(LIFECYCLE, 'archify');
        expect(drawing).toEqual({ svg: null, html: PAGE, error: null, errorLine: null, warnings: [] });
        expect(cachedDiagram('archify', LIFECYCLE)).toEqual(drawing);
        await renderDiagram('archify', LIFECYCLE);
        expect(rendererAdapter.render).toHaveBeenCalledTimes(1);
    });

    it('still treats a result with neither an SVG nor a page as a fault', async () => {
        rendererAdapter.render.mockResolvedValue({ svg: null, html: null, error: null });
        const drawing = await renderDiagram('archify', LIFECYCLE);
        expect(drawing.error).toBe('The diagram server returned no drawing.');
    });

    it('tries again later when the Archify renderer is not running', async () => {
        rendererAdapter.render.mockResolvedValue({ svg: null, html: null, error: { message: ARCHIFY_UNAVAILABLE_MESSAGE } });
        const drawing = await renderDiagram('archify', LIFECYCLE);
        expect(drawing.error).toBe(ARCHIFY_UNAVAILABLE_MESSAGE);
        expect(cachedDiagram('archify', LIFECYCLE)).toBeUndefined();
    });

    it('remembers a fault in the code itself, with its line', async () => {
        rendererAdapter.render.mockResolvedValue({ svg: null, html: null, error: { message: 'The code is not valid JSON' }, errorLine: 4 });
        await renderDiagram('archify', '{');
        expect(cachedDiagram('archify', '{')).toMatchObject({ error: 'The code is not valid JSON', errorLine: 4 });
    });
});

describe('DiagramBlock with an Archify page', () => {
    it('lists the layout problems Archify found below the page, in a list that starts closed', async () => {
        rendererAdapter.render.mockResolvedValue({
            svg: null, html: PAGE, error: null,
            warnings: [{ code: 'composition/proper-crossing', message: 'connections[0] "a" -> "d" crosses connections[1]' }]
        });
        await renderDiagram('archify', LIFECYCLE);
        const doc = new DOMParser().parseFromString(renderToStaticMarkup(block()), 'text/html');
        const note = doc.querySelector('details.md-diagram-warnings');
        expect(note).not.toBeNull();
        expect(note.hasAttribute('open')).toBe(false);
        expect(note.querySelector('summary').textContent).toContain('1 layout problem to fix');
        expect(note.textContent).toContain('Two connectors cross');
        expect(note.textContent).toContain('connections[0] "a" -> "d" crosses connections[1]');
        expect(doc.querySelector('iframe')).not.toBeNull();
    });

    it('shows no layout note when Archify found no problems', async () => {
        await renderDiagram('archify', LIFECYCLE);
        expect(renderToStaticMarkup(block())).not.toContain('md-diagram-warnings');
    });

    it('shows the page in a sandboxed frame that has no access to the editor', async () => {
        await renderDiagram('archify', LIFECYCLE);
        const out = renderToStaticMarkup(block());
        const frame = new DOMParser().parseFromString(out, 'text/html').querySelector('iframe');
        expect(frame).not.toBeNull();
        expect(frame.getAttribute('srcdoc')).toBe(PAGE);
        expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-downloads');
        expect(frame.getAttribute('title')).toBe('Archify diagram');
        expect(frame.className).toBe('md-diagram-frame');
        expect(frame.parentElement.className).toBe('md-diagram-frame-box');
        expect(frame.parentElement.parentElement.className).toBe('md-diagram-canvas is-page');
        // The page's script must never run in the editor's own document
        expect(out).not.toContain('allow-same-origin');
        expect(out).not.toContain('<script');
    });

    it('offers the page as an HTML download, and keeps the other tools', async () => {
        await renderDiagram('archify', LIFECYCLE);
        const out = renderToStaticMarkup(block());
        expect(out).toContain('<span class="md-diagram-lang">Archify</span>');
        expect(out).toContain('Download the diagram as an HTML page');
        expect(out).not.toContain('as SVG');
        expect(out).toContain('Show the Archify code');
        expect(out).toContain('Open the diagram larger');
        expect(out).toContain('Edit the diagram&#x27;s code');
    });

    it('keeps the SVG drawing and SVG download for other languages', async () => {
        rendererAdapter.render.mockResolvedValue({ svg: '<svg><rect width="4" height="4"></rect></svg>', error: null });
        await renderDiagram('graphviz', 'digraph { a -> b }');
        const out = renderToStaticMarkup(React.createElement(DiagramBlock, {
            ...diagramForFence('dot'), code: 'digraph { a -> b }', line: 1
        }));
        expect(out).toContain('<rect width="4" height="4">');
        expect(out).toContain('Download the diagram as SVG');
        expect(out).not.toContain('<iframe');
    });

    it('shows the error from code that Archify cannot draw', async () => {
        rendererAdapter.render.mockResolvedValue({ svg: null, html: null, error: { message: '[schema/required] must have required property \'states\'' }, errorLine: 2 });
        await renderDiagram('archify', '{ "diagram_type": "lifecycle" }');
        const out = renderToStaticMarkup(block('{ "diagram_type": "lifecycle" }'));
        expect(out).toContain('The Archify diagram could not be drawn');
        expect(out).toContain('schema/required');
        // The fence is on line 3, so line 2 of the diagram is line 5 of the document
        expect(out).toContain('Go to line 5');
        expect(out).not.toContain('<iframe');
    });
});

describe('The Insert menu\'s Archify entries', () => {
    const KINDS = ['architecture', 'workflow', 'sequence', 'dataflow', 'lifecycle', 'erd', 'class', 'tree', 'timeline', 'waterfall'];
    const entries = DIAGRAMS.filter(d => d.group === 'Archify');

    it('offers one starter for each kind Archify draws, together under an Archify heading', () => {
        expect(ARCHIFY_STARTERS.map(s => s.kind)).toEqual(KINDS);
        expect(entries.map(e => e.label)).toEqual(ARCHIFY_STARTERS.map(s => s.label));
        const groups = menuGroups(DIAGRAMS);
        expect(groups.filter(g => g.group === 'Archify')).toHaveLength(1);
        expect(groups[groups.length - 1].entries).toEqual(entries);
    });

    it.each(ARCHIFY_STARTERS.map(s => [s.kind, s]))('inserts a %s block that the Archify renderer draws', (kind, starter) => {
        const block = archifyBlock(starter);
        const [fence, ...rest] = block.split('\n');
        expect(fence).toBe('```archify');
        expect(diagramForFence('archify').render).toBe('archify');
        expect(rest.pop()).toBe('```');
        // The selection markers sit inside the title, so the code stays valid JSON once they go
        expect(block).toContain(`"title": "$0${starter.doc.meta.title}$0"`);
        const code = JSON.parse(rest.join('\n').replaceAll('$0', ''));
        expect(code.diagram_type).toBe(kind);
        expect(code.meta.output).toBeTruthy();
        // The drawn page leaves out Archify's name panel
        expect(code.meta.feedback_links).toBe(false);
    });
});

describe('menuGroups', () => {
    it('keeps the order, and groups only neighbouring items that share a group', () => {
        const runs = menuGroups([{ label: 'a' }, { label: 'b' }, { label: 'c', group: 'X' }, { label: 'd', group: 'X' }]);
        expect(runs).toEqual([
            { group: null, entries: [{ label: 'a' }, { label: 'b' }] },
            { group: 'X', entries: [{ label: 'c', group: 'X' }, { label: 'd', group: 'X' }] }
        ]);
    });
});

describe('An Archify page in a narrow pane', () => {
    it('scales a page down only when the box is narrower than the page needs', () => {
        expect(pageScale(MIN_PAGE_WIDTH)).toBe(1);
        expect(pageScale(1200)).toBe(1);
        expect(pageScale(MIN_PAGE_WIDTH / 2)).toBe(0.5);
        // A box that has no width yet, such as a hidden one, is left as it is
        expect(pageScale(0)).toBe(1);
    });

    describe('in the document', () => {
        let container;
        let root;
        let resize;
        beforeEach(() => {
            globalThis.IS_REACT_ACT_ENVIRONMENT = true;
            container = document.createElement('div');
            document.body.appendChild(container);
            root = createRoot(container);
            // jsdom has no layout: each box reports the size the test gives it
            resize = null;
            globalThis.ResizeObserver = class {
                constructor(callback) { resize = callback; }
                observe() {}
                disconnect() {}
            };
        });
        afterEach(() => {
            act(() => root.unmount());
            container.remove();
            delete globalThis.ResizeObserver;
        });

        const frameIn = async (width, height = 560) => {
            Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => width });
            Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => height });
            try {
                await renderDiagram('archify', LIFECYCLE);
                await act(async () => root.render(block()));
                await act(async () => resize?.());
                return container.querySelector('iframe');
            } finally {
                delete HTMLElement.prototype.clientWidth;
                delete HTMLElement.prototype.clientHeight;
            }
        };

        it('draws the page wider and scales the whole frame down to a narrow box', async () => {
            const frame = await frameIn(400);
            expect(frame.style.width).toBe(`${MIN_PAGE_WIDTH}px`);
            expect(frame.style.height).toBe(`${PAGE_HEIGHT}px`);
            expect(frame.style.transform).toBe('scale(0.5)');
            // The box keeps the frame's shape, so the reader sees what a wide pane shows, only smaller
            expect(frame.parentElement.style.height).toBe(`${PAGE_HEIGHT / 2}px`);
            expect(frame.parentElement.dataset.scaled).toBe('true');
        });

        it('leaves the page at its own size in a box that is wide enough', async () => {
            const frame = await frameIn(1000);
            expect(frame.getAttribute('style')).toBeNull();
            expect(frame.parentElement.dataset.scaled).toBeUndefined();
        });
    });
});

describe('DiagramBlock when the Archify renderer is not running', () => {
    let host;
    let root;
    beforeEach(() => {
        globalThis.IS_REACT_ACT_ENVIRONMENT = true;
        host = document.createElement('div');
        document.body.append(host);
        root = createRoot(host);
    });
    afterEach(() => {
        act(() => root.unmount());
        host.remove();
        globalThis.IS_REACT_ACT_ENVIRONMENT = false;
    });

    it('explains how to start the renderer instead of drawing the page', async () => {
        rendererAdapter.render.mockResolvedValue({ svg: null, html: null, error: { message: ARCHIFY_UNAVAILABLE_MESSAGE } });
        await act(async () => { root.render(block()); });
        expect(host.textContent).toContain('Drawing the Archify diagram');
        // The block draws after a timer, then waits for the renderer
        await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
        expect(host.textContent).toContain('The Archify diagram could not be drawn');
        expect(host.textContent).toContain(ARCHIFY_UNAVAILABLE_MESSAGE);
        expect(host.querySelector('iframe')).toBeNull();
    });
});

describe('Fix layout in a Markdown document', () => {
    const DATAFLOW = JSON.stringify({
        schema_version: 1,
        diagram_type: 'dataflow',
        stages: [{ label: 'One' }],
        nodes: [{ id: 'a', type: 'backend', label: 'A', stage: 0, row: 1 }],
        flows: []
    }, null, 2);
    const FIXED = DATAFLOW.replace('"row": 1', '"row": 0');
    const WARNING = { code: 'shared-box/crossing', message: '"x" (A → B) crosses "y" (A → C) twice.' };
    let container;
    let root;
    beforeEach(() => {
        globalThis.IS_REACT_ACT_ENVIRONMENT = true;
        globalThis.ResizeObserver = class { observe() {} disconnect() {} };
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        rendererAdapter.render.mockResolvedValue({ svg: null, html: PAGE, error: null, warnings: [WARNING] });
    });
    afterEach(() => {
        act(() => root.unmount());
        container.remove();
        delete globalThis.ResizeObserver;
        vi.unstubAllGlobals();
    });

    const mount = async (props) => {
        await renderDiagram('archify', props.code);
        await act(async () => root.render(React.createElement(DiagramBlock, { ...diagramForFence('dataflow'), line: 5, ...props })));
    };
    const button = (text) => [...container.querySelectorAll('button')].find(b => b.textContent.trim() === text);

    it('offers Fix layout for a Dataflow diagram with problems, when the document can be edited', async () => {
        await mount({ code: DATAFLOW, onReplaceCode: vi.fn() });
        expect(button('Fix layout')).toBeTruthy();
    });

    it('leaves Fix layout out of a locked document and of other Archify kinds', async () => {
        await mount({ code: DATAFLOW });
        expect(button('Fix layout')).toBeUndefined();
        await mount({ code: LIFECYCLE, onReplaceCode: vi.fn() });
        expect(button('Fix layout')).toBeUndefined();
    });

    it('shows the proposed moves, and replaces the block\'s code only on Apply', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({
            headers: { get: () => 'application/json' },
            json: async () => ({ ok: true, found: true, code: FIXED, moves: ['Move A up one row'], before: 1, after: 0 })
        })));
        const onReplaceCode = vi.fn(() => true);
        await mount({ code: DATAFLOW, onReplaceCode });
        await act(async () => button('Fix layout').click());
        expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ content: DATAFLOW, problems: 1 });
        expect(container.textContent).toContain('1 move clears the problem. Every box stays in its stage.');
        expect(container.textContent).toContain('Move A up one row');
        expect(onReplaceCode).not.toHaveBeenCalled();
        await act(async () => button('Apply').click());
        expect(onReplaceCode).toHaveBeenCalledWith(5, DATAFLOW, FIXED);
        expect(button('Apply')).toBeUndefined();
    });

    it('says so when the block changed after the search', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({
            headers: { get: () => 'application/json' },
            json: async () => ({ ok: true, found: true, code: FIXED, moves: ['Move A up one row'], before: 1, after: 0 })
        })));
        await mount({ code: DATAFLOW, onReplaceCode: () => false });
        await act(async () => button('Fix layout').click());
        await act(async () => button('Apply').click());
        expect(container.textContent).toContain('The diagram\'s code changed after the search');
    });
});
