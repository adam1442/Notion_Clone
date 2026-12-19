import { useEffect, useState } from 'react';
import { platform } from '@/app/services';
import { join } from '@/platform/path';
import { Button } from '@/ui/Button';
import { listUserDictionaries, totalEstimatedBytes, unloadAll, useSpellState } from './spellService';

const mb = (n: number): string => `≈ ${(n / 1048576).toFixed(0)} MB`;

/** Settings ▸ Editor ▸ Spelling: loaded dictionaries (estimated memory), user dictionaries, how to add Persian. */
export default function SpellPage() {
  const dicts = useSpellState((s) => s.dicts);
  const [available, setAvailable] = useState<string[]>([]);
  useEffect(() => { void listUserDictionaries().then(setAvailable); }, []);
  const rows = Object.entries(dicts);
  const total = rows.reduce((a, [, d]) => a + (d.state === 'ready' ? d.estBytes : 0), 0) || totalEstimatedBytes();

  const openFolder = async (): Promise<void> => {
    const p = platform();
    const info = await p.system.info();
    const dir = join(info.appDataDir, 'dictionaries');
    await p.fs.mkdir(dir, true).catch(() => undefined);
    await p.system.revealInOsExplorer(dir);
  };

  return (
    <div style={{ display: 'grid', gap: 8, maxWidth: 720, marginBottom: 12 }}>
      <div className="st-note">The spell checker is off by default and loads nothing until enabled. Dictionaries live in a background worker and are released after the idle time below, in Power Save Mode, and for large files.</div>
      <div className="st-title">Loaded dictionaries</div>
      <div className="st-list" style={{ maxHeight: 160 }}>
        <table className="st-table">
          <thead><tr><th>Language</th><th>State</th><th>Memory (estimate)</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={3} className="st-note">Nothing loaded.</td></tr>}
            {rows.map(([lang, d]) => <tr key={lang}><td>{lang}{lang === 'en' ? ' (bundled)' : ''}</td><td>{d.state === 'error' ? `error — ${d.error ?? ''}` : d.state}</td><td>{d.state === 'ready' ? mb(d.estBytes) : '—'}</td></tr>)}
          </tbody>
        </table>
      </div>
      <div className="st-note">Total ≈ {(total / 1048576).toFixed(0)} MB (a rough estimate from dictionary size, not a measurement).</div>
      <div className="st-inline">
        <Button onClick={unloadAll}>Unload all now</Button>
        <Button onClick={() => void openFolder()}>Open dictionaries folder</Button>
      </div>
      <div className="st-title">Your dictionaries (data\dictionaries\&lt;lang&gt;\&lt;lang&gt;.aff + .dic)</div>
      <div className="st-note">{available.length ? `Found: ${available.join(', ')}. Add the language code to “Languages” below to use it.` : 'None found.'}</div>
      <div className="st-note" dir="ltr">
        Persian: put a UTF-8 Hunspell dictionary into <code>data\dictionaries\fa\fa.aff</code> and <code>fa.dic</code>. Candidates: “Lilak” (Apache-2.0) or the LibreOffice <code>fa_IR</code> dictionary (check its license file before redistributing). Nothing is bundled or downloaded automatically. Arabic-script words are looked up in the Persian dictionary after normalising ي→ی and ك→ک.
      </div>
    </div>
  );
}
