/** Enum members (space separated). Keep names exactly as in WPF. */
const E: Record<string, string> = {
  HorizontalAlignment: 'Left Center Right Stretch',
  VerticalAlignment: 'Top Center Bottom Stretch',
  Orientation: 'Horizontal Vertical',
  Visibility: 'Visible Hidden Collapsed',
  Dock: 'Left Top Right Bottom',
  TextWrapping: 'NoWrap Wrap WrapWithOverflow',
  TextAlignment: 'Left Right Center Justify',
  TextTrimming: 'None CharacterEllipsis WordEllipsis',
  FontWeight: 'Thin ExtraLight UltraLight Light SemiLight Normal Regular Medium DemiBold SemiBold Bold ExtraBold UltraBold Black Heavy ExtraBlack UltraBlack',
  FontStyle: 'Normal Italic Oblique',
  FontStretch: 'UltraCondensed ExtraCondensed Condensed SemiCondensed Normal Medium SemiExpanded Expanded ExtraExpanded UltraExpanded',
  Stretch: 'None Fill Uniform UniformToFill',
  StretchDirection: 'UpOnly DownOnly Both',
  BindingMode: 'TwoWay OneWay OneWayToSource OneTime Default',
  UpdateSourceTrigger: 'Default PropertyChanged LostFocus Explicit',
  RelativeSourceMode: 'PreviousData TemplatedParent Self FindAncestor',
  ScrollBarVisibility: 'Disabled Auto Hidden Visible',
  SelectionMode: 'Single Multiple Extended',
  ResizeMode: 'NoResize CanMinimize CanResize CanResizeWithGrip',
  WindowStyle: 'None SingleBorderWindow ThreeDBorderWindow ToolWindow',
  WindowState: 'Normal Minimized Maximized',
  WindowStartupLocation: 'Manual CenterScreen CenterOwner',
  SizeToContent: 'Manual Width Height WidthAndHeight',
  ShutdownMode: 'OnLastWindowClose OnMainWindowClose OnExplicitShutdown',
  FlowDirection: 'LeftToRight RightToLeft',
  ClickMode: 'Release Press Hover',
  KeyboardNavigationMode: 'Continue Once Cycle None Contained Local',
  PlacementMode: 'Absolute Relative Bottom Center Right AbsolutePoint RelativePoint Mouse MousePoint Left Top Custom',
  SpreadMethod: 'Pad Reflect Repeat',
  BrushMappingMode: 'Absolute RelativeToBoundingBox',
  PenLineCap: 'Flat Square Round Triangle',
  PenLineJoin: 'Miter Bevel Round',
  FillRule: 'EvenOdd Nonzero',
  SweepDirection: 'Counterclockwise Clockwise',
  TickPlacement: 'None TopLeft BottomRight Both',
  AutoToolTipPlacement: 'None TopLeft BottomRight',
  ExpandDirection: 'Down Up Left Right',
  DataGridGridLinesVisibility: 'None Horizontal Vertical All',
  DataGridSelectionMode: 'Extended Single',
  DataGridSelectionUnit: 'Cell FullRow CellOrRowHeader',
  DataGridHeadersVisibility: 'None Column Row All',
  ColorInterpolationMode: 'ScRgbLinearInterpolation SRgbLinearInterpolation',
  TileMode: 'None Tile FlipX FlipY FlipXY',
  AlignmentX: 'Left Center Right',
  AlignmentY: 'Top Center Bottom',
  BitmapScalingMode: 'Unspecified Linear LowQuality HighQuality NearestNeighbor Fant',
  EdgeMode: 'Unspecified Aliased',
  TextFormattingMode: 'Ideal Display',
  TextRenderingMode: 'Auto Aliased Grayscale ClearType',
  ListSortDirection: 'Ascending Descending',
  ScrollUnit: 'Item Pixel',
  VirtualizationMode: 'Standard Recycling',
  CharacterCasing: 'Normal Lower Upper',
  CalendarMode: 'Month Year Decade',
  CalendarSelectionMode: 'SingleDate SingleRange MultipleRange None',
  DatePickerFormat: 'Long Short',
  MediaState: 'Manual Play Close Pause Stop',
  OverflowMode: 'AsNeeded Always Never',
  PopupAnimation: 'None Fade Slide Scroll',
  FillBehavior: 'HoldEnd Stop',
  EasingMode: 'EaseOut EaseIn EaseInOut',
  GridResizeDirection: 'Auto Columns Rows',
  GridResizeBehavior: 'BasedOnAlignment CurrentAndNext PreviousAndCurrent PreviousAndNext',
  NavigationUIVisibility: 'Automatic Visible Hidden',
  HandoffBehavior: 'SnapshotAndReplace Compose',
  DayOfWeek: 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday',
  ModifierKeys: 'None Alt Control Shift Windows',
  MouseAction: 'None LeftClick RightClick MiddleClick WheelClick LeftDoubleClick RightDoubleClick MiddleDoubleClick',
  KeyboardNavigationDirectionalMode: 'Continue Once Cycle None Contained Local',
  LineStackingStrategy: 'MaxHeight BlockLineHeight',
  Key:
    'None Back Tab Return Enter Escape Space PageUp PageDown End Home Left Up Right Down Insert Delete ' +
    'A B C D E F G H I J K L M N O P Q R S T U V W X Y Z D0 D1 D2 D3 D4 D5 D6 D7 D8 D9 ' +
    'NumPad0 NumPad1 NumPad2 NumPad3 NumPad4 NumPad5 NumPad6 NumPad7 NumPad8 NumPad9 Multiply Add Subtract Decimal Divide ' +
    'F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 OemPlus OemMinus OemComma OemPeriod OemQuestion OemTilde',
};

