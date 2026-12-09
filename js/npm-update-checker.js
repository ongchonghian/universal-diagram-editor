/**
 * npm Update Checker - Compare the npm packages the app was built with against
 * the latest versions on the npm registry.
 *
 * The browser can't install packages, so this module only reports updates and
 * builds the `npm install` command a developer runs in the project folder.
 */

import { compareVersions } from './library-registry.js';

const REGISTRY_URL = 'https://registry.npmjs.org';

/**
 * Fetch the version that the npm `latest` tag points to.
 * @param {string} name - Package name, scoped or not (for example '@xyflow/react')
 * @param {Function} fetchFn - fetch, or a stand-in for tests
 * @returns {Promise<string>}
 */
export async function fetchLatestNpmVersion(name, fetchFn = fetch) {
    const response = await fetchFn(`${REGISTRY_URL}/${name}/latest`, {
        headers: { Accept: 'application/json' }
    });
    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }
    const data = await response.json();
    if (!data?.version) {
        throw new Error('The registry response has no version');
    }
    return data.version;
}

/**
 * True when moving from `current` to `latest` may break the app under semver rules:
 * the major version changes, or, below 1.0.0, the minor version changes.
 */
export function isBreakingUpdate(current, latest) {
    const parse = v => String(v).replace(/^v/, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
    const [curMajor, curMinor] = parse(current);
    const [newMajor, newMinor] = parse(latest);
    if (curMajor !== newMajor) return true;
    return curMajor === 0 && curMinor !== newMinor;
}

/**
 * Check each installed package against the npm registry.
 * @param {Array<{name: string, installed: string|null}>} installed - From virtual:npm-versions
 * @param {Object} options
 * @param {Function} options.fetchLatest - (name) => Promise<latest version>
 * @returns {Promise<{updates: Array, failed: string[]}>} Updates sorted by name, and
 *          the names of packages whose latest version could not be fetched
 */
export async function checkNpmUpdates(installed, { fetchLatest = name => fetchLatestNpmVersion(name) } = {}) {
    const candidates = installed.filter(p => p.installed);
    const results = await Promise.allSettled(candidates.map(p => fetchLatest(p.name)));

    const updates = [];
    const failed = [];
    results.forEach((result, i) => {
        const pkg = candidates[i];
        if (result.status === 'rejected') {
            console.warn(`Failed to check npm version for ${pkg.name}:`, result.reason);
            failed.push(pkg.name);
            return;
        }
        const latest = result.value;
        if (compareVersions(pkg.installed, latest) < 0) {
            updates.push({
                name: pkg.name,
                current: pkg.installed,
                latest,
                isMajor: isBreakingUpdate(pkg.installed, latest)
            });
        }
    });

    updates.sort((a, b) => a.name.localeCompare(b.name));
    return { updates, failed };
}

/**
 * Build the command that installs the given updates, for example
 * `npm install react@19.4.0 react-dom@19.4.0`. Returns '' for an empty list.
 */
export function buildInstallCommand(updates) {
    if (!updates || updates.length === 0) return '';
    return 'npm install ' + updates.map(u => `${u.name}@${u.latest}`).join(' ');
}
