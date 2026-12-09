import React, { useRef, useState, useCallback, useEffect } from 'react';
import MonacoWrapper from './MonacoWrapper.jsx';
import { PreviewPanel } from './PreviewPanel.jsx';
import { PlantUmlToolbar } from '../PlantUmlToolbar.jsx';
import { MermaidToolbar } from '../MermaidToolbar.jsx';
import { SnippetInsertionDialog } from '../dialogs/SnippetInsertionDialog.jsx';
import { fixWithSmith } from '../../services/smith/index.js';
import { DiffReviewPane, monacoLanguageOf } from './DiffReviewPane.jsx';
import { DIAGRAM_TYPES } from '../../config.js';
import { Button } from '../common.jsx';
import { hasTemplates, getStarterCode, getBlankCode } from '../../notations.js';
import { MarkdownToolbar } from '../markdown/MarkdownToolbar.jsx';
import { LazyPanel, lazyNamed } from '../LazyPanel.jsx';
import { toggleTaskAt } from '../../markdown/format.js';
import { canFixLayout } from '../../services/archify.js';
import { useLayoutFix } from './useLayoutFix.js';
import { replaceFencedCode } from '../../markdown/fences.js';

// The Markdown preview brings in the Markdown parser, highlighting and maths, so it loads the
// first time someone opens a Markdown document
const MarkdownPreview = lazyNamed(() => import('../markdown/MarkdownPreview.jsx'), 'MarkdownPreview');

const LAYOUT_STORAGE_KEY = 'universal_markdown_layout';
const readLayout = () => {
    try {
        const saved = localStorage.getItem(LAYOUT_STORAGE_KEY);
        if (['write', 'split', 'read'].includes(saved)) return saved;
    } catch (e) { /* storage blocked: use the default */ }
    return 'split';
};

// Prose wraps at the pane's edge; diagram code keeps long lines and the minimap
const PROSE_OPTIONS = { wordWrap: 'on', minimap: { enabled: false }, wrappingIndent: 'same', renderLineHighlight: 'line', quickSuggestions: false };
const CODE_OPTIONS = { wordWrap: 'off', minimap: { enabled: true, scale: 0.75 }, wrappingIndent: 'none', renderLineHighlight: 'all', quickSuggestions: true };

/**
 * Keep the preview level with the editor while the writer scrolls the editor: the block that
 * starts at the editor's top line moves to the top of the preview, and positions between two
 * blocks are blended in proportion.
 */
const syncPreviewToEditor = (editor, scroller) => {
    if (!editor || !scroller) return;
    const top = editor.getScrollTop();
    const model = editor.getModel();
    if (!model) return;
    if (top <= 0) { scroller.scrollTop = 0; return; }
    const maxEditor = editor.getScrollHeight() - editor.getLayoutInfo().height;
    if (top >= maxEditor - 1) { scroller.scrollTop = scroller.scrollHeight; return; }

    const first = editor.getVisibleRanges()[0]?.startLineNumber || 1;
    const lineTop = editor.getTopForLineNumber(first);
    const nextTop = editor.getTopForLineNumber(Math.min(first + 1, model.getLineCount()));
    const line = first + (nextTop > lineTop ? (top - lineTop) / (nextTop - lineTop) : 0);

    const base = scroller.getBoundingClientRect().top - scroller.scrollTop;
    const marks = [...scroller.querySelectorAll('[data-line]')]
        .map(el => ({ line: Number(el.getAttribute('data-line')), y: el.getBoundingClientRect().top - base }))
        .filter(m => m.line > 0)
        .sort((a, b) => a.line - b.line || a.y - b.y);
    if (!marks.length) return;
    let before = { line: 1, y: 0 };
    let after = null;
    for (const m of marks) {
        if (m.line <= line) before = m;
        else { after = m; break; }
    }
    const end = after || { line: model.getLineCount() + 1, y: scroller.scrollHeight };
    const share = end.line > before.line ? (line - before.line) / (end.line - before.line) : 0;
    scroller.scrollTop = before.y + (end.y - before.y) * Math.min(Math.max(share, 0), 1) - 24;
};

