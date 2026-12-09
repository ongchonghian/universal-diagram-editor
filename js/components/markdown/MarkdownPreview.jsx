import React, { Suspense, lazy, useDeferredValue, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import 'katex/dist/katex.min.css';
import './markdown.css';
import { DiagramBlock } from './DiagramBlock.jsx';
import { diagramForFence } from '../../markdown/fences.js';
import {
    REMARK_PLUGINS, REMARK_REHYPE_OPTIONS, rehypePluginsFor, findAnchorTarget,
    mayContainHtml, loadRehypeRaw, mayHaveFrontmatter
} from '../../markdown/pipeline.js';

// The panel brings the YAML parser, about 32 KB gzipped, so it loads only for documents with frontmatter
const FrontmatterPanel = lazy(() => import('./FrontmatterPanel.jsx').then(m => ({ default: m.FrontmatterPanel })));

/** The plain text inside a hast node, such as the code in a code block. */
const textOf = (node) => {
    if (!node) return '';
    if (node.type === 'text') return node.value;
    return (node.children || []).map(textOf).join('');
};

const languageOf = (codeNode) => {
    const classes = codeNode?.properties?.className || [];
    const found = (Array.isArray(classes) ? classes : [classes]).find(c => String(c).startsWith('language-'));
    return found ? String(found).slice('language-'.length) : '';
};

const CodeBlock = ({ lang, line, children }) => {
    const [copied, setCopied] = useState(false);
    const preRef = useRef(null);
    useEffect(() => {
        if (!copied) return undefined;
        const timer = setTimeout(() => setCopied(false), 1600);
        return () => clearTimeout(timer);
    }, [copied]);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(preRef.current?.innerText || '');
            setCopied(true);
        } catch (e) { /* the browser refused the clipboard; the code stays selectable */ }
    };
    return (
        <div className="md-code-block not-prose" data-line={line}>
            <div className="md-code-head">
                <span>{lang || 'Text'}</span>
                <button type="button" className="md-text-button" onClick={copy} aria-live="polite">
                    <i className={`fas ${copied ? 'fa-check' : 'fa-copy'}`} aria-hidden="true"></i>
                    {copied ? 'Copied' : 'Copy'}
                </button>
            </div>
            <pre ref={preRef}>{children}</pre>
        </div>
    );
};

const HEADING_TAGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

/**
 * The reading view of a Markdown document. Diagram code blocks are drawn in place.
 *
 * @param {string} source            the document
 * @param {'split'|'read'} layout     split sits beside the editor; read fills the pane, with an outline
 * @param {(line:number)=>void} onGoToLine   show a line in the editor
 * @param {(line:number)=>void} onToggleTask tick or clear the task box on a line
 * @param {(fenceLine:number, oldCode:string, newCode:string)=>boolean} onReplaceDiagramCode
 *   replace a diagram block's code, for Fix layout; false when the block has changed since it was drawn
 * @param {object} scrollRef          receives the scrolling element, for scroll sync with the editor
 */
