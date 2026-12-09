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
import { DiagramBlock } from '../components/markdown/DiagramBlock.jsx';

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
        expect(drawing).toEqual({ svg: null, html: PAGE, error: null, errorLine: null });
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
    it('shows the page in a sandboxed frame that has no access to the editor', async () => {
        await renderDiagram('archify', LIFECYCLE);
        const out = renderToStaticMarkup(block());
        const frame = new DOMParser().parseFromString(out, 'text/html').querySelector('iframe');
        expect(frame).not.toBeNull();
        expect(frame.getAttribute('srcdoc')).toBe(PAGE);
        expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-downloads');
        expect(frame.getAttribute('title')).toBe('Archify diagram');
        expect(frame.className).toBe('md-diagram-frame');
        expect(frame.parentElement.className).toBe('md-diagram-canvas is-page');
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
