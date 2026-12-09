import { describe, it, expect, vi } from 'vitest';
import { checkNpmUpdates, buildInstallCommand, isBreakingUpdate, fetchLatestNpmVersion } from './npm-update-checker.js';

describe('isBreakingUpdate', () => {
    it('flags a change of major version', () => {
        expect(isBreakingUpdate('18.3.1', '19.0.0')).toBe(true);
    });
    it('treats minor and patch changes from 1.0.0 up as safe', () => {
        expect(isBreakingUpdate('19.2.0', '19.3.1')).toBe(false);
        expect(isBreakingUpdate('19.2.0', '19.2.4')).toBe(false);
    });
    it('flags a minor change below 1.0.0, which semver treats as breaking', () => {
        expect(isBreakingUpdate('0.8.5', '0.9.0')).toBe(true);
        expect(isBreakingUpdate('0.8.5', '0.8.6')).toBe(false);
    });
});

describe('checkNpmUpdates', () => {
    const installed = [
        { name: 'react', installed: '19.2.0' },
        { name: '@xyflow/react', installed: '12.12.1' },
        { name: 'dagre', installed: '0.8.5' },
        { name: 'broken', installed: '1.0.0' },
        { name: 'missing-from-lockfile', installed: null }
    ];
    const latest = { react: '19.3.1', '@xyflow/react': '12.12.1', dagre: '1.0.0' };
    const fetchLatest = vi.fn(async name => {
        if (!(name in latest)) throw new Error('HTTP 404');
        return latest[name];
    });

    it('lists only packages with a newer version, sorted by name, and marks breaking ones', async () => {
        const { updates } = await checkNpmUpdates(installed, { fetchLatest });
        expect(updates).toEqual([
            { name: 'dagre', current: '0.8.5', latest: '1.0.0', isMajor: true },
            { name: 'react', current: '19.2.0', latest: '19.3.1', isMajor: false }
        ]);
    });

    it('reports packages whose check failed, and skips packages with no installed version', async () => {
        fetchLatest.mockClear();
        const { failed } = await checkNpmUpdates(installed, { fetchLatest });
        expect(failed).toEqual(['broken']);
        expect(fetchLatest).not.toHaveBeenCalledWith('missing-from-lockfile');
    });
});

describe('buildInstallCommand', () => {
    it('pins each package to its latest version', () => {
        expect(buildInstallCommand([
            { name: 'react', latest: '19.3.1' },
            { name: '@xyflow/react', latest: '12.13.0' }
        ])).toBe('npm install react@19.3.1 @xyflow/react@12.13.0');
    });
    it('returns an empty string when there is no update', () => {
        expect(buildInstallCommand([])).toBe('');
    });
});

describe('fetchLatestNpmVersion', () => {
    it('reads the version from the registry latest endpoint, scoped names included', async () => {
        const fetchFn = vi.fn(async () => ({ ok: true, json: async () => ({ version: '12.13.0' }) }));
        await expect(fetchLatestNpmVersion('@xyflow/react', fetchFn)).resolves.toBe('12.13.0');
        expect(fetchFn.mock.calls[0][0]).toBe('https://registry.npmjs.org/@xyflow/react/latest');
    });
    it('throws on an HTTP error', async () => {
        const fetchFn = async () => ({ ok: false, status: 404 });
        await expect(fetchLatestNpmVersion('nope', fetchFn)).rejects.toThrow('HTTP 404');
    });
});
