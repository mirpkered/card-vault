import { useEffect, useState } from 'react';
import { Check, Cloud, Copy, Download, ExternalLink, RefreshCw, ShieldCheck, Smartphone, Unplug } from 'lucide-react';
import { SYNC_ENABLED_APP_URL } from '../cloudSync';
import type { useCloudSync } from '../useCloudSync';

type Controller = ReturnType<typeof useCloudSync>;

const labels: Record<Controller['status'], string> = {
  checking: 'Checking',
  'local-only': 'Local only',
  'signed-out': 'Not connected',
  'needs-initial-upload': 'First backup needed',
  'changes-pending': 'Changes pending',
  syncing: 'Syncing',
  synced: 'Synced',
  'device-offline': 'Device offline',
  'service-unavailable': 'Sync service unavailable',
  'authentication-required': 'Authentication required',
  'configuration-error': 'Configuration error',
  'sync-conflict': 'Review sync conflict',
  failed: 'Could not confirm',
};

function isStandaloneApp() {
  const appleNavigator = navigator as Navigator & { standalone?: boolean };
  return appleNavigator.standalone === true
    || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches);
}

export function SyncPanel({ sync }: { sync: Controller }) {
  const [copied, setCopied] = useState(false);
  const [syncAppAddressCopied, setSyncAppAddressCopied] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const [backupNotice, setBackupNotice] = useState('');
  const [recoveryCopies, setRecoveryCopies] = useState<Awaited<ReturnType<Controller['getRecoveryCopies']>>>([]);
  const { getRecoveryCopies, recoveryAvailable } = sync;
  const connected = !!sync.login;
  const busy = sync.status === 'checking' || sync.status === 'syncing';

  async function copyCode() {
    if (!sync.device) return;
    try {
      await navigator.clipboard.writeText(sync.device.userCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch { setCopied(false); }
  }

  async function copySyncAppAddress() {
    try {
      await navigator.clipboard.writeText(SYNC_ENABLED_APP_URL);
      setSyncAppAddressCopied(true);
      window.setTimeout(() => setSyncAppAddressCopied(false), 1800);
    } catch {
      setSyncAppAddressCopied(false);
    }
  }

  function downloadCopy(filename: string, data: unknown) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function downloadCurrentDeviceCopy() {
    try {
      const current = await sync.getCurrentDeviceCopy();
      downloadCopy('collect-everything-current-device.json', current);
      setRecoveryError('');
      setBackupNotice('Current device copy saved and downloaded.');
    } catch (cause) {
      setRecoveryError(cause instanceof Error ? `Current device copy could not be confirmed in local storage: ${cause.message}` : 'Could not save the current device copy.');
    }
  }

  function downloadLastConfirmedCopy() {
    try {
      const confirmed = sync.getLastConfirmedCopy();
      if (!confirmed) throw new Error('No confirmed GitHub copy is loaded on this device yet.');
      downloadCopy('collect-everything-last-confirmed-github.json', confirmed);
      setRecoveryError('');
    } catch (cause) {
      setRecoveryError(cause instanceof Error ? cause.message : 'Could not download the last confirmed GitHub copy.');
    }
  }

  const conflictCount = sync.mergeReview?.plan.conflicts.length ?? 0;
  const unresolvedCount = sync.mergeReview?.plan.conflicts.filter((conflict) => !sync.mergeReview?.choices[conflict.key]).length ?? 0;

  useEffect(() => {
    if (!recoveryAvailable) { setRecoveryCopies([]); return; }
    let active = true;
    void getRecoveryCopies().then((copies) => { if (active) setRecoveryCopies(copies); }).catch((cause: unknown) => {
      if (active) setRecoveryError(cause instanceof Error ? cause.message : 'Could not list the previous device copies.');
    });
    return () => { active = false; };
  }, [recoveryAvailable, getRecoveryCopies, sync.status]);

  return <div className="sync-panel">
    <div className={`sync-status-card ${sync.status}`}>
      <span className="sync-status-icon">{sync.status === 'synced' ? <Check size={18}/> : <Cloud size={18}/>}</span>
      <div><strong>{labels[sync.status]}</strong><p>{sync.message}</p></div>
    </div>

    {sync.configured === false && <div className="sync-note sync-local-only-note"><ShieldCheck size={16}/><div><p>This copy is in local-only mode. GitHub connection is available in the sync-enabled app. Each app address keeps a separate device copy, so your collection will not appear there automatically. Download a current device copy below before switching.</p>{isStandaloneApp() ? <><p>To use the sync-enabled app as your Home Screen app, copy its address, open it in Safari, then choose Share → Add to Home Screen. Launch the new icon next time; this installed copy cannot switch origins in place.</p><button className="button outline full" type="button" onClick={() => void copySyncAppAddress()}><Copy size={15}/>{syncAppAddressCopied ? 'Address copied' : 'Copy sync-enabled app address'}</button><code className="sync-app-address">{SYNC_ENABLED_APP_URL}</code></> : <a className="button outline full" href={SYNC_ENABLED_APP_URL} target="_self" rel="noreferrer"><ExternalLink size={15}/> Open sync-enabled app</a>}</div></div>}

    {sync.configured !== false && !connected && <>
      <p className="sync-explainer">GitHub is the master copy. Connect to load the latest vault on this device. Changes you make in the app save back to the private repository, and other connected devices pick them up.</p>
      {!sync.device ? <button className="button primary full" onClick={() => void sync.beginSignIn()} disabled={busy}><ShieldCheck size={16}/> Connect with GitHub</button> : <div className="device-flow">
        <div className="device-step"><span>1</span><p>Enter this one-time code in GitHub:</p></div>
        <div className="device-code"><strong>{sync.device.userCode}</strong><button className="icon-button" onClick={() => void copyCode()} aria-label="Copy sign-in code">{copied ? <Check size={17}/> : <Copy size={17}/>}</button></div>
        <a className="button outline full" href={sync.device.verificationUri} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Open GitHub authorization</a>
        <p className="sync-help">Approve the one-time code, then return here. It expires in about {Math.max(1, Math.round(sync.device.expiresIn / 60))} minutes.</p>
        <button className="button primary full" onClick={() => void sync.checkSignIn()}><Check size={16}/> I approved it · Check connection</button>
      </div>}
      {['service-unavailable', 'device-offline'].includes(sync.status) && <button className="button outline full" onClick={() => void sync.syncNow()} disabled={busy}><RefreshCw size={15}/> Retry sync</button>}
    </>}

    {connected && <>
      <div className="connected-row"><div><span className="sync-overline">CONNECTED ACCOUNT</span><strong>{sync.login}</strong>{sync.lastSavedAt && <small>Last confirmed on GitHub {new Date(sync.lastSavedAt).toLocaleString()}</small>}</div><button className="button subtle" onClick={() => void sync.disconnect()} disabled={busy}><Unplug size={15}/> Sign out</button></div>
      {sync.status === 'needs-initial-upload' && <div className="sync-warning"><strong>Start the private backup</strong><p>This creates the first GitHub master copy from this device. Check that the correct inventory is loaded before continuing.</p><button className="button primary full" onClick={() => void sync.syncNow()} disabled={busy}><Cloud size={16}/> Save first private backup</button></div>}
      {sync.status !== 'sync-conflict' && <div className="sync-actions"><p>{sync.status === 'synced' ? 'GitHub is the master copy. This device checks for newer saves when opened and while active.' : sync.status === 'changes-pending' ? 'Changes are waiting for GitHub confirmation and will upload shortly. You can also sync them now.' : 'Retry checks GitHub and saves any pending device changes after comparing revisions.'}</p><button className="button outline full" onClick={() => void sync.syncNow()} disabled={busy}><RefreshCw size={15}/> {sync.status === 'synced' ? 'Check GitHub now' : sync.status === 'changes-pending' ? 'Sync changes now' : 'Retry sync'}</button></div>}
    </>}

    <div className="sync-recovery"><p><b>Current device inventory</b><br/>Saves the latest local vault to this browser first, then downloads it. This includes changes that may still be waiting to sync.</p><button className="button outline full" onClick={() => void downloadCurrentDeviceCopy()}><Download size={15}/> Download current device copy</button>{connected && sync.remote?.exists && sync.remote.data && <button className="button outline full" onClick={downloadLastConfirmedCopy}><Download size={15}/> Download last confirmed GitHub copy</button>}</div>
    {recoveryAvailable && <details className="sync-recovery"><summary>Previous device recovery copies ({recoveryCopies.length})</summary><p>Distinct recovery copies are kept separately. Repeated identical retries do not create extra copies.</p><div className="recovery-copy-list">{recoveryCopies.map((copy, index) => {
      const date = copy.savedAt.replace(/[^0-9TZ-]/g, '-');
      return <button className="button outline full" key={copy.id} onClick={() => downloadCopy(`collect-everything-device-recovery-${date || index}.json`, copy.data)}><Download size={15}/> Download copy · {new Date(copy.savedAt).toLocaleString()}</button>;
    })}</div></details>}

    {sync.mergeReview && <section className="merge-review" aria-label="Review sync conflict">
      <h3>Review both copies</h3>
      <p>{conflictCount} shared record{conflictCount === 1 ? '' : 's'} changed on both this device and GitHub. Choose which version to keep for each. Non-conflicting records from both copies are retained.</p>
      <div className="merge-bulk-actions"><button className="button outline" type="button" onClick={() => sync.chooseAllMerge('device')}>Use this device for all</button><button className="button outline" type="button" onClick={() => sync.chooseAllMerge('private')}>Use GitHub for all</button></div>
      <div className="merge-choices">{sync.mergeReview.plan.conflicts.map((conflict) => <fieldset key={conflict.key}>
        <legend>{conflict.collection} · {conflict.id}</legend>
        <div className="merge-version"><b>This device</b><span>{describeConflictValue(conflict.collection, conflict.deviceRecord)}</span></div>
        <div className="merge-version"><b>GitHub</b><span>{describeConflictValue(conflict.collection, conflict.privateRecord)}</span></div>
        <small className="merge-difference">Different fields: {describeConflictFields(conflict.deviceRecord, conflict.privateRecord)}</small>
        <label><input type="radio" name={`sync-${conflict.key}`} checked={sync.mergeReview?.choices[conflict.key] === 'device'} onChange={() => sync.setMergeChoice(conflict.key, 'device')}/> Keep this device</label>
        <label><input type="radio" name={`sync-${conflict.key}`} checked={sync.mergeReview?.choices[conflict.key] === 'private'} onChange={() => sync.setMergeChoice(conflict.key, 'private')}/> Keep GitHub</label>
      </fieldset>)}</div>
      <button className="button primary full" type="button" onClick={() => void sync.applyMergeReview()} disabled={busy || unresolvedCount > 0}>Save reviewed merge to GitHub</button>
      {unresolvedCount > 0 && <small>Choose a copy for {unresolvedCount} remaining record{unresolvedCount === 1 ? '' : 's'}.</small>}
    </section>}

    {sync.error && <div className="sync-error" role="alert">{sync.error}</div>}
    {recoveryError && <div className="sync-error" role="alert">{recoveryError}</div>}
    {backupNotice && <div className="sync-note" role="status"><ShieldCheck size={16}/><p>{backupNotice}</p></div>}
    <div className="sync-footnote"><Smartphone size={14}/><span>Each browser keeps its own device copy. GitHub remains the shared copy; conflicts are kept for review instead of replacing this device automatically.</span></div>
  </div>;
}

function describeConflictValue(collection: string, value: Record<string, unknown>): string {
  if (collection === 'ownership') return `${value.owned === true ? 'Owned' : 'Missing'}${value.variantOwnership && typeof value.variantOwnership === 'object' ? '; variant ownership differs' : ''}`;
  const name = typeof value.name === 'string' ? value.name : typeof value.title === 'string' ? value.title : '';
  const number = typeof value.number === 'string' ? value.number : '';
  const details = [
    typeof value.expectedCardCount === 'number' ? `${value.expectedCardCount} expected cards` : '',
    typeof value.tracked === 'boolean' ? value.tracked ? 'tracked' : 'hidden' : '',
    typeof value.releaseNumber === 'string' ? `release ${value.releaseNumber}` : '',
  ].filter(Boolean);
  const description = [name, number, ...details].filter(Boolean).join(' · ');
  return description || JSON.stringify(value).slice(0, 180);
}

function describeConflictFields(device: Record<string, unknown>, privateCopy: Record<string, unknown>): string {
  const labels: Record<string, string> = {
    expectedCardCount: 'expected card count',
    rarityScheme: 'rarity list',
    tracked: 'visibility',
    seriesId: 'collection',
    parentSetId: 'parent set',
    setKind: 'set type',
    releaseNumber: 'release number',
    number: 'card number',
    name: 'name',
    owned: 'Owned status',
    variantOwnership: 'variant ownership',
    imageUrl: 'image source',
    imageUrls: 'image source',
  };
  const keys = new Set([...Object.keys(device), ...Object.keys(privateCopy)]);
  const changed = [...keys].filter((key) => key !== 'updatedAt'
    && JSON.stringify(device[key]) !== JSON.stringify(privateCopy[key]));
  return changed.map((key) => labels[key] ?? key).join(', ') || 'record details';
}
