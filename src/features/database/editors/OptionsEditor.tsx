import * as RadioGroup from '@radix-ui/react-radio-group';
import { ChevronLeft, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { nextOptionColor } from '@/core/database/defaults';
import { TONES } from '@/core/editor/tones';
import type { Property, SelectOption, TonalColor } from '@/core/model/database';
import { newId } from '@/core/model/ids';
import type { MessageKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { IconButton } from '@/ui/IconButton';
import { OptionTag } from '../OptionTag';
import { SortableList } from '../SortableList';
import styles from '../database.module.css';

function OptionRow({
  option,
  onChange,
  onDelete,
}: {
  option: SelectOption;
  onChange: (next: SelectOption) => void;
  onDelete: () => void;
}) {
  const t = useT();
  const [name, setName] = useState(option.name);
  const [colors, setColors] = useState(false);
  const commit = (): void => {
    const trimmed = name.trim();
    if (trimmed === '') setName(option.name);
    else if (trimmed !== option.name) onChange({ ...option, name: trimmed });
  };
  return (
    <div className={styles['optionEdit']}>
      <div className={styles['optionEditLine']}>
        <button
          type="button"
          className={styles['colorDot']}
          data-tone={option.color}
          aria-label={t('db.edit.optionColor', { name: option.name })}
          aria-expanded={colors}
          onClick={() => setColors((open) => !open)}
        />
        <input
          className={styles['panelInput']}
          aria-label={t('db.edit.optionName')}
          value={name}
          dir="auto"
          onChange={(event) => setName(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              event.stopPropagation();
              commit();
            }
          }}
        />
        <IconButton
          label={t('db.edit.deleteOption', { name: option.name })}
          size="sm"
          tooltip={false}
          onClick={onDelete}
        >
          <Trash2 size={14} aria-hidden="true" />
        </IconButton>
      </div>
      {colors ? (
        <RadioGroup.Root
          className={styles['tonePicker']}
          aria-label={t('db.edit.optionColor', { name: option.name })}
          value={option.color}
          onValueChange={(value) => onChange({ ...option, color: value as TonalColor })}
        >
          {TONES.map((tone) => (
            <RadioGroup.Item
              key={tone}
              value={tone}
              className={styles['toneSwatch']}
              data-tone={tone}
              aria-label={t(`db.tone.${tone}` as MessageKey)}
            >
              <RadioGroup.Indicator className={styles['toneCheck']} />
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
      ) : null}
    </div>
  );
}

export interface OptionsEditorProps {
  prop: Property;
  onChange: (options: SelectOption[]) => void;
  onBack?: () => void;
}

/** Rename, recolour, delete and drag-reorder (pointer or keyboard) the options of a property. */
export function OptionsEditor({ prop, onChange, onBack }: OptionsEditorProps) {
  const t = useT();
  const options = prop.options ?? [];
  const [draft, setDraft] = useState('');
  const add = (): void => {
    const name = draft.trim();
    if (name === '') return;
    onChange([...options, { id: newId(), name, color: nextOptionColor(options) }]);
    setDraft('');
  };
  return (
    <div className={styles['panel']}>
      <div className={styles['panelHeader']}>
        {onBack ? (
          <IconButton label={t('db.edit.back')} size="sm" tooltip={false} onClick={onBack}>
            <ChevronLeft size={15} aria-hidden="true" className="flip-rtl" />
          </IconButton>
        ) : null}
        <strong>{t('db.edit.options')}</strong>
        <span className={styles['muted']}>{prop.name}</span>
      </div>
      <SortableList
        items={options}
        getId={(o) => o.id}
        getName={(o) => o.name}
        handleLabel={(o) => t('db.edit.moveOption', { name: o.name })}
        label={t('db.edit.options')}
        onReorder={onChange}
        renderItem={(option) => (
          <OptionRow
            option={option}
            onChange={(next) => onChange(options.map((o) => (o.id === option.id ? next : o)))}
            onDelete={() => onChange(options.filter((o) => o.id !== option.id))}
          />
        )}
      />
      <div className={styles['optionAdd']}>
        <input
          className={styles['panelInput']}
          aria-label={t('db.edit.addOption')}
          placeholder={t('db.edit.addOption')}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              event.stopPropagation();
              add();
            }
          }}
        />
        {draft.trim() !== '' ? (
          <OptionTag
            option={{ id: 'preview', name: draft.trim(), color: nextOptionColor(options) }}
          />
        ) : null}
      </div>
    </div>
  );
}
