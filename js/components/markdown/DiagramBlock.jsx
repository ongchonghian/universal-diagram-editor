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

const downloadSvg = (svg, name) => {
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name}.svg`;
    a.click();
    URL.revokeObjectURL(url);
};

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
    const error = drawing?.error;
    // The error's line in the whole document: the code starts on the line after the fence
    const errorLine = drawing?.errorLine ? line + drawing.errorLine : null;
    const goTo = (target) => onGoToLine?.(target);

    if (!svg && !error) {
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
                    <ToolButton icon="fas fa-download" label="Download the diagram as SVG" onClick={() => downloadSvg(svg, `${lang}-diagram-line-${line}`)} />
                    {onGoToLine && <ToolButton icon="fas fa-pen" label="Edit the diagram's code" onClick={() => goTo(line + 1)} />}
                </span>
            </div>
            {/* The renderer's own SVG: Mermaid in this page, or the Kroki server's drawing */}
            <div className={`md-diagram-canvas${render === 'mermaid' ? ' is-mermaid' : ''}`} dangerouslySetInnerHTML={{ __html: svg }} />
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
                        <div className="md-lightbox-canvas" dangerouslySetInnerHTML={{ __html: svg }} />
                    </div>
                )}
            </dialog>
        </figure>
    );
};
