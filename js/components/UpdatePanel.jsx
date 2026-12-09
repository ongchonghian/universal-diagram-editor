import React, { useState, useEffect, useRef } from 'react';
import installedNpmPackages from 'virtual:npm-versions';
import { updateManager } from '../update-manager.js';
import { checkNpmUpdates, buildInstallCommand } from '../npm-update-checker.js';
import { Modal, ModalHeader, ModalFooter, Button, Spinner } from './common.jsx';

const countText = (n) => (n === 1 ? '1 update is available.' : `${n} updates are available.`);

// One library or package: its name, the current version → the latest version, and a badge
const UpdateRow = ({ name, current, latest, isMajor }) => (
    <li className="flex justify-between items-center gap-3 px-3 py-2.5">
        <div className="min-w-0">
            <p className="text-[13px] font-medium text-slate-900 truncate">{name}</p>
            <p className="text-xs text-slate-500 tabular-nums">
                {current || 'Unknown version'}
                <i className="fas fa-arrow-right text-[9px] mx-1.5 text-slate-400" aria-hidden="true"></i>
                <span className="font-medium text-slate-800">{latest}</span>
            </p>
        </div>
        <span className={`text-[11px] font-medium px-1.5 h-5 inline-flex items-center rounded shrink-0 ${isMajor ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>
            {isMajor ? 'Major update' : 'Update available'}
        </span>
    </li>
);

const UpdateList = ({ items }) => (
    <ul className="rounded-lg border border-slate-200 max-h-52 overflow-y-auto ui-scroll divide-y divide-slate-100">
        {items.map(item => <UpdateRow key={item.name} {...item} />)}
    </ul>
);

// A shell command with a button that copies the command
const CommandBlock = ({ label, note, command }) => {
    // 'idle', 'copied', or 'selected' when the browser blocks the clipboard
    const [copyState, setCopyState] = useState('idle');
    const preRef = useRef(null);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(command);
            setCopyState('copied');
        } catch (err) {
            // The browser blocked the clipboard, so select the command for the user to copy
            console.warn('Clipboard write blocked; selecting the command instead:', err);
            const range = document.createRange();
            range.selectNodeContents(preRef.current);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
            setCopyState('selected');
        }
        setTimeout(() => setCopyState('idle'), 3000);
    };

    const buttonText = { idle: 'Copy command', copied: 'Copied', selected: 'Selected: press ⌘C or Ctrl+C' }[copyState];

    return (
        <div className="mt-3">
            <div className="flex items-center justify-between gap-2 mb-1.5">
                <p className="text-xs font-medium text-slate-700">{label}</p>
                <Button variant="ghost" size="sm" icon={copyState === 'copied' ? 'fas fa-check' : 'far fa-copy'} onClick={copy} aria-live="polite">
                    {buttonText}
                </Button>
            </div>
            <pre ref={preRef} className="text-xs font-mono bg-slate-900 text-slate-100 rounded-md px-3 py-2 whitespace-pre-wrap break-all select-all">{command}</pre>
            {note && <p className="text-xs text-slate-500 mt-1.5">{note}</p>}
        </div>
    );
};

const SectionHeading = ({ title, description }) => (
    <div className="mb-3">
        <h4 className="text-[13px] font-semibold text-slate-900">{title}</h4>
        <p className="text-xs text-slate-500 mt-0.5">{description}</p>
    </div>
);

const StatusLine = ({ busy, text }) => (
    <div className="mb-3 flex items-center gap-2 min-h-5">
        {busy ? <Spinner text={text} /> : <p className="text-[13px] text-slate-700" role="status">{text}</p>}
    </div>
);

// Update Management Panel
export const UpdatePanel = ({ isOpen, onClose }) => {
    // Libraries that index.html loads from a CDN
    const [cdnUpdates, setCdnUpdates] = useState([]);
    const [cdnChecking, setCdnChecking] = useState(false);
    const [cdnStatus, setCdnStatus] = useState('');
    const [downloading, setDownloading] = useState(false);

    // npm packages that Vite bundles into the app
    const [npmUpdates, setNpmUpdates] = useState([]);
    const [npmChecking, setNpmChecking] = useState(false);
    const [npmStatus, setNpmStatus] = useState('');

    useEffect(() => {
        if (isOpen) {
            checkUpdates();
        }
    }, [isOpen]);

    const checkCdnUpdates = async () => {
        setCdnChecking(true);
        setCdnStatus('Checking for updates…');
        try {
            const updatable = await updateManager.checkForUpdates();
            setCdnUpdates(updatable);
            setCdnStatus(updatable.length === 0 ? 'Every CDN link uses the latest version.' : countText(updatable.length));
        } catch (err) {
            console.error(err);
            setCdnStatus('The update check failed. Check the network connection, then try again.');
        } finally {
            setCdnChecking(false);
        }
    };

    const checkNpm = async () => {
        setNpmChecking(true);
        setNpmStatus('Checking the npm registry…');
        try {
            const { updates, failed } = await checkNpmUpdates(installedNpmPackages);
            setNpmUpdates(updates);
            let text = updates.length === 0 ? 'Every npm package is up to date.' : countText(updates.length);
            if (failed.length === installedNpmPackages.length && failed.length > 0) {
                text = 'The npm registry could not be reached. Check the network connection, then try again.';
            } else if (failed.length > 0) {
                text += ` The check failed for ${failed.join(', ')}.`;
            }
            setNpmStatus(text);
        } catch (err) {
            console.error(err);
            setNpmStatus('The npm check failed. Check the network connection, then try again.');
        } finally {
            setNpmChecking(false);
        }
    };

    const checkUpdates = () => Promise.all([checkNpm(), checkCdnUpdates()]);

    const handleDownload = async () => {
        setDownloading(true);
        setCdnStatus('Preparing index.html…');
        try {
            const { changes } = await updateManager.updateAll(cdnUpdates);
            if (changes.length === 0) {
                setCdnStatus('index.html already uses these versions, so the download has no changes.');
            } else {
                setCdnUpdates([]);
                setCdnStatus('Your browser downloaded index-updated.html. Replace index.html with that file, then reload the page.');
            }
        } catch (err) {
            setCdnStatus(`The download failed: ${err.message}`);
        } finally {
            setDownloading(false);
        }
    };

    if (!isOpen) return null;

    const safeNpm = npmUpdates.filter(u => !u.isMajor);
    const majorNpm = npmUpdates.filter(u => u.isMajor);
    const checking = cdnChecking || npmChecking;

    return (
        <Modal onClose={onClose} labelledBy="library-updates-title" className="max-w-xl">
            <ModalHeader id="library-updates-title" icon="fas fa-sync-alt" tone="slate" title="Library updates" subtitle="Newer versions of the libraries that draw and edit diagrams" onClose={onClose} closeLabel="Close library updates" />

            <div className="px-5 py-5 overflow-y-auto ui-scroll max-h-[70vh] space-y-6">
                <section aria-labelledby="npm-updates-title">
                    <SectionHeading
                        title={<span id="npm-updates-title">npm packages</span>}
                        description="Vite bundles these packages into the app, including React, bpmn-js and Excalidraw. Run the command in the project folder, then restart the dev server or rebuild the app."
                    />
                    <StatusLine busy={npmChecking} text={npmStatus} />
                    {npmUpdates.length > 0 && (
                        <>
                            <UpdateList items={npmUpdates} />
                            {safeNpm.length > 0 && (
                                <CommandBlock label="Minor and patch updates" command={buildInstallCommand(safeNpm)} />
                            )}
                            {majorNpm.length > 0 && (
                                <CommandBlock
                                    label="Major updates"
                                    command={buildInstallCommand(majorNpm)}
                                    note="A major update can change how a library works. Install major updates one at a time, and test the app after each one."
                                />
                            )}
                        </>
                    )}
                </section>

                <section aria-labelledby="cdn-updates-title" className="pt-5 border-t border-slate-100">
                    <SectionHeading
                        title={<span id="cdn-updates-title">CDN links in index.html</span>}
                        description="index.html loads these libraries from a CDN. The download is a copy of index.html with the new versions."
                    />
                    <StatusLine busy={cdnChecking} text={cdnStatus} />
                    {cdnUpdates.length > 0 && (
                        <>
                            <UpdateList items={cdnUpdates.map(lib => ({
                                name: lib.name,
                                current: lib.current || lib.currentVersion,
                                latest: lib.latest || lib.latestVersion,
                                isMajor: lib.isMajor
                            }))} />
                            <div className="mt-3 flex justify-end">
                                <Button variant="secondary" icon={downloading ? undefined : 'fas fa-download'} onClick={handleDownload} disabled={downloading}>
                                    {downloading ? <><span className="ui-spinner mr-1.5 align-[-2px]"></span>Preparing…</> : 'Download updated index.html'}
                                </Button>
                            </div>
                        </>
                    )}
                </section>
            </div>

            <ModalFooter>
                <Button variant="ghost" onClick={checkUpdates} disabled={checking || downloading}>
                    Check again
                </Button>
                <Button variant="primary" onClick={onClose}>
                    Done
                </Button>
            </ModalFooter>
        </Modal>
    );
};
