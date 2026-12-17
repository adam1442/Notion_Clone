import type { Catalog } from '../catalog/catalog';
import type { CatalogType } from '../catalog/schema';

const W = 'System.Windows';
const C = 'System.Windows.Controls';
const P = 'System.Windows.Controls.Primitives';
const M = 'System.Windows.Media';
const A = 'System.Windows.Media.Animation';
const D = 'System.Windows.Documents';
const S = 'System.Windows.Shapes';

const group = (ns: string, names: string): [string, string][] => names.split(/\s+/).filter(Boolean).map((n) => [n, ns]);

/** Exceptions to the per-kind defaults below (verified against the WPF reference source namespaces). */
const EXPLICIT = new Map<string, string>([
  ...group(W, 'Window Application Style Setter Trigger DataTrigger MultiTrigger MultiDataTrigger EventTrigger EventSetter ResourceDictionary DataTemplate HierarchicalDataTemplate FrameworkElement UIElement FrameworkContentElement ContentElement DependencyObject Freezable Thickness CornerRadius'),
  ...group('System.Windows.Navigation', 'NavigationWindow'),
  ...group(P, 'Popup ScrollBar Thumb TabPanel ToggleButton RepeatButton ButtonBase Selector TickBar Track UniformGrid RangeBase MenuBase ToolBarPanel ToolBarOverflowPanel ResizeGrip TextBoxBase GridViewColumnHeader BulletDecorator DocumentViewerBase GridViewRowPresenterBase DataGridCellsPresenter DataGridColumnHeadersPresenter DataGridRowsPresenter'),
  ...group(M, 'PathGeometry EllipseGeometry RectangleGeometry LineGeometry GeometryGroup CombinedGeometry StreamGeometry PathFigure LineSegment ArcSegment BezierSegment QuadraticBezierSegment PolyLineSegment PolyBezierSegment PolyQuadraticBezierSegment DrawingImage GeometryDrawing DrawingGroup ImageDrawing VideoDrawing Pen FontFamily Color SolidColorBrush Matrix Transform Geometry Drawing VisualBrush DrawingBrush'),
  ...group('System.Windows.Media.Imaging', 'BitmapImage BitmapSource WriteableBitmap CroppedBitmap TransformedBitmap'),
  ...group('System.Windows.Media.Effects', 'DropShadowEffect BlurEffect ShaderEffect Effect'),
  ...group(A, 'Storyboard BeginStoryboard StopStoryboard PauseStoryboard ResumeStoryboard SeekStoryboard SkipStoryboardToFill RemoveStoryboard SoundPlayerAction'),
  ...group(D, 'Run Span Bold Italic Underline Hyperlink Paragraph Section List ListItem LineBreak Figure Floater Table TableRow TableRowGroup TableCell TableColumn InlineUIContainer BlockUIContainer FlowDocument Inline Block AnchoredBlock Typography'),
  ...group('System.Windows.Markup', 'Array Static Type NullExtension'),
]);

const SYSTEM = new Set(['String', 'Double', 'Boolean', 'Int32', 'Int64', 'Int16', 'Byte', 'Single', 'Decimal', 'DateTime', 'TimeSpan', 'Object', 'Char', 'Uri', 'Guid']);

/** Full CLR type name of a catalog type, or undefined when it cannot be derived with confidence. */
export function clrNameOf(_cat: Catalog, t: CatalogType): string | undefined {
  if (t.ns === 'system') return SYSTEM.has(t.name) ? `System.${t.name}` : undefined;
  if (t.ns !== 'presentation') return undefined;
  const explicit = EXPLICIT.get(t.name);
  if (explicit) return `${explicit}.${t.name}`;
  if (/Ease$/.test(t.name) || /KeyFrame$/.test(t.name) || /Animation(UsingKeyFrames)?$/.test(t.name)) return `${A}.${t.name}`;
  switch (t.kind) {
    case 'shape':
      return `${S}.${t.name}`;
    case 'brush':
    case 'transform':
      return `${M}.${t.name}`;
    case 'animation':
      return `${A}.${t.name}`;
    case 'template':
      return `${C}.${t.name}`;
    case 'resource':
      return `${W}.${t.name}`;
    case 'control':
    case 'panel':
    case 'element':
      return `${C}.${t.name}`;
    default:
      return undefined;
  }
}
