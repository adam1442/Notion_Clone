import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Property, RowTemplate } from '@/core/model/database';
import { useT } from '@/i18n/useT';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { IconButton } from '@/ui/IconButton';
import { ValueField } from '../editors/ValueField';
import type { DatabaseController } from '../useDatabase';
import styles from '../database.module.css';
import power from './power.module.css';

const EDITABLE: ReadonlySet<Property['type']> = new Set([
  'text',
  'number',
  'select',
  'multiSelect',
  'status',
  'date',
  'checkbox',
  'url',
]);

/** Text field that commits on blur, so typing a template name is one undo step, not one per key. */
function CommitField({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: string;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  return (
    <label className={styles['formRow']}>
      <span className={styles['formLabel']}>{label}</span>
      <input
        className={styles['panelInput']}
        dir="auto"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          if (draft !== value) onCommit(draft);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
    </label>
  );
}

function TemplateEditor({ ctrl, template }: { ctrl: DatabaseController; template: RowTemplate }) {
  const t = useT();
  const editable = ctrl.meta.properties.filter((p) => EDITABLE.has(p.type));
  const isDefault = ctrl.view.defaultTemplateId === template.id;
  return (
    <section className={power['tplCard']} aria-label={template.name}>
      <CommitField
        label={t('tpl.name')}
        value={template.name}
        onCommit={(name) => ctrl.updateTemplate({ ...template, name: name.trim() === '' ? template.name : name })}
      />
      <CommitField
        label={t('tpl.rowTitle')}
        value={template.title}
        onCommit={(title) => ctrl.updateTemplate({ ...template, title })}
      />
      <div className={styles['rowProps']}>
        {editable.map((prop) => (
          <div key={prop.id} className={styles['rowProp']}>
            <span className={styles['rowPropLabel']} dir="auto">
              {prop.name}
            </span>
            <div className={styles['rowPropValue']}>
              <ValueField
                prop={prop}
                value={template.props[prop.id] ?? null}
                label={t('tpl.edit', { name: prop.name })}
                allowRange
                onChange={(value) => {
                  const props = { ...template.props };
                  if (value === null) delete props[prop.id];
                  else props[prop.id] = value;
                  ctrl.updateTemplate({ ...template, props });
                }}
                onIncludeTimeChange={(include) => ctrl.updateProperty(prop.id, { dateIncludeTime: include })}
              />
            </div>
          </div>
        ))}
      </div>
      <div className={power['tplActions']}>
        <label className={styles['check']}>
          <input
            type="checkbox"
            checked={isDefault}
            onChange={(event) => ctrl.setDefaultTemplate(event.target.checked ? template.id : null)}
          />
          {t('tpl.setDefault')}
        </label>
        <IconButton label={t('tpl.delete', { name: template.name })} size="sm" onClick={() => ctrl.deleteTemplate(template.id)}>
          <Trash2 size={15} aria-hidden="true" />
        </IconButton>
      </div>
    </section>
  );
}

export function TemplatesDialog({
  ctrl,
  open,
  onOpenChange,
}: {
  ctrl: DatabaseController;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useT();
  const templates = ctrl.meta.templates ?? [];
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content
        title={t('tpl.title')}
        description={t('tpl.description')}
        closeLabel={t('tpl.close')}
        size="lg"
      >
        <div className={power['tplList']}>
          {templates.length === 0 ? <p className={styles['hint']}>{t('tpl.none')}</p> : null}
          {templates.map((template) => (
            <TemplateEditor key={template.id} ctrl={ctrl} template={template} />
          ))}
          <Button size="sm" variant="secondary" onClick={() => ctrl.addTemplate()}>
            <Plus size={14} aria-hidden="true" />
            {t('tpl.add')}
          </Button>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}
