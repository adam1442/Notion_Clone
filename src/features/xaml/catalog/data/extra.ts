/** Additional WPF types that are common in real projects (items, documents, drawing, 3-D, validation). DSL: see ../dsl.ts */
export const EXTRA = String.raw`
Animatable : Freezable other abs
ImageSource : Freezable other abs
ListViewItem : ListBoxItem control -- An item in a ListView.
GridViewColumnHeader : ButtonBase control -- Header of a GridView column.
.Column:GridViewColumn .Role:string=Normal|Floating|Padding
!Click:RoutedEventArgs
DataGridRow : Control control -- A row of a DataGrid.
.Header:object .HeaderStyle:Style .HeaderTemplate:DataTemplate .Item:object .IsSelected:bool .DetailsVisibility:Visibility .DetailsTemplate:DataTemplate .ValidationErrorTemplate:ControlTemplate
!Selected:RoutedEventArgs !Unselected:RoutedEventArgs
DataGridCell : ContentControl control -- A cell of a DataGrid.
.IsSelected:bool .IsEditing:bool .IsReadOnly:bool .Column:DataGridColumn
!Selected:RoutedEventArgs !Unselected:RoutedEventArgs
DataGridColumnHeader : ButtonBase control -- Header cell of a DataGrid column.
.Column:DataGridColumn .SortDirection:string=Ascending|Descending .DisplayIndex:int
DataGridRowHeader : ButtonBase control -- Row header of a DataGrid.
DataGridRowsPresenter : Panel element
DataGridCellsPresenter : ItemsControl control
DataGridColumnHeadersPresenter : ItemsControl control
DataGridDetailsPresenter : ContentPresenter element
SelectiveScrollingGrid : Grid panel
TabPanel : Panel panel -- Arranges the tabs of a TabControl.
ToolBarPanel : Panel panel -- Panel inside a ToolBar.
ToolBarOverflowPanel : Panel panel
FlowDocumentReader : Control control cp=Document cs=single -- Reads a FlowDocument in page/scroll/two-page modes.
.Document:FlowDocument .ViewingMode:string=Page|TwoPage|Scroll .IsFindEnabled:bool .IsPageViewEnabled:bool .IsScrollViewEnabled:bool .IsTwoPageViewEnabled:bool .Zoom:double .MinZoom:double .MaxZoom:double
FlowDocumentScrollViewer : Control control cp=Document cs=single -- Scrolls a FlowDocument.
.Document:FlowDocument .IsSelectionEnabled:bool .IsToolBarVisible:bool .HorizontalScrollBarVisibility:ScrollBarVisibility .VerticalScrollBarVisibility:ScrollBarVisibility .Zoom:double
FlowDocumentPageViewer : Control control cp=Document cs=single -- Pages a FlowDocument.
.Document:FlowDocument .Zoom:double
DocumentViewer : Control control cp=Document cs=single -- Views a FixedDocument.
.Document:object .Zoom:double .HorizontalPageSpacing:double .VerticalPageSpacing:double
InkCanvas : FrameworkElement element cp=Children cs=multiple -- Surface that collects ink strokes.
.Strokes:object .EditingMode:string=Ink|GestureOnly|InkAndGesture|Select|EraseByPoint|EraseByStroke|None .DefaultDrawingAttributes:object .Background:Brush .UseCustomCursor:bool
^Left:double ^Top:double ^Right:double ^Bottom:double
Thumb : Control control -- A draggable control (used by GridSplitter, ScrollBar and custom resizers).
.IsDragging:bool
!DragStarted:DragStartedEventArgs !DragDelta:DragDeltaEventArgs !DragCompleted:DragCompletedEventArgs
Track : FrameworkElement element -- Lays out the thumb and repeat buttons of a ScrollBar/Slider template.
.Minimum:double .Maximum:double .Value:double .ViewportSize:double .Orientation:Orientation .IsDirectionReversed:bool .Thumb:Thumb .IncreaseRepeatButton:RepeatButton .DecreaseRepeatButton:RepeatButton
TickBar : FrameworkElement element -- Draws the ticks of a Slider.
.Fill:Brush .Minimum:double .Maximum:double .TickFrequency:double .Placement:string=Top|Bottom|Left|Right|TopLeft|BottomRight .IsSelectionRangeEnabled:bool .ReservedSpace:double
ResizeGrip : Control control -- Grip in the corner of a resizable window.
ScrollContentPresenter : ContentPresenter element -- Scrolls the content of a ScrollViewer.
.CanContentScroll:bool .CanHorizontallyScroll:bool .CanVerticallyScroll:bool
AccessText : FrameworkElement element cp=Text cs=text -- Text with an access key (underscore).
.Text:string .Foreground:Brush .FontFamily:FontFamily .FontSize:double .FontWeight:FontWeight .TextWrapping:TextWrapping .TextTrimming:TextTrimming .TextAlignment:TextAlignment
BulletDecorator : Decorator element -- Aligns a bullet and its content.
.Bullet:UIElement .Background:Brush
List : Block element cp=ListItems cs=multiple -- A flow-document list.
.MarkerStyle:string=None|Disc|Circle|Square|Box|LowerRoman|UpperRoman|LowerLatin|UpperLatin|Decimal .MarkerOffset:double .StartIndex:int
ListItem : TextElement element cp=Blocks cs=multiple -- An item of a flow-document List.
.Margin:Thickness .Padding:Thickness .TextAlignment:TextAlignment
Table : Block element cp=RowGroups cs=multiple -- A grid of flow content.
.CellSpacing:double .Columns:TableColumn[] .RowGroups:TableRowGroup[]
TableColumn : FrameworkContentElement element -- Column of a flow Table.
.Width:GridLength .Background:Brush
TableRowGroup : TextElement element cp=Rows cs=multiple
.Rows:TableRow[]
TableRow : TextElement element cp=Cells cs=multiple
.Cells:TableCell[]
TableCell : TextElement element cp=Blocks cs=multiple
.ColumnSpan:int .RowSpan:int .BorderBrush:Brush .BorderThickness:Thickness .Padding:Thickness .TextAlignment:TextAlignment
BlockUIContainer : Block element cp=Child cs=single -- Hosts a UIElement as a flow block.
.Child:UIElement
AnchoredBlock : Inline element abs cp=Blocks cs=multiple
.Margin:Thickness .Padding:Thickness .BorderBrush:Brush .BorderThickness:Thickness .TextAlignment:TextAlignment
Figure : AnchoredBlock element -- Anchored content positioned relative to the page.
.Width:string .Height:string .HorizontalAnchor:string=PageLeft|PageCenter|PageRight|ContentLeft|ContentCenter|ContentRight|ColumnLeft|ColumnCenter|ColumnRight .VerticalAnchor:string=PageTop|PageCenter|PageBottom|ContentTop|ContentCenter|ContentBottom|ParagraphTop .HorizontalOffset:double .VerticalOffset:double .CanDelayPlacement:bool .WrapDirection:string=None|Left|Right|Both
Floater : AnchoredBlock element -- Floating flow content.
.Width:double .HorizontalAlignment:HorizontalAlignment
EventSetter : SetterBase other -- Sets an event handler in a Style.
.Event:string .Handler:string .HandledEventsToo:bool
ItemContainerTemplate : DataTemplate template -- Template for item containers.
SeekStoryboard : TriggerAction other -- Seeks a Storyboard.
.BeginStoryboardName:string .Offset:string .Origin:string=BeginTime|Duration
PolyBezierSegment : PathSegment other
.Points:string
CombinedGeometry : Geometry other
.Geometry1:Geometry .Geometry2:Geometry .GeometryCombineMode:string=Union|Intersect|Xor|Exclude
GeometryDrawing : Drawing other cp=Geometry cs=single
.Brush:Brush .Pen:Pen .Geometry:Geometry
DrawingGroup : Drawing other cp=Children cs=multiple
.Children:Drawing[] .Opacity:double .Transform:Transform .ClipGeometry:Geometry
DrawingImage : ImageSource other cp=Drawing cs=single
.Drawing:Drawing
ImageDrawing : Drawing other
.ImageSource:ImageSource .Rect:string
BitmapImage : ImageSource other -- Decoded bitmap (use with Image.Source).
.UriSource:Uri .DecodePixelWidth:int .DecodePixelHeight:int .CacheOption:string=Default|OnDemand|OnLoad|None .CreateOptions:string=None|DelayCreation|IgnoreColorProfile|IgnoreImageCache|PreservePixelFormat .Rotation:string=Rotate0|Rotate90|Rotate180|Rotate270 .StreamSource:object
CroppedBitmap : ImageSource other
.Source:ImageSource .SourceRect:string
FormatConvertedBitmap : ImageSource other
.Source:ImageSource .DestinationFormat:string
TransformedBitmap : ImageSource other
.Source:ImageSource .Transform:Transform
TextEffect : Animatable other
.Foreground:Brush .PositionStart:int .PositionCount:int .Transform:Transform
TextDecoration : Animatable other
.Location:string=Underline|OverLine|Strikethrough|Baseline .Pen:Pen .PenOffset:double .PenThicknessUnit:string=FontRecommended|FontRenderingEmSize|Pixel
Int32Animation : Timeline animation
.From:int .To:int .By:int .EasingFunction:IEasingFunction
Int32AnimationUsingKeyFrames : Timeline animation cp=KeyFrames cs=multiple
.KeyFrames:object[]
StringAnimationUsingKeyFrames : Timeline animation cp=KeyFrames cs=multiple
.KeyFrames:object[]
BooleanAnimationUsingKeyFrames : Timeline animation cp=KeyFrames cs=multiple
.KeyFrames:object[]
DoubleAnimationUsingPath : Timeline animation
.PathGeometry:PathGeometry .Source:string=X|Y|Angle
PointAnimationUsingPath : Timeline animation
.PathGeometry:PathGeometry
KeySpline : Freezable other
.ControlPoint1:string .ControlPoint2:string
Viewport3D : FrameworkElement element cp=Children cs=multiple -- Hosts 3-D content.
.Camera:Camera .Children:Visual3D[] .ClipToBounds:bool
Camera : Animatable other abs
PerspectiveCamera : Camera other
.Position:string .LookDirection:string .UpDirection:string .FieldOfView:double .NearPlaneDistance:double .FarPlaneDistance:double
OrthographicCamera : Camera other
.Position:string .LookDirection:string .UpDirection:string .Width:double .NearPlaneDistance:double .FarPlaneDistance:double
Visual3D : DependencyObject other abs
ModelVisual3D : Visual3D other cp=Children cs=multiple
.Content:Model3D .Children:Visual3D[] .Transform:Transform3D
Model3D : Animatable other abs
Light : Model3D other abs
.Color:Color
DirectionalLight : Light other
.Direction:string
AmbientLight : Light other
GeometryModel3D : Model3D other
.Geometry:MeshGeometry3D .Material:Material .BackMaterial:Material .Transform:Transform3D
MeshGeometry3D : Animatable other
.Positions:string .TriangleIndices:string .Normals:string .TextureCoordinates:string
Material : Animatable other abs
DiffuseMaterial : Material other
.Brush:Brush .Color:Color .AmbientColor:Color
Transform3D : Animatable other abs
ValidationRule : DependencyObject other abs -- Base class of binding validation rules.
.ValidationStep:string=RawProposedValue|ConvertedProposedValue|UpdatedValue|CommittedValue .ValidatesOnTargetUpdated:bool
ExceptionValidationRule : ValidationRule other -- Reports exceptions thrown while updating the source.
DataErrorValidationRule : ValidationRule other -- Uses IDataErrorInfo of the source.
NotifyDataErrorValidationRule : ValidationRule other -- Uses INotifyDataErrorInfo of the source.
BindingGroup : DependencyObject other
.Name:string .NotifyOnValidationError:bool .SharesProposedValues:bool .ValidationRules:ValidationRule[]
InputScope : DependencyObject other
.Names:object[]
`;
