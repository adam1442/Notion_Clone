import { showDialog } from '@/features/project/dialogs';
import { Dialog } from '@/ui/Dialog';
import type { PickItem } from '../refactor/types';

function PickBody<T>({ title, items, close }: { title: string; items: PickItem<T>[]; close(v?: number | null): void }) {
  return (
    <Dialog open title={title} onClose={() => close(null)} width={520} buttons={[{ id: 'c', label: 'Cancel', onClick: () => close(null) }]}>
      <div role="listbox" aria-label={title} style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 320, overflow: 'auto' }}>
        {items.map((it, i) => (
          <button
            key={i}
            type="button"
            role="option"
            aria-selected={false}
            autoFocus={i === 0}
            onClick={() => close(i)}
            style={{ textAlign: 'start', padding: '6px 10px', border: '1px solid transparent', borderRadius: 4, background: 'transparent', color: 'inherit', cursor: 'pointer', font: 'inherit' }}
            onFocus={(e) => (e.currentTarget.style.borderColor = 'var(--accent, #3574f0)')}
            onBlur={(e) => (e.currentTarget.style.borderColor = 'transparent')}
          >
            <div dir="auto">{it.label}</div>
            {it.detail && <div dir="auto" style={{ opacity: 0.6, fontSize: 11 }}>{it.detail}</div>}
          </button>
        ))}
      </div>
    </Dialog>
  );
}

/** Quick-pick dialog: resolves the chosen value or null when cancelled. */
export async function showPick<T>(title: string, items: PickItem<T>[]): Promise<T | null> {
  if (!items.length) return null;
  const i = await showDialog<number | null>((close) => <PickBody title={title} items={items} close={close} />);
  return i === undefined || i === null ? null : items[i].value;
}
