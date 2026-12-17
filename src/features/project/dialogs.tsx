/** Tiny promise-based dialog service on top of the Dialog primitive. `<DialogHost />` is mounted once in App. */
import { Fragment, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { Dialog } from '@/ui/Dialog';

interface Entry { id: number; node: ReactNode }
const useDialogStore = create<{ stack: Entry[] }>(() => ({ stack: [] }));
let seq = 0;

/** The factory receives `close(value)`; the returned element normally is a `<Dialog open …>`. */
export function showDialog<T>(factory: (close: (v?: T) => void) => ReactNode): Promise<T | undefined> {
  return new Promise((resolve) => {
    const id = ++seq;
    const close = (v?: T): void => {
      useDialogStore.setState((s) => ({ stack: s.stack.filter((e) => e.id !== id) }));
      resolve(v);
    };
    useDialogStore.setState((s) => ({ stack: [...s.stack, { id, node: factory(close) }] }));
  });
}

export function DialogHost() {
  const stack = useDialogStore((s) => s.stack);
  return <>{stack.map((e) => <Fragment key={e.id}>{e.node}</Fragment>)}</>;
}

export interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  extra?: { label: string; value: string };
}

/** Resolves `true`, `false`, or the `extra.value` when the extra button is used. */
export function confirmDialog(o: ConfirmOptions & { extra: { label: string; value: string } }): Promise<boolean | string | undefined>;
export function confirmDialog(o: ConfirmOptions): Promise<boolean>;
export function confirmDialog(o: ConfirmOptions): Promise<boolean | string | undefined> {
  return showDialog<boolean | string>((close) => (
    <Dialog
      open
      title={o.title}
      onClose={() => close(false)}
      width={460}
      buttons={[
        { id: 'cancel', label: o.cancelLabel ?? 'Cancel', onClick: () => close(false) },
        ...(o.extra ? [{ id: 'extra', label: o.extra.label, onClick: () => close(o.extra?.value) }] : []),
        { id: 'ok', label: o.confirmLabel ?? 'OK', primary: true, onClick: () => close(true) },
      ]}
    >
      <div className="kk-dialog-text">{o.message}</div>
    </Dialog>
  )).then((v) => (o.extra ? v : v === true));
}

export interface ChoiceOption { id: string; label: string; detail?: string }

function ChooseBody({ o, close }: { o: { title: string; message?: string; options: ChoiceOption[]; extraLabel?: string; okLabel?: string }; close: (v?: string) => void }) {
  const [sel, setSel] = useState(o.options[0]?.id ?? '');
  return (
    <Dialog
      open
      title={o.title}
      onClose={() => close(undefined)}
      width={520}
      buttons={[
        { id: 'cancel', label: 'Cancel', onClick: () => close(undefined) },
        ...(o.extraLabel ? [{ id: 'extra', label: o.extraLabel, onClick: () => close('__folder__') }] : []),
        { id: 'ok', label: o.okLabel ?? 'Open', primary: true, disabled: !sel, onClick: () => close(sel) },
      ]}
    >
      {o.message && <div className="kk-dialog-text">{o.message}</div>}
      <div className="kk-choice-list" role="listbox">
        {o.options.map((opt) => (
          <button key={opt.id} type="button" role="option" aria-selected={sel === opt.id} data-selected={sel === opt.id || undefined} className="kk-choice" onClick={() => setSel(opt.id)} onDoubleClick={() => close(opt.id)}>
            <span>{opt.label}</span>
            {opt.detail && <span className="kk-dim">{opt.detail}</span>}
          </button>
        ))}
      </div>
    </Dialog>
  );
}

/** Resolves the chosen option id, `'__folder__'` for the extra button, or undefined when cancelled. */
export function chooseDialog(o: { title: string; message?: string; options: ChoiceOption[]; extraLabel?: string; okLabel?: string }): Promise<string | undefined> {
  return showDialog<string>((close) => <ChooseBody o={o} close={close} />);
}
