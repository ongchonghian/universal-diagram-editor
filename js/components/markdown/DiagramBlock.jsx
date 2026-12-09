import React, { useEffect, useRef, useState } from 'react';
import { cachedDiagram, renderDiagram } from '../../markdown/diagram-cache.js';
import { canFixLayout, layoutFixSummary, layoutProblemTitle, layoutWarningsHint, layoutWarningsSummary } from '../../services/archify.js';
import { useLayoutFix } from '../editors/useLayoutFix.js';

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
const Drawing = ({ svg, html, label, className, fillBox = false }) => (html
    ? <PageFrame html={html} label={label} className={className} fillBox={fillBox} />
    : <div className={className} dangerouslySetInnerHTML={{ __html: svg }} />
);

// An Archify page shrinks its diagram to fit down to a page about 760 px wide; a narrower page
// cuts off the diagram's right side. A frame narrower than this draws the page at this width
// and scales it down, so the whole diagram stays in view.
export const MIN_PAGE_WIDTH = 800;
// The frame's height in the document; markdown.css gives .md-diagram-frame-box the same height
export const PAGE_HEIGHT = 560;

/** The scale that fits a page drawn MIN_PAGE_WIDTH wide into a box `width` wide: 1 when it fits already. */
export const pageScale = (width) => (width > 0 && width < MIN_PAGE_WIDTH ? width / MIN_PAGE_WIDTH : 1);

/**
 * A sandboxed frame for a whole page, scaled down to fit a narrow box.
 * In the document, a scaled frame keeps its shape: it shows what a frame MIN_PAGE_WIDTH by
 * PAGE_HEIGHT shows, only smaller. With fillBox, as in Open larger, the page fills the box's height.
 */
const PageFrame = ({ html, label, className, fillBox }) => {
    const boxRef = useRef(null);
    const [box, setBox] = useState({ scale: 1, height: 0 });

    useEffect(() => {
        const element = boxRef.current;
        if (!element || typeof ResizeObserver === 'undefined') return undefined;
        const measure = () => setBox({ scale: pageScale(element.clientWidth), height: element.clientHeight });
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    // Drawn MIN_PAGE_WIDTH wide, then scaled back to the box's width
    const scaled = box.scale < 1 && (!fillBox || box.height > 0);
    const pageHeight = fillBox ? box.height / box.scale : PAGE_HEIGHT;
    const style = scaled
        ? { width: `${MIN_PAGE_WIDTH}px`, height: `${pageHeight}px`, transform: `scale(${box.scale})` }
        : undefined;
    const boxStyle = scaled && !fillBox ? { height: `${PAGE_HEIGHT * box.scale}px` } : undefined;

    return (
        <div className={`${className} is-page`}>
            <div ref={boxRef} className="md-diagram-frame-box" style={boxStyle} data-scaled={scaled || undefined}>
                <iframe title={`${label} diagram`} srcDoc={html} sandbox={PAGE_SANDBOX} className="md-diagram-frame" style={style} />
            </div>
        </div>
    );
};

/**
 * One diagram inside a Markdown document: the drawing, with tools to see its code, open it
 * larger, download it and jump to its code in the editor.
 * @param {number} line  the line of the opening fence in the document, from 1
 * @param {(line:number, oldCode:string, newCode:string)=>boolean} onReplaceCode  replace this block's code;
 *   with it, an Archify Dataflow diagram with layout problems offers Fix layout
 */
export const DiagramBlock = ({ render, label, lang, code, line, onGoToLine, onReplaceCode }) => {
    const [drawing, setDrawing] = useState(() => cachedDiagram(render, code) || null);
    const [busy, setBusy] = useState(!drawing);
    const [showCode, setShowCode] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const dialogRef = useRef(null);
    const layoutFix = useLayoutFix(code);
    const [fixNote, setFixNote] = useState(null);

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
    const warnings = drawing?.warnings || [];
    // The error's line in the whole document: the code starts on the line after the fence
    const errorLine = drawing?.errorLine ? line + drawing.errorLine : null;
    const goTo = (target) => onGoToLine?.(target);
    const canFix = render === 'archify' && !!onReplaceCode && warnings.length > 0 && canFixLayout(code);
    const searching = layoutFix.state.status === 'searching';
    const applyFix = () => {
        if (!layoutFix.proposal) return;
        // The block's code is replaced in the editor as one undo step; a changed block is left alone
        const applied = onReplaceCode(line, code, layoutFix.proposal);
        layoutFix.dismiss();
        setFixNote(applied ? null : 'The diagram\'s code changed after the search, so the editor left it as it is. Choose Fix layout again.');
    };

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
            {warnings.length > 0 && (
                // Layout problems Archify's stricter check found, under the diagram, where the floating tool bar leaves the note clear; the list starts closed
                <details className="md-diagram-warnings">
                    <summary>
                        <i className="fas fa-triangle-exclamation" aria-hidden="true"></i>
                        <span className="md-diagram-warnings-title">{layoutWarningsSummary(warnings)}</span>
                        <span className="md-diagram-warnings-hint">{layoutWarningsHint(warnings)}</span>
                        {canFix && (
                            <button
                                type="button"
                                className="md-text-button md-diagram-fix"
                                disabled={searching}
                                aria-busy={searching || undefined}
                                title="Search for box moves inside each stage that clear these problems. The editor shows the moves before it changes the code."
                                onClick={(e) => { e.preventDefault(); setFixNote(null); layoutFix.search(warnings.length); }}
                            >
                                {searching
                                    ? <><span className="ui-spinner" aria-hidden="true"></span>Searching…</>
                                    : <><i className="fas fa-wand-magic-sparkles" aria-hidden="true"></i>Fix layout</>}
                            </button>
                        )}
                    </summary>
                    <ul>
                        {warnings.map((w, i) => (
                            <li key={i}>
                                <p className="md-diagram-warnings-item">{layoutProblemTitle(w.code)} <code>{w.code}</code></p>
                                <p className="md-diagram-warnings-message">{w.message}</p>
                            </li>
                        ))}
                    </ul>
                </details>
            )}
            {canFix && layoutFix.proposal && (
                <div className="md-diagram-fix-proposal" role="status">
                    <p className="md-diagram-fix-title">{layoutFixSummary(layoutFix.state)}. Every box stays in its stage.</p>
                    <ul>{layoutFix.state.moves.map((m, i) => <li key={i}>{m}</li>)}</ul>
                    <div className="md-diagram-fix-actions">
                        <button type="button" className="md-text-button md-diagram-fix-apply" onClick={applyFix}><i className="fas fa-check" aria-hidden="true"></i>Apply</button>
                        <button type="button" className="md-text-button" onClick={layoutFix.dismiss}>Dismiss</button>
                    </div>
                </div>
            )}
            {canFix && (fixNote || layoutFix.state.status === 'none' || layoutFix.state.status === 'error') && (
                <div className="md-diagram-fix-proposal" role="status">
                    <p>{fixNote || layoutFix.state.message}</p>
                    <div className="md-diagram-fix-actions">
                        <button type="button" className="md-text-button" onClick={() => { setFixNote(null); layoutFix.dismiss(); }}>Dismiss</button>
                    </div>
                </div>
            )}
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
                        <Drawing svg={svg} html={html} label={label} className="md-lightbox-canvas" fillBox />
                    </div>
                )}
            </dialog>
        </figure>
    );
};
