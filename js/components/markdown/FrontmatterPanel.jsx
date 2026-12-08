import React, { useMemo } from 'react';
import { findFrontmatter } from '../../markdown/frontmatter.js';

const URL_PATTERN = /^https?:\/\/\S+$/i;

/** A long address shortened for reading: its host and the end of its path. */
const shortUrl = (url) => {
    try {
        const { host, pathname } = new URL(url);
        const path = pathname.replace(/\/$/, '');
        return path.length > 28 ? `${host}/…${path.slice(-20)}` : `${host}${path}`;
    } catch (e) {
        return url;
    }
};

const Note = ({ text }) => (text ? <span className="md-fm-note">{text}</span> : null);

/** One scalar: a link when it is a web address, labelled by its YAML comment when it has one. */
const Scalar = ({ value, comment }) => {
    const text = String(value);
    if (URL_PATTERN.test(text)) {
        return (
            <a href={text} target="_blank" rel="noopener noreferrer" title={text}>
                {comment || shortUrl(text)}
            </a>
        );
    }
    return (
        <>
            <span>{text}</span>
            <Note text={comment} />
        </>
    );
};

const Value = ({ value }) => {
    switch (value.kind) {
        case 'empty':
            return (
                <>
                    <span className="md-fm-empty">Not set</span>
                    <Note text={value.comment} />
                </>
            );
        case 'scalar':
            return <Scalar value={value.value} comment={value.comment} />;
        case 'list': {
            const simple = value.items.every(item => item.kind === 'scalar' && !URL_PATTERN.test(String(item.value)));
            if (simple) {
                return (
                    <>
                        <span className="md-fm-chips">
                            {value.items.map((item, i) => (
                                <span key={i} className="md-fm-chip" title={item.comment || undefined}>{String(item.value)}</span>
                            ))}
                        </span>
                        <Note text={value.comment} />
                    </>
                );
            }
            return (
                <>
                    <ul className="md-fm-list">
                        {value.items.map((item, i) => <li key={i}><Value value={item} /></li>)}
                    </ul>
                    <Note text={value.comment} />
                </>
            );
        }
        case 'map':
            return <Fields entries={value.entries} nested />;
        default:
            return null;
    }
};

const Fields = ({ entries, nested }) => (
    <dl className={`md-fm-fields${nested ? ' is-nested' : ''}`}>
        {entries.map((entry, i) => (
            <div key={`${entry.key}-${i}`} className="md-fm-row">
                <dt>{entry.key}</dt>
                <dd><Value value={entry.value} /></dd>
            </div>
        ))}
    </dl>
);

/**
 * The YAML frontmatter at the top of a document, as a panel of fields that starts closed.
 * @param {string} source  the whole document
 */
export const FrontmatterPanel = ({ source }) => {
    const frontmatter = useMemo(() => findFrontmatter(source), [source]);
    if (!frontmatter) return null;
    const { entries, error, raw } = frontmatter;
    if (!error && !entries.length) return null;
    const count = entries.length;
    return (
        <details className="md-frontmatter not-prose" data-line={1}>
            <summary>
                <i className="fas fa-chevron-right md-fm-chevron" aria-hidden="true"></i>
                <span className="md-fm-title">Properties</span>
                <span className="md-fm-count">
                    {error ? 'The YAML could not be read' : `${count} ${count === 1 ? 'field' : 'fields'}`}
                </span>
            </summary>
            {error ? (
                <div className="md-fm-error">
                    <p>{error}</p>
                    <pre><code>{raw}</code></pre>
                </div>
            ) : (
                <Fields entries={entries} />
            )}
        </details>
    );
};
