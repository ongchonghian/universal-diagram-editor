import React, { useEffect, useRef, useState } from 'react';
import { toggleWrap, insertLink, toggleLinePrefix, setHeading, insertBlock, tableBlock } from '../../markdown/format.js';
import { ARCHIFY_STARTERS, archifyBlock } from '../../markdown/archify-starters.js';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const MOD = isMac ? '⌘' : 'Ctrl+';
const SHIFT = isMac ? '⇧' : 'Shift+';

// Diagram blocks the Insert menu offers; `$0…$0` marks the text selected after inserting
export const DIAGRAMS = [
    { label: 'Mermaid flowchart', block: '```mermaid\nflowchart LR\n    A[$0Start$0] --> B{Decision}\n    B -- Yes --> C[Do the work]\n    B -- No --> D[Stop]\n```' },
    { label: 'Mermaid sequence', block: '```mermaid\nsequenceDiagram\n    participant U as $0User$0\n    participant S as Service\n    U->>S: Request\n    S-->>U: Response\n```' },
    { label: 'Mermaid timeline', block: '```mermaid\ngantt\n    dateFormat YYYY-MM-DD\n    section $0Work$0\n    First task  :a1, 2027-01-04, 5d\n    Second task :after a1, 3d\n```' },
    { label: 'PlantUML sequence', block: '```plantuml\n@startuml\nactor $0User$0\nUser -> Service: Request\nService --> User: Response\n@enduml\n```' },
    { label: 'GraphViz graph', block: '```dot\ndigraph {\n    rankdir=LR;\n    "$0Start$0" -> "Middle" -> "End";\n}\n```' },
    { label: 'D2 diagram', block: '```d2\n$0user$0 -> api: Request\napi -> database: Query\n```' },
    { label: 'Vega-Lite chart', block: '```vega-lite\n{\n  "data": {"values": [{"month": "Jan", "orders": 28}, {"month": "Feb", "orders": 55}, {"month": "Mar", "orders": 43}]},\n  "mark": "bar",\n  "encoding": {\n    "x": {"field": "month", "type": "ordinal", "sort": null},\n    "y": {"field": "orders", "type": "quantitative"}\n  }\n}\n```' },
    // Drawn by the editor's own server (see server/archify-render.js), so these need `npm run dev` or `npm run preview`
    ...ARCHIFY_STARTERS.map(starter => ({ label: starter.label, group: 'Archify', block: archifyBlock(starter) }))
];

const HEADINGS = [
    { level: 1, label: 'Heading 1', className: 'text-[15px] font-bold' },
    { level: 2, label: 'Heading 2', className: 'text-[14px] font-semibold' },
    { level: 3, label: 'Heading 3', className: 'text-[13px] font-semibold' },
    { level: 0, label: 'Plain text', className: 'text-[13px]' }
];

const ToolButton = ({ icon, label, shortcut, onClick, disabled }) => (
    <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        title={shortcut ? `${label} (${shortcut})` : label}
        aria-label={label}
        className="w-8 h-8 shrink-0 inline-flex items-center justify-center rounded-md text-[13px] text-slate-500 hover:text-slate-900 hover:bg-slate-100 active:scale-95 transition disabled:opacity-40 disabled:pointer-events-none focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
    >
        <i className={icon} aria-hidden="true"></i>
    </button>
);

const Divider = () => <span className="w-px h-5 bg-slate-200 mx-1 shrink-0" aria-hidden="true"></span>;

/** Splits menu items into runs that share a `group`, in order; items with no group form a run of their own. */
export const menuGroups = (items) => items.reduce((runs, item) => {
    const group = item.group || null;
    const last = runs[runs.length - 1];
    if (last && last.group === group) last.entries.push(item);
    else runs.push({ group, entries: [item] });
    return runs;
}, []);