export const MarkdownPreview = ({ source, layout = 'split', onGoToLine, onToggleTask, onReplaceDiagramCode, scrollRef }) => {
    // Typing stays smooth in a long document: React draws the preview when the editor is idle
    const text = useDeferredValue(source);
    const articleRef = useRef(null);
    const localScrollRef = useRef(null);
    const [outline, setOutline] = useState([]);
    const [activeId, setActiveId] = useState(null);

    // The callbacks change on every render of the editor; the components read them through refs
    const goToRef = useRef(onGoToLine);
    goToRef.current = onGoToLine;
    const toggleRef = useRef(onToggleTask);
    toggleRef.current = onToggleTask;
    const replaceRef = useRef(onReplaceDiagramCode);
    replaceRef.current = onReplaceDiagramCode;

    const setScroller = useCallback((el) => {
        localScrollRef.current = el;
        if (scrollRef) scrollRef.current = el;
    }, [scrollRef]);

    const components = useMemo(() => {
        const goTo = (line) => goToRef.current?.(line);
        const replaceCode = (fenceLine, oldCode, newCode) => replaceRef.current?.(fenceLine, oldCode, newCode) ?? false;
        const heading = (Tag) => ({ node, children, ...props }) => (
            <Tag {...props}>
                {children}
                {props.id && Tag !== 'h1' && (
                    <a href={`#${props.id}`} className="md-anchor" aria-label="Link to this section">#</a>
                )}
            </Tag>
        );
        return {
            ...Object.fromEntries(HEADING_TAGS.map(tag => [tag, heading(tag)])),
            pre: ({ node, children, ...props }) => {
                const codeNode = node?.children?.find(c => c.type === 'element' && c.tagName === 'code');
                const lang = languageOf(codeNode);
                const line = props['data-line'];
                const diagram = diagramForFence(lang);
                if (diagram) {
                    // A fence's text ends with a newline, which is not part of the diagram
                    const code = textOf(codeNode).replace(/\n$/, '');
                    return <DiagramBlock {...diagram} code={code} line={line} onGoToLine={goToRef.current ? goTo : undefined} onReplaceCode={replaceRef.current ? replaceCode : undefined} />;
                }
                return <CodeBlock lang={lang} line={line}>{children}</CodeBlock>;
            },
            table: ({ node, ...props }) => (
                <div className="md-table-wrap" data-line={props['data-line']}><table {...props} /></div>
            ),
            a: ({ node, href = '', children, ...props }) => {
                if (href.startsWith('#')) {
                    const jump = (e) => {
                        const target = findAnchorTarget(localScrollRef.current, href);
                        if (!target) return;
                        e.preventDefault();
                        target.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
                    };
                    return <a href={href} onClick={jump} {...props}>{children}</a>;
                }
                return <a href={href} target="_blank" rel="noopener noreferrer" {...props}>{children}</a>;
            },
            img: ({ node, ...props }) => <img loading="lazy" decoding="async" {...props} />,
            input: ({ node, ...props }) => {
                if (props.type !== 'checkbox') return <input {...props} />;
                const canToggle = !!toggleRef.current;
                return (
                    <input
                        type="checkbox"
                        className="md-task"
                        checked={!!props.checked}
                        disabled={!canToggle}
                        aria-label={props.checked ? 'Done: select to mark as not done' : 'Not done: select to mark as done'}
                        onChange={(e) => {
                            const line = Number(e.currentTarget.closest('li[data-line]')?.getAttribute('data-line'));
                            if (line) toggleRef.current?.(line);
                        }}
                    />
                );
            }
        };
    }, []);

    // The outline lists the document's sections, for the reading layout
    useEffect(() => {
        const article = articleRef.current;
        if (!article) return;
        const headings = [...article.querySelectorAll('h2[id], h3[id]')].map(h => ({
            id: h.id,
            level: Number(h.tagName[1]),
            text: h.textContent.replace(/#$/, '').trim()
        }));
        setOutline(prev => (JSON.stringify(prev) === JSON.stringify(headings) ? prev : headings));
    }, [text]);

    // Mark the section the reader is in
    useEffect(() => {
        const scroller = localScrollRef.current;
        if (layout !== 'read' || !scroller || outline.length < 2) return undefined;
        const update = () => {
            const top = scroller.getBoundingClientRect().top + 96;
            let current = outline[0].id;
            for (const item of outline) {
                const el = scroller.querySelector(`[id="${CSS.escape(item.id)}"]`);
                if (el && el.getBoundingClientRect().top <= top) current = item.id;
            }
            setActiveId(current);
        };
        update();
        scroller.addEventListener('scroll', update, { passive: true });
        return () => scroller.removeEventListener('scroll', update);
    }, [layout, outline]);

    // Double-click any part of the preview to edit the text that made it
    const handleDoubleClick = (e) => {
        if (!goToRef.current || e.target.closest('a, button, input, dialog')) return;
        const line = Number(e.target.closest('[data-line]')?.getAttribute('data-line'));
        if (line) goToRef.current(line);
    };

    // The HTML parser loads the first time the document holds HTML, then stays
    const [rehypeRaw, setRehypeRaw] = useState(null);
    const needsHtml = !rehypeRaw && mayContainHtml(text);
    useEffect(() => {
        if (!needsHtml) return undefined;
        let current = true;
        loadRehypeRaw().then(plugin => { if (current) setRehypeRaw(() => plugin); }).catch(() => {});
        return () => { current = false; };
    }, [needsHtml]);
    const rehypePlugins = useMemo(() => rehypePluginsFor(rehypeRaw), [rehypeRaw]);

    const showOutline = layout === 'read' && outline.length >= 2;
    const stale = text !== source;

    return (
        <div ref={setScroller} className="flex-1 min-h-0 overflow-auto ui-scroll bg-white md-scroller">
            <div className={`md-page${layout === 'read' ? ' md-page--read' : ''}${showOutline ? ' has-outline' : ''}`}>
                <article
                    ref={articleRef}
                    className={`md-doc prose prose-slate max-w-none${stale ? ' is-stale' : ''}`}
                    onDoubleClick={handleDoubleClick}
                >
                    {text.trim() ? (
                        <>
                            {mayHaveFrontmatter(text) && (
                                <Suspense fallback={null}>
                                    <FrontmatterPanel source={text} />
                                </Suspense>
                            )}
                            <ReactMarkdown
                                remarkPlugins={REMARK_PLUGINS}
                                remarkRehypeOptions={REMARK_REHYPE_OPTIONS}
                                rehypePlugins={rehypePlugins}
                                components={components}
                            >
                                {text}
                            </ReactMarkdown>
                        </>
                    ) : (
                        <p className="md-empty">The document is empty. Write some Markdown in the editor and the formatted document appears here.</p>
                    )}
                </article>
                {showOutline && (
                    <nav className="md-outline" aria-label="On this page">
                        <p className="md-outline-title">On this page</p>
                        <ul>
                            {outline.map(item => (
                                <li key={item.id} className={item.level === 3 ? 'is-sub' : undefined}>
                                    <a
                                        href={`#${item.id}`}
                                        aria-current={activeId === item.id ? 'location' : undefined}
                                        onClick={(e) => {
                                            const el = localScrollRef.current?.querySelector(`[id="${CSS.escape(item.id)}"]`);
                                            if (!el) return;
                                            e.preventDefault();
                                            el.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
                                        }}
                                    >
                                        {item.text}
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </nav>
                )}
            </div>
        </div>
    );
};
