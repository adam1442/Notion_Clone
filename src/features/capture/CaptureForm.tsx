import { useState, type FormEvent, type KeyboardEvent } from 'react';
import type { CaptureKind } from '@/core/capture/capture';
import styles from '@/features/workflow/workflow.module.css';
import { useT } from '@/i18n/useT';
import { Button } from '@/ui/Button';
import { SegmentedControl } from '@/ui/SegmentedControl';

export interface CaptureFormProps {
  /** Stores the capture; rejecting shows an error and keeps the text. */
  onSubmit: (text: string, kind: CaptureKind) => Promise<void>;
  onDone: () => void;
}

/**
 * The capture UI, kept free of shell layout, router and sidebar so it can also be rendered in its own small
 * window (phase 7's global shortcut). Its only dependencies are i18n (via the settings store) and two UI
 * primitives; persistence is injected through `onSubmit`.
 */
export function CaptureForm({ onSubmit, onDone }: CaptureFormProps) {
  const t = useT();
  const [text, setText] = useState('');
  const [kind, setKind] = useState<CaptureKind>('note');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (event?: FormEvent): Promise<void> => {
    event?.preventDefault();
    if (text.trim() === '' || busy) return;
    setBusy(true);
    try {
      await onSubmit(text, kind);
      setText('');
      onDone();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <form className={styles['capture']} onSubmit={(event) => void submit(event)}>
      <SegmentedControl
        label={t('capture.kind')}
        value={kind}
        onValueChange={setKind}
        options={[
          { value: 'note', label: t('capture.note') },
          { value: 'todo', label: t('capture.todo') },
        ]}
      />
      <label>
        <span className="sr-only">{t('capture.text')}</span>
        <textarea
          className={styles['textarea']}
          dir="auto"
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the dialog exists to type immediately
          autoFocus
          value={text}
          placeholder={t('capture.placeholder')}
          onChange={(event) => {
            setText(event.target.value);
            setFailed(false);
          }}
          onKeyDown={onKeyDown}
        />
      </label>
      {failed ? (
        <p role="alert" className="dc-error">
          {t('capture.failed')}
        </p>
      ) : null}
      <div className={styles['actions']}>
        <span className={styles['muted']}>{t('capture.inbox')}</span>
        <Button type="submit" variant="primary" disabled={busy || text.trim() === ''}>
          {t('capture.save')}
        </Button>
      </div>
    </form>
  );
}