/** A button that opens a short list of choices. Escape or a click elsewhere closes it. */
const MenuButton = ({ icon, label, items, onPick, disabled, wide }) => {
    // Where the open menu sits, from its button: the toolbar scrolls sideways, which would clip a menu inside it
    const [open, setOpen] = useState(null);
    const rootRef = useRef(null);
    const listRef = useRef(null);

    useEffect(() => {
        if (!open) return undefined;
        const close = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(null); };
        const onKey = (e) => {
            if (e.key === 'Escape') { setOpen(null); rootRef.current?.querySelector('button')?.focus(); }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const options = [...(listRef.current?.querySelectorAll('[role="menuitem"]') || [])];
                const i = options.indexOf(document.activeElement);
                const next = e.key === 'ArrowDown' ? (i + 1) % options.length : (i - 1 + options.length) % options.length;
                options[next]?.focus();
            }
        };
        const dismiss = () => setOpen(null);
        document.addEventListener('mousedown', close);
        document.addEventListener('keydown', onKey);
        window.addEventListener('resize', dismiss);
        // Keyboard users land on the first choice
        listRef.current?.querySelector('[role="menuitem"]')?.focus({ preventScroll: true });
        return () => {
            document.removeEventListener('mousedown', close);
            document.removeEventListener('keydown', onKey);
            window.removeEventListener('resize', dismiss);
        };
    }, [open]);

    return (
        <div ref={rootRef} className="relative shrink-0">
            <button
                type="button"
                onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    setOpen(v => (v ? null : { top: r.bottom + 4, left: r.left }));
                }}
                disabled={disabled}
                aria-haspopup="menu"
                aria-expanded={!!open}
                className={`h-8 px-2 inline-flex items-center gap-1.5 rounded-md text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-40 disabled:pointer-events-none ${open ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'}`}
            >
                <i className={`${icon} text-[12px]`} aria-hidden="true"></i>
                <span className="hidden md:inline">{label}</span>
                <i className="fas fa-chevron-down text-[9px] text-slate-400" aria-hidden="true"></i>
            </button>
            {open && (
                // No entrance animation: a menu appears at once, so it never feels slow
                // A long menu scrolls inside the window instead of running off its bottom edge
                <div ref={listRef} role="menu" aria-label={label} style={{ top: open.top, left: open.left, maxHeight: `calc(100vh - ${open.top + 8}px)` }} className={`fixed z-40 ${wide ? 'min-w-[200px]' : 'min-w-[150px]'} overflow-y-auto bg-white rounded-lg shadow-lg ring-1 ring-slate-900/10 py-1`}>
                    {menuGroups(items).map(({ group, entries }) => {
                        const buttons = entries.map(item => (
                            <button
                                key={item.label}
                                type="button"
                                role="menuitem"
                                onClick={() => { setOpen(null); onPick(item); }}
                                className={`w-full text-left px-3 py-1.5 text-slate-700 hover:bg-slate-100 focus:bg-slate-100 focus:outline-none ${item.className || 'text-[13px]'}`}
                            >
                                {item.label}
                            </button>
                        ));
                        return group
                            ? (
                                <div key={group} role="group" aria-label={group} className="mt-1 pt-1 border-t border-slate-100">
                                    <div aria-hidden="true" className="px-3 pt-1 pb-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{group}</div>
                                    {buttons}
                                </div>
                            )
                            : <React.Fragment key="ungrouped">{buttons}</React.Fragment>;
                    })}
                </div>
            )}
        </div>
    );
};

const EXPORT_LABELS = {
    idle: 'Export HTML',
    busy: 'Exporting…',
    failed: 'Export failed'
};

/** Saves the formatted document, with its drawn diagrams, as one HTML file. */
const ExportButton = ({ onExport, state }) => (
    <button
        type="button"
        onClick={onExport}
        disabled={!onExport || state === 'busy'}
        aria-label={EXPORT_LABELS[state] || EXPORT_LABELS.idle}
        title={state === 'failed'
            ? 'The HTML file could not be made. Try again in a moment.'
            : 'Save the formatted document, with its diagrams, as an HTML file that opens in any browser'}
        className={`h-8 px-2 mr-1 shrink-0 inline-flex items-center gap-1.5 rounded-md text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-40 disabled:pointer-events-none ${state === 'failed' ? 'text-red-600 hover:bg-red-50' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'}`}
    >
        <i className={`fas ${state === 'busy' ? 'fa-spinner fa-spin' : state === 'failed' ? 'fa-triangle-exclamation' : 'fa-file-export'} text-[12px]`} aria-hidden="true"></i>
        <span className="hidden md:inline">{EXPORT_LABELS[state] || EXPORT_LABELS.idle}</span>
    </button>
);

const LAYOUTS = [
    { id: 'write', icon: 'fas fa-pen', label: 'Write' },
    { id: 'split', icon: 'fas fa-columns', label: 'Split' },
    { id: 'read', icon: 'fas fa-book-open', label: 'Read' }
];

/**
 * The commands, so the toolbar and the keyboard shortcuts run the same code.
 * Each takes the wrapper's ref and applies one formatting command as one undo step.
 */
const COMMANDS = {
    bold: (s) => toggleWrap(s, '**', 'bold text'),
    italic: (s) => toggleWrap(s, '*', 'italic text'),
    strike: (s) => toggleWrap(s, '~~', 'text'),
    code: (s) => toggleWrap(s, '`', 'code'),
    link: insertLink,
    bullet: (s) => toggleLinePrefix(s, 'bullet'),
    numbered: (s) => toggleLinePrefix(s, 'numbered'),
    task: (s) => toggleLinePrefix(s, 'task'),
    quote: (s) => toggleLinePrefix(s, 'quote'),
    codeBlock: (s) => insertBlock(s, '```$0text$0\n\n```'),
    table: (s) => insertBlock(s, tableBlock(3, 2)),
    rule: (s) => insertBlock(s, '---')
};