Object.assign(E, {
  ThemeMode: 'None Light Dark System',
  DataGridRowDetailsVisibilityMode: 'Collapsed Visible VisibleWhenSelected',
  TaskbarItemProgressState: 'None Indeterminate Normal Error Paused',
  FlowDocumentReaderViewingMode: 'Page TwoPage Scroll',
  InkCanvasEditingMode: 'None Ink GestureOnly InkAndGesture Select EraseByPoint EraseByStroke',
  TickBarPlacement: 'Left Top Right Bottom',
  ResizeGripDirection: 'None Left Top Right Bottom TopLeft TopRight BottomLeft BottomRight Caption',
  TextMarkerStyle: 'None Disc Circle Square Box LowerRoman UpperRoman LowerLatin UpperLatin Decimal',
  FigureHorizontalAnchor: 'PageLeft PageCenter PageRight ContentLeft ContentCenter ContentRight ColumnLeft ColumnCenter ColumnRight',
  FigureVerticalAnchor: 'PageTop PageCenter PageBottom ContentTop ContentCenter ContentBottom ParagraphTop',
  WrapDirection: 'None Left Right Both',
});
export const ENUMS: Record<string, string[]> = Object.fromEntries(Object.entries(E).map(([k, v]) => [k, v.split(' ')]));

/** All 140+ WPF named colors (System.Windows.Media.Colors / Brushes). */
export const COLOR_NAMES: string[] = (
  'AliceBlue AntiqueWhite Aqua Aquamarine Azure Beige Bisque Black BlanchedAlmond Blue BlueViolet Brown BurlyWood CadetBlue Chartreuse Chocolate Coral ' +
  'CornflowerBlue Cornsilk Crimson Cyan DarkBlue DarkCyan DarkGoldenrod DarkGray DarkGreen DarkKhaki DarkMagenta DarkOliveGreen DarkOrange DarkOrchid ' +
  'DarkRed DarkSalmon DarkSeaGreen DarkSlateBlue DarkSlateGray DarkTurquoise DarkViolet DeepPink DeepSkyBlue DimGray DodgerBlue Firebrick FloralWhite ' +
  'ForestGreen Fuchsia Gainsboro GhostWhite Gold Goldenrod Gray Green GreenYellow Honeydew HotPink IndianRed Indigo Ivory Khaki Lavender LavenderBlush ' +
  'LawnGreen LemonChiffon LightBlue LightCoral LightCyan LightGoldenrodYellow LightGray LightGreen LightPink LightSalmon LightSeaGreen LightSkyBlue ' +
  'LightSlateGray LightSteelBlue LightYellow Lime LimeGreen Linen Magenta Maroon MediumAquamarine MediumBlue MediumOrchid MediumPurple MediumSeaGreen ' +
  'MediumSlateBlue MediumSpringGreen MediumTurquoise MediumVioletRed MidnightBlue MintCream MistyRose Moccasin NavajoWhite Navy OldLace Olive OliveDrab ' +
  'Orange OrangeRed Orchid PaleGoldenrod PaleGreen PaleTurquoise PaleVioletRed PapayaWhip PeachPuff Peru Pink Plum PowderBlue Purple Red RosyBrown ' +
  'RoyalBlue SaddleBrown Salmon SeaGreen SeaShell Sienna Silver SkyBlue SlateBlue SlateGray Snow SpringGreen SteelBlue Tan Teal Thistle Tomato ' +
  'Transparent Turquoise Violet Wheat White WhiteSmoke Yellow YellowGreen'
).split(' ');

export const CURSOR_NAMES: string[] = (
  'AppStarting Arrow ArrowCD Cross Hand Help IBeam No None Pen ScrollAll ScrollE ScrollN ScrollNE ScrollNW ScrollS ScrollSE ScrollSW ScrollW SizeAll ' +
  'SizeNESW SizeNS SizeNWSE SizeWE UpArrow Wait'
).split(' ');

const cmds = (s: string): string[] => s.split(' ');