export const CodeEditorView = ({
    textInput,
    setTextInput,
    diagramType,
    detectedModel,
    contextModel,
    cursorPos,
    setCursorPos,
    stats,
    loading,
    previewError,
    setPreviewError,
    previewImage,
    svgContent,
    htmlContent,
    previewWarnings,
    bpmnMissingDI,
    onInlineAutoLayout,
    autoLayoutProcessing,
    errorLine,
    showTemplates,
    setShowTemplates,

    fileInputRef,
    readOnly = false,
    // App's ref, so App, the error markers and the review pane reach the same Monaco editor
    editorRef: externalEditorRef,
    // The Smith proposal under review, if any
    proposal = null,
    onProposalDone,
    onApplyRetyped,
    onOpenDesign
}) => {
    const localEditorRef = useRef(null);
    const editorRef = externalEditorRef || localEditorRef;
    const [selectedElement, setSelectedElement] = useState(null);
    const [snippetDialogSnippet, setSnippetDialogSnippet] = useState(null);
    const [isFixing, setIsFixing] = useState(false);
    // The result of the last Fix attempt, shown in the preview's error panel: { tone, text }
    const [fixMessage, setFixMessage] = useState(null);

    // Markdown: which panes show, the loaded Monaco editor (for shortcuts and scroll sync), and the preview's scroller
    const isMarkdown = diagramType === 'markdown';
    const [layout, setLayoutState] = useState(readLayout);
    const [monacoEditor, setMonacoEditor] = useState(null);
    const previewScrollRef = useRef(null);
    const setLayout = useCallback((next) => {
        setLayoutState(next);
        try { localStorage.setItem(LAYOUT_STORAGE_KEY, next); } catch (e) { /* storage blocked */ }
    }, []);
    const mdLayout = isMarkdown ? layout : 'split';

    // A new error, or a new diagram, makes the last Fix message out of date
    useEffect(() => { setFixMessage(null); }, [previewError, diagramType]);

    // Fix layout: the editor's server searches for box moves that clear an Archify Dataflow diagram's
    // layout problems, with no LLM. The code changes only when the writer chooses Apply.
    const layoutFix = useLayoutFix(textInput);
    const showFixLayout = diagramType === 'archify' && !readOnly && canFixLayout(textInput);

    const handleApplyLayoutFix = () => {
        if (!layoutFix.proposal) return;
        // Written as one undo step, so Ctrl+Z in the editor restores the earlier layout
        if (editorRef.current?.applyEdits) editorRef.current.applyEdits(layoutFix.proposal);
        else setTextInput(layoutFix.proposal);
        layoutFix.dismiss();
    };

    // Fix layout for a diagram inside a Markdown document: only that block's code changes, as one undo step.
    // Returns false when the block has changed since the preview drew it, so the preview can say so.
    const replaceDiagramCode = useCallback((fenceLine, oldCode, newCode) => {
        const next = replaceFencedCode(textInput, fenceLine, oldCode, newCode);
        if (next === null) return false;
        if (editorRef.current?.applyEdits) editorRef.current.applyEdits(next);
        else setTextInput(next);
        return true;
    }, [textInput, setTextInput]);

    // Handle snippet insertion from toolbar
    const handleSnippetInsert = useCallback((code, mode = 'cursor') => {
        if (editorRef.current) {
            if (mode === 'cursor') {
                editorRef.current.insertAtCursor(code);
            } else {
                editorRef.current.insertAtLocation(code, mode);
            }
        }
    }, []);

    const handleSnippetSelect = (snippet) => {
        setSnippetDialogSnippet(snippet);
    };

    // Handle element click in preview -> Select code
    const handleElementClick = useCallback((text) => {
        setSelectedElement(text);
        if (editorRef.current) {
            editorRef.current.findAndSelect(text);
        }
    }, []);

    // Scroll to error line
    const scrollToLine = useCallback((line) => {
        if (editorRef.current) {
            editorRef.current.scrollToLine(line);
        }
    }, []);

    // Handle rename request from Preview
    const handleRenameRequest = useCallback((oldText) => {
        // Simple prompt for MVP
        // In a real app we'd use a nice dialog
        const newText = window.prompt(`Rename '${oldText}' to:`, oldText);
        
        if (newText && newText !== oldText && editorRef.current) {
            // 1. Find and select the text in the code
            editorRef.current.findAndSelect(oldText);
            
            // 2. Replace the selection
            // We use 'replace' mode which targets current selection
            editorRef.current.insertAtLocation(newText, 'replace');
        }
    }, []);

    // Fix button: Smith's tool loop repairs the diagram, checking every edit with the real validator
    const handleAutoFix = async () => {
        if (!previewError || !textInput || isFixing) return;
        setIsFixing(true);
        setFixMessage(null);
        try {
            const result = await fixWithSmith({ code: textInput, type: diagramType, error: previewError });
            const proposal = result.proposal;
            if (!proposal) {
                setFixMessage({ tone: 'error', text: `Smith made no change, so the code is unchanged.${result.text ? ` Smith said: ${result.text}` : ''}` });
            } else if (proposal.type !== diagramType) {
                setFixMessage({ tone: 'error', text: 'Smith rewrote the diagram in another notation, so the fix was not applied. Ask Smith in the chat to convert the diagram instead.' });
            } else if (proposal.verified) {
                // Written as one undo step, so Ctrl+Z in the editor restores the broken code
                if (editorRef.current?.applyEdits) editorRef.current.applyEdits(proposal.code);
                else setTextInput(proposal.code);
            } else if (proposal.status === 'unverified') {
                setFixMessage({ tone: 'warning', text: 'Smith could not check the repair because the diagram server could not be reached. The code is unchanged.' });
            } else {
                setFixMessage({ tone: 'error', text: `Smith could not produce a valid diagram. The code is unchanged. Last error: ${proposal.error || 'unknown'}` });
            }
        } catch (e) {
            const text = e?.code === 'NOT_CONFIGURED'
                ? `${e.message} Open Syntext Smith to change the settings.`
                : `The fix failed: ${e.message}`;
            setFixMessage({ tone: 'error', text });
        } finally {
            setIsFixing(false);
        }
    };

    // While the writer scrolls the editor in the split layout, the preview follows
    useEffect(() => {
        if (!isMarkdown || mdLayout !== 'split' || !monacoEditor) return undefined;
        let frame = 0;
        const sub = monacoEditor.onDidScrollChange((e) => {
            if (!e.scrollTopChanged) return;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => syncPreviewToEditor(monacoEditor, previewScrollRef.current));
        });
        return () => { cancelAnimationFrame(frame); sub.dispose(); };
    }, [isMarkdown, mdLayout, monacoEditor]);

    // Show a line of the document in the editor; from the Read layout, bring the editor back first
    const goToMarkdownLine = useCallback((line) => {
        if (mdLayout === 'read') setLayout('split');
        // The editor may have been hidden, so it lays itself out before it moves
        requestAnimationFrame(() => requestAnimationFrame(() => editorRef.current?.revealLine?.(line)));
    }, [mdLayout, setLayout]);

    // Tick a task box in the preview: the edit goes through the editor, so Ctrl+Z undoes it
    const toggleTask = useCallback((line) => {
        const next = toggleTaskAt(textInput, line);
        if (next === textInput) return;
        if (editorRef.current?.applyEdits) editorRef.current.applyEdits(next);
        else setTextInput(next);
    }, [textInput, setTextInput]);

    // Save the formatted document as an HTML file. From the Write layout, the Read layout opens first,
    // because the export copies the document as the preview draws it
    const [exportState, setExportState] = useState('idle');
    const exportHtml = useCallback(async () => {
        if (exportState === 'busy') return;
        setExportState('busy');
        try {
            if (mdLayout === 'write') setLayout('read');
            const started = Date.now();
            let article = previewScrollRef.current?.querySelector('article.md-doc');
            while (!article && Date.now() - started < 15000) {
                await new Promise(resolve => setTimeout(resolve, 100));
                article = previewScrollRef.current?.querySelector('article.md-doc');
            }
            if (!article) throw new Error('The formatted document did not open in time');
            const { exportMarkdownHtml } = await import('../../markdown/export-html.js');
            await exportMarkdownHtml(article);
            setExportState('idle');
        } catch (e) {
            console.error('HTML export failed', e);
            setExportState('failed');
        }
    }, [exportState, mdLayout, setLayout]);
    useEffect(() => {
        if (exportState !== 'failed') return undefined;
        const timer = setTimeout(() => setExportState('idle'), 4000);
        return () => clearTimeout(timer);
    }, [exportState]);

    const withTemplates = hasTemplates(diagramType);
    const blankCode = getBlankCode(diagramType);
    const typeLabel = DIAGRAM_TYPES[diagramType]?.label || diagramType;
    // A C4 model written as JSON is drawn only in Design view, so the preview explains that instead of staying blank
    const isC4Json = diagramType === 'c4' && !!textInput?.trim() && !textInput.includes('@startuml') && !textInput.includes('!include');

    // The empty editor's main button: the template gallery where one exists, otherwise a working example
    const handleStart = () => {
        if (withTemplates) setShowTemplates(true);
        else setTextInput(getStarterCode(diagramType));
    };

    // In the Markdown Write and Read layouts one pane fills the space; the editor stays mounted to keep its undo history
    const editorPaneClass = mdLayout === 'read' ? 'hidden'
        : mdLayout === 'write' ? 'flex-1 min-h-0'
            : 'h-1/2 md:h-auto md:w-1/2 border-b md:border-b-0 md:border-r border-slate-200';

    return (
        <div className="flex-1 min-h-0 min-w-0 flex flex-col z-10 relative">
        {isMarkdown && (
            <MarkdownToolbar editorRef={editorRef} editor={monacoEditor} readOnly={readOnly} layout={mdLayout} onLayoutChange={setLayout}
                onExportHtml={textInput.trim() ? exportHtml : undefined} exportState={exportState} />
        )}
        <div className="flex-1 min-h-0 min-w-0 flex flex-col md:flex-row relative">
            {/* Editor Panel: beside the preview from tablet width up, above the preview on a phone */}
            <div className={`${editorPaneClass} min-w-0 overflow-hidden flex flex-col relative bg-white`}>
                {!readOnly && diagramType === 'plantuml' && (
                    <PlantUmlToolbar 
                        detectedModel={detectedModel} 
                        contextModel={contextModel} 
                        onInsert={handleSnippetInsert}
                        onSnippetSelect={handleSnippetSelect}
                    />
                )}
                {!readOnly && diagramType === 'mermaid' && (
                    <MermaidToolbar 
                        detectedModel={detectedModel} 
                        contextModel={contextModel} 
                        onInsert={(code) => handleSnippetInsert(code, 'cursor')} 
                    />
                )}
                <div className="flex-1 min-h-0">
                    <MonacoWrapper
                        ref={editorRef}
                        value={textInput}
                        onChange={setTextInput}
                        language={monacoLanguageOf(diagramType)}
                        onCursorChange={(line, col) => setCursorPos({ line, col })}
                        readOnly={readOnly}
                        options={isMarkdown ? PROSE_OPTIONS : CODE_OPTIONS}
                        onReady={setMonacoEditor}
                    />
                </div>
                <div className="flex-none h-7 px-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>Ln {cursorPos.line}, Col {cursorPos.col}</span>
                    <span className="flex items-center gap-2">
                        <span>{(textInput || '').length.toLocaleString('en-GB')} {(textInput || '').length === 1 ? 'character' : 'characters'}</span>
                        <span className="w-px h-3 bg-slate-300" aria-hidden="true"></span>
                        <span>{DIAGRAM_TYPES[diagramType]?.label || diagramType}</span>
                        {readOnly && (<><span className="w-px h-3 bg-slate-300" aria-hidden="true"></span><span className="text-amber-700"><i className="fas fa-lock mr-1" aria-hidden="true"></i>Read-only</span></>)}
                    </span>
                </div>
                
                {/* Smith's proposal, reviewed one change at a time over the editor. The editor stays
                    mounted underneath, so its undo history survives the review. */}
                {proposal && (
                    <DiffReviewPane
                        original={textInput}
                        proposal={proposal}
                        currentType={diagramType}
                        readOnly={readOnly}
                        onCancel={onProposalDone}
                        onApply={(code) => {
                            if (proposal.type !== diagramType) {
                                onApplyRetyped?.(code, proposal.type);
                            } else if (editorRef.current?.applyEdits) {
                                editorRef.current.applyEdits(code);
                                editorRef.current.focus?.();
                            } else {
                                setTextInput(code);
                            }
                            onProposalDone?.();
                        }}
                    />
                )}

                {/* Empty State */}
                {!proposal && (!textInput || !textInput.trim()) && (
                    <div className="absolute inset-0 z-20 flex items-center justify-center bg-white p-6">
                        <div className="w-full max-w-xs text-center">
                            <span className="mx-auto mb-4 w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center" aria-hidden="true">
                                <i className="fas fa-code"></i>
                            </span>
                            <h3 className="text-[15px] font-semibold text-slate-900">{isMarkdown ? 'Start a document' : 'Start a diagram'}</h3>
                            <p className="mt-1 text-[13px] leading-relaxed text-slate-500">
                                {withTemplates ? `Pick a template in ${typeLabel}, or open a file from your computer.` : `Start from a working example in ${typeLabel}, or open a file from your computer.`}
                            </p>
                            <div className="mt-5 flex flex-col gap-2">
                                <Button variant="primary" size="lg" icon={withTemplates ? 'fas fa-th-large' : 'fas fa-play'} onClick={handleStart}>
                                    {withTemplates ? 'Choose a template' : 'Start from an example'}
                                </Button>
                                <Button variant="secondary" size="lg" icon="fas fa-folder-open" onClick={() => fileInputRef.current?.click()}>
                                    Open a file
                                </Button>
                                {blankCode && (
                                    <Button variant="ghost" size="md" icon="fas fa-plus" onClick={() => setTextInput(blankCode)}>
                                        Start with a blank canvas
                                    </Button>
                                )}
                            </div>
                            <p className="mt-4 text-xs text-slate-400">You can also drop a file anywhere on this page.</p>
                        </div>
                    </div>
                )}
            </div>

            {/* Preview Panel: a Markdown document has its own reading view, which draws each diagram in it */}
            {isMarkdown ? (
                mdLayout !== 'write' && (
                    <div className={`${mdLayout === 'read' ? 'flex-1' : 'h-1/2 md:h-auto md:w-1/2'} min-w-0 min-h-0 flex flex-col bg-white`}>
                        <LazyPanel name="Markdown preview" resetKey={diagramType}>
                            <MarkdownPreview
                                source={textInput}
                                layout={mdLayout}
                                scrollRef={previewScrollRef}
                                onGoToLine={goToMarkdownLine}
                                onToggleTask={readOnly ? undefined : toggleTask}
                                onReplaceDiagramCode={readOnly ? undefined : replaceDiagramCode}
                            />
                        </LazyPanel>
                    </div>
                )
            ) : (
            <PreviewPanel 
                svgContent={svgContent}
                htmlContent={htmlContent}
                warnings={previewWarnings}
                previewImage={previewImage}
                loading={loading}
                error={previewError}
                bpmnMissingDI={bpmnMissingDI}
                errorLine={errorLine}
                onElementClick={handleElementClick}
                onInlineAutoLayout={onInlineAutoLayout}
                autoLayoutProcessing={autoLayoutProcessing}
                onScrollToLine={scrollToLine}
                contextModel={contextModel}
                onSnippetSelect={handleSnippetSelect}
                onInsert={handleSnippetInsert}
                onRenameRequest={handleRenameRequest}
                onRetry={handleAutoFix}
                isFixing={isFixing}
                fixMessage={fixMessage}
                diagramType={diagramType}
                designOnly={isC4Json}
                onOpenDesign={onOpenDesign}
                layoutFix={showFixLayout ? layoutFix.state : null}
                onFixLayout={() => layoutFix.search((previewWarnings || []).length)}
                onApplyLayoutFix={handleApplyLayoutFix}
                onDismissLayoutFix={layoutFix.dismiss}
            />
            )}
        </div>

            <SnippetInsertionDialog 
                isOpen={!!snippetDialogSnippet}
                onClose={() => setSnippetDialogSnippet(null)}
                onInsert={handleSnippetInsert}
                snippet={snippetDialogSnippet}
                contextModel={contextModel}
                selectedElement={selectedElement}
            />
        </div>
    );
};
