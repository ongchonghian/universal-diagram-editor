import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readInstalledDependencies, npmVersionsPlugin } from './vite-plugin-npm-versions.js';

let dir;

beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'npm-versions-'));
    const write = (file, data) => {
        fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
        fs.writeFileSync(path.join(dir, file), JSON.stringify(data));
    };
    write('package.json', {
        dependencies: { react: '^19.2.0', '@xyflow/react': '^12.10.0', 'only-in-node-modules': '^1.0.0', 'not-installed': '^2.0.0' },
        devDependencies: { vite: '^7.0.0' }
    });
    write('package-lock.json', {
        lockfileVersion: 3,
        packages: {
            'node_modules/react': { version: '19.3.1' },
            'node_modules/@xyflow/react': { version: '12.12.1' },
            'node_modules/vite': { version: '7.1.0' }
        }
    });
    write('node_modules/only-in-node-modules/package.json', { version: '1.4.0' });
});

afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
});

describe('readInstalledDependencies', () => {
    it('lists runtime dependencies with their installed versions, sorted by name', () => {
        expect(readInstalledDependencies(dir)).toEqual([
            { name: '@xyflow/react', range: '^12.10.0', installed: '12.12.1' },
            { name: 'not-installed', range: '^2.0.0', installed: null },
            { name: 'only-in-node-modules', range: '^1.0.0', installed: '1.4.0' },
            { name: 'react', range: '^19.2.0', installed: '19.3.1' }
        ]);
    });

    it('returns an empty list when the folder has no package.json', () => {
        expect(readInstalledDependencies(path.join(dir, 'empty'))).toEqual([]);
    });
});

describe('npmVersionsPlugin', () => {
    it('serves the list as the virtual:npm-versions module', () => {
        const plugin = npmVersionsPlugin();
        plugin.configResolved({ root: dir });
        const id = plugin.resolveId('virtual:npm-versions');
        expect(id).toBeTruthy();
        expect(plugin.resolveId('react')).toBeNull();
        const code = plugin.load(id);
        expect(code).toMatch(/^export default \[/);
        expect(code).toContain('"installed":"19.3.1"');
    });
});
