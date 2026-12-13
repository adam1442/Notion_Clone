import { TONES, type Tone } from '@/core/editor/tones';
import type { MessageKey } from '@/i18n';
import type { Translator } from '@/i18n';
import { DropdownMenu } from '@/ui/DropdownMenu';

export const TONE_LABEL: Readonly<Record<Tone, MessageKey>> = {
  gray: 'ed.tone.gray',
  red: 'ed.tone.red',
  yellow: 'ed.tone.yellow',
  green: 'ed.tone.green',
  blue: 'ed.tone.blue',
  purple: 'ed.tone.purple',
};

export function Swatch({ tone, kind }: { tone: Tone | null; kind: 'bg' | 'fg' }) {
  return (
    <span className="dc-swatch" data-kind={kind} data-tone={tone ?? 'none'} aria-hidden="true" />
  );
}

/** "Default" + the six tones as menu items; `current` gets a check mark. */
export function ToneItems({
  t,
  kind,
  current,
  onPick,
}: {
  t: Translator;
  kind: 'bg' | 'fg';
  current: Tone | null;
  onPick: (tone: Tone | null) => void;
}) {
  return (
    <>
      <DropdownMenu.CheckItem
        checked={current === null}
        icon={<Swatch tone={null} kind={kind} />}
        onSelect={() => onPick(null)}
      >
        {t('ed.tone.none')}
      </DropdownMenu.CheckItem>
      {TONES.map((tone) => (
        <DropdownMenu.CheckItem
          key={tone}
          checked={current === tone}
          icon={<Swatch tone={tone} kind={kind} />}
          onSelect={() => onPick(tone)}
        >
          {t(TONE_LABEL[tone])}
        </DropdownMenu.CheckItem>
      ))}
    </>
  );
}
