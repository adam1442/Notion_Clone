import { useMemo, useState } from 'react';
import { showDialog } from '@/features/project/dialogs';
import { basename, join } from '@/platform/path';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import type { ExtractChoice } from './extract';
import type { GroupInfo } from './resxGroup';

interface Opts { groups: GroupInfo[]; projectDir: string; value: string; suggested: string; isXaml: boolean }

export function pickExtraction(o: Opts): Promise<ExtractChoice | undefined> {
  return showDialog<ExtractChoice>((close) => <Body o={o} close={close} />);
}

const NEW = '::new';

function Body({ o, close }: { o: Opts; close(v?: ExtractChoice): void }) {
  const options = useMemo(() => [...o.groups.map((g) => ({ value: g.neutral, label: `${basename(g.neutral)} — ${g.dir.slice(o.projectDir.length + 1) || '.'}` })), { value: NEW, label: 'New Properties/Strings.resx' }], [o]);
  const [sel, setSel] = useState(options[0].value);
  const [key, setKey] = useState(o.suggested);
  const [value, setValue] = useState(o.value);
  const group = sel === NEW ? { name: 'Strings', dir: join(o.projectDir, 'Properties'), neutral: join(o.projectDir, 'Properties', 'Strings.resx'), cultures: [] } : (o.groups.find((g) => g.neutral === sel) as GroupInfo);
  const ok = key.trim().length > 0 && !/[\s]/.test(key);
  return (
    <Dialog open title="Extract to resource" width={520} onClose={() => close()} buttons={[{ id: 'c', label: 'Cancel', onClick: () => close() }, { id: 'ok', label: 'Extract', primary: true, disabled: !ok, onClick: () => close({ group, key: key.trim(), value }) }]}>
      <div className="rx-dlg-col">
        <label className="rx-dlg-text">Resource file</label>
        <Select value={sel} options={options} onChange={setSel} aria-label="Resource file" />
        <label className="rx-dlg-text">Key (property name; invalid characters are replaced by “_”)</label>
        <Input value={key} invalid={!ok} dir="auto" onChange={(e) => setKey(e.target.value)} aria-label="Key" />
        <label className="rx-dlg-text">Value</label>
        <Input value={value} dir="auto" onChange={(e) => setValue(e.target.value)} aria-label="Value" />
        <p className="rx-dlg-text">{o.isXaml ? 'XAML: the attribute becomes {x:Static res:Class.Key}; xmlns:res is added when missing. WPF designers usually need a public Designer class (PublicResXFileCodeGenerator).' : 'C#: the literal becomes Class.Key; a using directive is added when the namespace differs.'} The Designer is regenerated afterwards.</p>
      </div>
    </Dialog>
  );
}