const SHORTCUTS = [
    { id: 'bold', label: 'Bold', keys: (m) => m.KeyMod.CtrlCmd | m.KeyCode.KeyB },
    { id: 'italic', label: 'Italic', keys: (m) => m.KeyMod.CtrlCmd | m.KeyCode.KeyI },
    { id: 'link', label: 'Link', keys: (m) => m.KeyMod.CtrlCmd | m.KeyCode.KeyK },
    { id: 'code', label: 'Inline code', keys: (m) => m.KeyMod.CtrlCmd | m.KeyCode.KeyE },
    { id: 'strike', label: 'Strikethrough', keys: (m) => m.KeyMod.CtrlCmd | m.KeyMod.Shift | m.KeyCode.KeyX }
];

/**
 * Formatting tools for the Markdown editor, and the switch between the Write, Split and Read layouts.
 * @param {object} editorRef  the MonacoWrapper ref, with transform()
 * @param {object} editor     the Monaco editor once it has loaded, for the keyboard shortcuts
 */
export const MarkdownToolbar = ({ editorRef, editor, readOnly, layout, onLayoutChange, onExportHtml, exportState = 'idle' }) => {
    const run = (id) => editorRef.current?.transform?.(COMMANDS[id]);
    const editing = layout !== 'read' && !readOnly;

    // The shortcuts work only while the editor holds Markdown, so other notations keep Monaco's own keys
    useEffect(() => {
        const monaco = window.monaco;
        if (!editor || !monaco || editor.__markdownShortcuts) return;
        editor.__markdownShortcuts = true;
        for (const s of SHORTCUTS) {
            editor.addAction({
                id: `markdown.${s.id}`,
                label: `Markdown: ${s.label}`,
                keybindings: [s.keys(monaco)],
                precondition: 'editorLangId == markdown && !editorReadonly',
                run: () => editorRef.current?.transform?.(COMMANDS[s.id])
            });
        }
    }, [editor, editorRef]);

    return (
        <div className="flex-none h-11 px-2 bg-white border-b border-slate-200 flex items-center gap-1 min-w-0" role="toolbar" aria-label="Markdown formatting">
            <div className={`flex-1 min-w-0 flex items-center gap-0.5 overflow-x-auto no-scrollbar ${editing ? '' : 'invisible'}`} aria-hidden={!editing || undefined}>
                <MenuButton icon="fas fa-heading" label="Heading" items={HEADINGS} disabled={!editing}
                    onPick={(item) => editorRef.current?.transform?.((s) => setHeading(s, item.level))} />
                <Divider />
                <ToolButton icon="fas fa-bold" label="Bold" shortcut={`${MOD}B`} onClick={() => run('bold')} disabled={!editing} />
                <ToolButton icon="fas fa-italic" label="Italic" shortcut={`${MOD}I`} onClick={() => run('italic')} disabled={!editing} />
                <ToolButton icon="fas fa-strikethrough" label="Strikethrough" shortcut={`${MOD}${SHIFT}X`} onClick={() => run('strike')} disabled={!editing} />
                <ToolButton icon="fas fa-code" label="Inline code" shortcut={`${MOD}E`} onClick={() => run('code')} disabled={!editing} />
                <ToolButton icon="fas fa-link" label="Link" shortcut={`${MOD}K`} onClick={() => run('link')} disabled={!editing} />
                <Divider />
                <ToolButton icon="fas fa-list-ul" label="Bulleted list" onClick={() => run('bullet')} disabled={!editing} />
                <ToolButton icon="fas fa-list-ol" label="Numbered list" onClick={() => run('numbered')} disabled={!editing} />
                <ToolButton icon="fas fa-list-check" label="Task list" onClick={() => run('task')} disabled={!editing} />
                <ToolButton icon="fas fa-quote-left" label="Quote" onClick={() => run('quote')} disabled={!editing} />
                <Divider />
                <ToolButton icon="fas fa-table" label="Table" onClick={() => run('table')} disabled={!editing} />
                <ToolButton icon="fas fa-file-code" label="Code block" onClick={() => run('codeBlock')} disabled={!editing} />
                <ToolButton icon="fas fa-minus" label="Divider line" onClick={() => run('rule')} disabled={!editing} />
                <MenuButton icon="fas fa-diagram-project" label="Diagram" items={DIAGRAMS} wide disabled={!editing}
                    onPick={(item) => editorRef.current?.transform?.((s) => insertBlock(s, item.block))} />
            </div>

            <ExportButton onExport={onExportHtml} state={exportState} />

            <div className="flex items-center bg-slate-100 rounded-md p-0.5 shrink-0" role="group" aria-label="Layout">
                {LAYOUTS.map(({ id, icon, label }) => {
                    const active = layout === id;
                    return (
                        <button
                            key={id}
                            type="button"
                            onClick={() => onLayoutChange(id)}
                            aria-pressed={active}
                            title={id === 'write' ? 'Show only the editor' : id === 'split' ? 'Show the editor and the document side by side' : 'Show only the document'}
                            className={`h-7 px-2.5 inline-flex items-center gap-1.5 text-xs font-medium rounded transition-colors ${active ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-900/5' : 'text-slate-500 hover:text-slate-800'}`}
                        >
                            <i className={`${icon} text-[11px] ${active ? 'text-indigo-600' : ''}`} aria-hidden="true"></i>
                            <span className="hidden sm:inline">{label}</span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
};