/** `{x:Static Type.Member}` targets. */
export const STATICS: Record<string, string[]> = {
  Brushes: COLOR_NAMES,
  Colors: COLOR_NAMES,
  Cursors: CURSOR_NAMES,
  ApplicationCommands: cmds('Copy Cut Paste Undo Redo Delete Find Replace Open Save SaveAs New Close Print PrintPreview Help SelectAll Stop Properties ContextMenu CorrectionList CancelPrint NotACommand'),
  NavigationCommands: cmds('BrowseBack BrowseForward BrowseHome BrowseStop Refresh Favorites Search GoToPage NextPage PreviousPage FirstPage LastPage Zoom IncreaseZoom DecreaseZoom'),
  EditingCommands: cmds('ToggleBold ToggleItalic ToggleUnderline AlignLeft AlignCenter AlignRight AlignJustify IncreaseFontSize DecreaseFontSize ToggleBullets ToggleNumbering Backspace Delete EnterParagraphBreak EnterLineBreak'),
  MediaCommands: cmds('Play Pause Stop Record NextTrack PreviousTrack FastForward Rewind TogglePlayPause IncreaseVolume DecreaseVolume MuteVolume'),
  ComponentCommands: cmds('MoveDown MoveUp MoveLeft MoveRight MoveToEnd MoveToHome MoveToPageDown MoveToPageUp ScrollPageDown ScrollPageUp SelectToEnd SelectToHome ExtendSelectionDown ExtendSelectionUp'),
  SystemFonts: cmds('MessageFontFamily MessageFontSize MessageFontStyle MessageFontWeight CaptionFontFamily CaptionFontSize MenuFontFamily MenuFontSize StatusFontFamily StatusFontSize IconFontFamily IconFontSize'),
  SystemParameters: cmds('PrimaryScreenWidth PrimaryScreenHeight VirtualScreenWidth VirtualScreenHeight WorkArea FullPrimaryScreenWidth FullPrimaryScreenHeight CaptionHeight BorderWidth VerticalScrollBarWidth HorizontalScrollBarHeight MenuHeight IsGlassEnabled'),
  Environment: cmds('NewLine MachineName UserName CurrentDirectory'),
  String: cmds('Empty'),
  Double: cmds('NaN PositiveInfinity NegativeInfinity MaxValue MinValue Epsilon'),
  Int32: cmds('MaxValue MinValue'),
  Boolean: cmds('TrueString FalseString'),
  DateTime: cmds('Now Today UtcNow MinValue MaxValue'),
  TimeSpan: cmds('Zero MaxValue MinValue'),
  SystemColors: cmds('AccentColor AccentColorKey AccentColorBrush AccentColorBrushKey AccentColorLight1 AccentColorLight1Key AccentColorLight1Brush AccentColorLight1BrushKey AccentColorLight2 AccentColorLight2Key AccentColorLight2Brush AccentColorLight2BrushKey AccentColorLight3 AccentColorLight3Key AccentColorLight3Brush AccentColorLight3BrushKey AccentColorDark1 AccentColorDark1Key AccentColorDark1Brush AccentColorDark1BrushKey AccentColorDark2 AccentColorDark2Key AccentColorDark2Brush AccentColorDark2BrushKey AccentColorDark3 AccentColorDark3Key AccentColorDark3Brush AccentColorDark3BrushKey ControlBrush ControlBrushKey ControlColor ControlTextBrush ControlTextBrushKey ControlTextColor ControlLightBrush ControlLightBrushKey ControlDarkBrush ControlDarkBrushKey ControlLightLightBrush ControlDarkDarkBrush WindowBrush WindowBrushKey WindowColor WindowTextBrush WindowTextBrushKey WindowTextColor WindowFrameBrush WindowFrameBrushKey HighlightBrush HighlightBrushKey HighlightColor HighlightTextBrush HighlightTextBrushKey HighlightTextColor GrayTextBrush GrayTextBrushKey GrayTextColor InactiveCaptionBrush InactiveCaptionTextBrush ActiveCaptionBrush ActiveCaptionTextBrush ActiveBorderBrush InactiveBorderBrush MenuBrush MenuTextBrush MenuBarBrush ScrollBarBrush InfoBrush InfoTextBrush DesktopBrush HotTrackBrush AppWorkspaceBrush GradientActiveCaptionBrush MenuHighlightBrush'),
  Visibility: ENUM_VISIBILITY(),
  HorizontalAlignment: cmds('Left Center Right Stretch'),
  VerticalAlignment: cmds('Top Center Bottom Stretch'),
};

function ENUM_VISIBILITY(): string[] {
  return cmds('Visible Hidden Collapsed');
}

export const COMMON_FONTS: string[] = ['Segoe UI', 'Segoe UI Variable', 'Consolas', 'Cascadia Code', 'Arial', 'Tahoma', 'Calibri', 'Times New Roman', 'Verdana', 'Courier New', 'Vazirmatn', 'Segoe UI Symbol', 'Segoe MDL2 Assets', 'Segoe Fluent Icons'];
