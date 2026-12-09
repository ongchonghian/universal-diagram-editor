import { useEffect, useState } from 'react';
import { fixArchifyLayout } from '../../services/archify.js';

/**
 * The Fix layout search for one Archify Dataflow diagram, shared by the code view and the Markdown preview.
 * `state.status` is 'idle', 'searching', 'found', 'none' or 'error'. `state.base` is the code the search
 * started from: when `code` changes, an edit made during the search or after it drops the proposal,
 * so a proposal never overwrites the writer's change.
 */
export function useLayoutFix(code) {
    const [state, setState] = useState({ status: 'idle' });
    useEffect(() => {
        setState(current => (current.status === 'idle' || current.base === code ? current : { status: 'idle' }));
    }, [code]);

    /** Search from the current code. `problems` is the number of problems the warnings show. */
    const search = async (problems) => {
        if (state.status === 'searching') return;
        const base = code;
        setState({ status: 'searching', base });
        const result = await fixArchifyLayout(base, problems);
        setState(current => (current.base === base ? { ...result, base } : current));
    };
    const dismiss = () => setState({ status: 'idle' });
    /** The proposal's code when it still applies to the current code, or null. */
    const proposal = state.status === 'found' && state.base === code ? state.code : null;
    return { state, search, dismiss, proposal };
}
