import React, { useEffect, useRef, useState } from 'react';
import { cachedDiagram, renderDiagram } from '../../markdown/diagram-cache.js';

// Waits this long after the last keystroke inside a diagram before drawing it again
const REDRAW_DELAY_MS = 350;

const ToolButton = ({ icon, label, onClick, pressed }) => (
    <button
        type="button"
        onClick={onClick}
        aria-pressed={pressed}
        title={label}
        aria-label={label}
        className="md-tool"
    >
        <i className={icon} aria-hidden="true"></i>
    </button>
);

// An Archify page runs its own viewer script. The sandbox gives the page a separate origin, so the
// script cannot read the editor's saved drafts or API keys. Never add allow-same-origin here.
const PAGE_SANDBOX = 'allow-scripts allow-downloads';

const downloadFile = (text, type, fileName) => {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
};

/**
 * The drawing itself. An SVG goes straight into the page; a whole page, which Archify returns,
 * goes into a sandboxed frame.
 */
const Drawing = ({ svg, html, label, className }) => (html
    ? (
        <div className={`${className} is-page`}>
            <iframe title={`${label} diagram`} srcDoc={html} sandbox={PAGE_SANDBOX} className="md-diagram-frame" />
        </div>
    )
    : <div className={className} dangerouslySetInnerHTML={{ __html: svg }} />
);

/**
 * One diagram inside a Markdown document: the drawing, with tools to see its code, open it
 * larger, download it and jump to its code in the editor.
 * @param {number} line  the line of the opening fence in the document, from 1
 */
export const DiagramBlock = ({ render, label, lang, code, line, onGoToLine }) => {
    const [drawing, setDrawing] = useState(() => cachedDiagram(render, code) || null);
    const [busy, setBusy] = useState(!drawing);
    const [showCode, setShowCode] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const dialogRef = useRef(null);

    useEffect(() => {
        const hit = cachedDiagram(render, code);
        if (hit) {
            setDrawing(hit);
            setBusy(false);
            return undefined;
        }
        let current = true;
        setBusy(true);
        // The previous drawing stays on screen, dimmed, until the new one is ready
        const timer = setTimeout(() => {
            renderDiagram(render, code).then((result) => {
                if (!current) return;
                setDrawing(result);
                setBusy(false);
            });
        }, drawing ? REDRAW_DELAY_MS : 0);
        return () => { current = false; clearTimeout(timer); };
        // `drawing` only decides the first delay, so it is left out on purpose
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [render, code]);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (expanded && !dialog.open) dialog.showModal();
        if (!expanded && dialog.open) dialog.close();
    }, [expanded]);

    const svg = drawing?.svg;
    const html = drawing?.html;
    const error = drawing?.error;
    // The error's line in the whole document: the code starts on the line after the fence
    const errorLine = drawing?.errorLine ? line + drawing.errorLine : null;
    const goTo = (target) => onGoToLine?.(target);

    if (!svg && !html && !error) {
        return (
            <figure className="md-diagram not-prose" data-line={line} aria-busy="true">
                <div className="md-diagram-loading">
                    <span className="ui-spinner" aria-hidden="true"></span>
                    Drawing the {label} diagram…
                </div>
            </figure>
        );
    }

    if (error) {
        return (
            <figure className="md-diagram md-diagram--error not-prose" data-line={line} aria-busy={busy || undefined}>
                <div className="md-diagram-error" role="note">
                    <i className="fas fa-triangle-exclamation" aria-hidden="true"></i>
                    <div className="min-w-0 flex-1">
                        <p className="md-diagram-error-title">The {label} diagram could not be drawn</p>
                        <pre className="md-diagram-error-message">{error}</pre>
                    </div>
                    {onGoToLine && (
                        <button type="button" className="md-text-button" onClick={() => goTo(errorLine || line + 1)}>
                            Go to line {errorLine || line + 1}
                        </button>
                    )}
                </div>
                <pre className="md-diagram-source"><code>{code}</code></pre>
            </figure>
        );
    }

    return (
        <figure className={`md-diagram not-prose${busy ? ' is-busy' : ''}`} data-line={line} aria-busy={busy || undefined}>
            <div className="md-diagram-bar">
                <span className="md-diagram-lang">{label}</span>
                <span className="md-diagram-tools">
                    <ToolButton icon="fas fa-code" label={showCode ? `Hide the ${label} code` : `Show the ${label} code`} pressed={showCode} onClick={() => setShowCode(v => !v)} />
                    <ToolButton icon="fas fa-expand" label="Open the diagram larger" onClick={() => setExpanded(true)} />
                    {html
                        ? <ToolButton icon="fas fa-download" label="Download the diagram as an HTML page" onClick={() => downloadFile(html, 'text/html', `${lang}-diagram-line-${line}.html`)} />
                        : <ToolButton icon="fas fa-download" label="Download the diagram as SVG" onClick={() => downloadFile(svg, 'image/svg+xml', `${lang}-diagram-line-${line}.svg`)} />}
                    {onGoToLine && <ToolButton icon="fas fa-pen" label="Edit the diagram's code" onClick={() => goTo(line + 1)} />}
                </span>
            </div>
            {/* The renderer's own drawing: Mermaid's SVG from this page, the Kroki server's SVG, or Archify's page */}
            <Drawing svg={svg} html={html} label={label} className={`md-diagram-canvas${render === 'mermaid' ? ' is-mermaid' : ''}`} />
            {showCode && <pre className="md-diagram-source"><code>{code}</code></pre>}

            <dialog
                ref={dialogRef}
                className="md-lightbox"
                aria-label={`${label} diagram`}
                onClose={() => setExpanded(false)}
                onClick={(e) => { if (e.target === dialogRef.current) setExpanded(false); }}
            >
                {expanded && (
                    <div className="md-lightbox-body">
                        <button type="button" className="md-lightbox-close" onClick={() => setExpanded(false)} aria-label="Close the larger diagram">
                            <i className="fas fa-xmark" aria-hidden="true"></i>
                        </button>
                        <Drawing svg={svg} html={html} label={label} className="md-lightbox-canvas" />
                    </div>
                )}
            </dialog>
        </figure>
    );
};
