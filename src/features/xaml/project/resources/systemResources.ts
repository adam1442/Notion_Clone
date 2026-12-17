/** Built-in WPF system resources, offered as completion text only (they cannot be resolved against a project). */
const COLORS = ['ActiveBorder', 'ActiveCaption', 'ActiveCaptionText', 'AppWorkspace', 'Control', 'ControlDark', 'ControlDarkDark', 'ControlLight', 'ControlLightLight', 'ControlText', 'Desktop', 'GradientActiveCaption', 'GradientInactiveCaption', 'GrayText', 'Highlight', 'HighlightText', 'HotTrack', 'InactiveBorder', 'InactiveCaption', 'InactiveCaptionText', 'Info', 'InfoText', 'Menu', 'MenuBar', 'MenuHighlight', 'MenuText', 'ScrollBar', 'Window', 'WindowFrame', 'WindowText'];
const FONTS = ['Caption', 'Icon', 'Menu', 'Message', 'SmallCaption', 'Status'];
const PARAMS = ['FocusVisualStyleKey', 'MenuPopupAnimationKey', 'ComboBoxPopupAnimationKey', 'ToolTipPopupAnimationKey', 'ClientAreaAnimationKey', 'ComboBoxPopupAnimation', 'PrimaryScreenWidth', 'PrimaryScreenHeight', 'VirtualScreenWidth', 'VirtualScreenHeight', 'WorkArea', 'BorderWidth', 'CaptionHeight', 'ScrollWidth', 'HorizontalScrollBarHeight', 'VerticalScrollBarWidth', 'IsGlassEnabled', 'HighContrast', 'UxThemeName', 'MenuHeight', 'WindowCaptionHeight', 'ThinHorizontalBorderHeight', 'ThinVerticalBorderWidth', 'MenuDropAlignment', 'KeyboardDelay'];

export const SYSTEM_STATICS: Record<'SystemColors' | 'SystemFonts' | 'SystemParameters', string[]> = {
  SystemColors: COLORS.flatMap((c) => [`${c}Color`, `${c}Brush`, `${c}ColorKey`, `${c}BrushKey`]),
  SystemFonts: FONTS.flatMap((f) => [`${f}FontFamily`, `${f}FontSize`, `${f}FontStyle`, `${f}FontWeight`, `${f}FontFamilyKey`, `${f}FontSizeKey`, `${f}FontStyleKey`, `${f}FontWeightKey`]),
  SystemParameters: PARAMS,
};

export interface SystemKey {
  /** What is shown (`SystemColors.ControlBrushKey`). */
  label: string;
  /** What `{DynamicResource |}` expects. */
  insert: string;
  kind: 'color' | 'font' | 'parameter';
}

export function systemResourceKeys(): SystemKey[] {
  const out: SystemKey[] = [];
  for (const [owner, names] of Object.entries(SYSTEM_STATICS)) {
    for (const n of names) {
      if (!n.endsWith('Key')) continue;
      const label = `${owner}.${n}`;
      out.push({ label, insert: `{x:Static ${label}}`, kind: owner === 'SystemColors' ? 'color' : owner === 'SystemFonts' ? 'font' : 'parameter' });
    }
  }
  return out;
}
