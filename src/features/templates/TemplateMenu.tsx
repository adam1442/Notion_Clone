import { LayoutTemplate } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { TEMPLATE_IDS, TEMPLATE_ICONS } from '@/core/templates/templates';
import type { MessageKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { DropdownMenu } from '@/ui/DropdownMenu';
import { IconButton } from '@/ui/IconButton';
import { createFromTemplate } from './createFromTemplate';

/** "New from template" button of the sidebar header. */
export function TemplateMenu() {
  const t = useT();
  const navigate = useNavigate();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <IconButton label={t('tpl.menu')} size="sm">
          <LayoutTemplate size={15} aria-hidden="true" />
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content>
        {TEMPLATE_IDS.map((id) => (
          <DropdownMenu.Item
            key={id}
            icon={<span aria-hidden="true">{TEMPLATE_ICONS[id]}</span>}
            onSelect={() => void createFromTemplate(id).then((rootId) => navigate(`/p/${rootId}`))}
          >
            {t(`tpl.${id}.title` as MessageKey)}
          </DropdownMenu.Item>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}
