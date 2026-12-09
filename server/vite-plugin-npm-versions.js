/**
 * Vite plugin: gives the app the exact npm versions it was built with.
 *
 * The Library updates panel runs in the browser, so it can't read node_modules.
 * This plugin reads package.json and package-lock.json when Vite builds or serves
 * the app, and serves the result as the virtual module `virtual:npm-versions`:
 *
 *   import installed from 'virtual:npm-versions';
 *   // [{ name: 'react', range: '^19.2.0', installed: '19.3.1' }, ...]
 *
 * Only the runtime `dependencies` are listed: the libraries the app ships with.
 */

import fs from 'node:fs';
import path from 'node:path';

const VIRTUAL_ID = 'virtual:npm-versions';
const RESOLVED_ID = '\0' + VIRTUAL_ID;

/**
 * Read the direct runtime dependencies and the version npm installed for each.
 * @param {string} rootDir - The folder that holds package.json
 * @returns {Array<{name: string, range: string, installed: string|null}>}
 */
export function readInstalledDependencies(rootDir) {
    const readJson = file => {
        try {
            return JSON.parse(fs.readFileSync(path.join(rootDir, file), 'utf8'));
        } catch {
            return null;
        }
    };

    const pkg = readJson('package.json') || {};
    const lockPackages = readJson('package-lock.json')?.packages || {};

    return Object.entries(pkg.dependencies || {})
        .map(([name, range]) => {
            const installed = lockPackages[`node_modules/${name}`]?.version
                // Fall back to node_modules when the lockfile is missing or out of date
                ?? readJson(path.join('node_modules', name, 'package.json'))?.version
                ?? null;
            return { name, range, installed };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
}

export function npmVersionsPlugin() {
    let rootDir = process.cwd();

    return {
        name: 'npm-versions',
        configResolved(config) {
            rootDir = config.root;
        },
        resolveId(id) {
            return id === VIRTUAL_ID ? RESOLVED_ID : null;
        },
        load(id) {
            if (id !== RESOLVED_ID) return null;
            return `export default ${JSON.stringify(readInstalledDependencies(rootDir))};`;
        },
        // Reload the list when someone installs or updates a package while the dev server runs
        configureServer(server) {
            const files = ['package.json', 'package-lock.json'].map(f => path.join(rootDir, f));
            server.watcher.add(files);
            server.watcher.on('change', file => {
                if (!files.includes(file)) return;
                const mod = server.moduleGraph.getModuleById(RESOLVED_ID);
                if (mod) server.moduleGraph.invalidateModule(mod);
            });
        }
    };
}
