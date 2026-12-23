/**
 * W2: modern-WPF surface (.NET 9/10), attached-property applicability (mirrors the `AttachedPropertyBrowsable*` attributes of the
 * dotnet/wpf getters), read-only dependency properties for triggers, per-type `@common` attribute sets and the controls that were
 * missing from the hand-written catalog. DSL: see ../dsl.ts. Compiled AFTER the other sources (`+Type` extends, never overwrites).
 *
 * Sources: Microsoft Learn "What's new in WPF for .NET 9/10", dotnet/wpf PR #1739 (Grid shorthand), dotnet/wpf getters (applicability).
 */
export const MODERN = String.raw`
# ───────── .NET 9 / .NET 10 ─────────
+Application
.ThemeMode:ThemeMode -- Fluent theme mode (.NET 9+): None (Aero2, default), Light, Dark or System. Setting it from code raises the experimental diagnostic WPF0001.
@since net9.0 ThemeMode
@common x:Class StartupUri ShutdownMode ThemeMode Startup Exit
+Window
.ThemeMode:ThemeMode -- Fluent theme mode for this window (.NET 9+): None, Light, Dark or System. Experimental in code (WPF0001).
@since net9.0 ThemeMode
.TaskbarItemInfo:TaskbarItemInfo -- Taskbar button overlay, progress and thumbnail buttons.
@common x:Class x:Name Title Height Width WindowStartupLocation ResizeMode WindowState WindowStyle Icon Background ThemeMode Loaded Closing
+Grid
@kind gridLengthList RowDefinitions ColumnDefinitions
@shorthand net10.0 RowDefinitions ColumnDefinitions
@for target=UIElement children=Grid Row Column RowSpan ColumnSpan
@for target=UIElement IsSharedSizeScope
@common x:Name Margin Width Height RowDefinitions ColumnDefinitions Background HorizontalAlignment VerticalAlignment Visibility
+DockPanel
@for target=UIElement children=DockPanel Dock
@common x:Name LastChildFill Margin Background
+Canvas
@for target=UIElement children=Canvas Left Top Right Bottom
@common x:Name Width Height Background ClipToBounds
+Panel
@for target=UIElement ZIndex
+ToolBar
@for target=DependencyObject children=ToolBar descendants OverflowMode
+Selector
@for target=DependencyObject children=Selector IsSelected
@readonly IsSelectionActive
+ItemsControl
@readonly AlternationIndex
+Validation
@readonly HasError Errors
+ScrollViewer
@for target=DependencyObject rel=ItemsControl,ScrollViewer,TextBoxBase,FlowDocumentScrollViewer,FlowDocumentReader,DocumentViewer HorizontalScrollBarVisibility VerticalScrollBarVisibility CanContentScroll IsDeferredScrollingEnabled PanningMode
+VirtualizingPanel
@for target=DependencyObject rel=ItemsControl,VirtualizingPanel IsVirtualizing VirtualizationMode IsVirtualizingWhenGrouping ScrollUnit CacheLength
+SpellCheck
@for target=TextBoxBase IsEnabled
+Storyboard
@for target=DependencyObject rel=Timeline TargetName TargetProperty Target
+ToolTipService
@for target=DependencyObject types=DependencyObject ToolTip InitialShowDelay ShowDuration BetweenShowDelay IsEnabled Placement HasDropShadow ShowOnDisabled PlacementTarget HorizontalOffset VerticalOffset
+ContextMenuService
@for target=DependencyObject types=DependencyObject IsEnabled Placement ShowOnDisabled HasDropShadow HorizontalOffset VerticalOffset
+RenderOptions
@for target=DependencyObject types=DependencyObject BitmapScalingMode EdgeMode
+KeyboardNavigation
@for target=DependencyObject types=DependencyObject TabNavigation ControlTabNavigation DirectionalNavigation IsTabStop TabIndex AcceptsReturn
+Validation
@for target=DependencyObject types=DependencyObject ErrorTemplate ValidationAdornerSite
+AutomationProperties
@for target=DependencyObject Name AutomationId HelpText LabeledBy ItemStatus
+TextOptions
@for target=DependencyObject TextFormattingMode TextRenderingMode
+TextElement
@for target=DependencyObject Foreground Background FontFamily FontSize FontWeight FontStyle FontStretch
+FocusManager
@for target=DependencyObject FocusedElement IsFocusScope

# ───────── read-only dependency properties (Trigger / Condition Property) ─────────
+UIElement
@rodp IsMouseOver:bool IsMouseDirectlyOver:bool IsKeyboardFocused:bool IsKeyboardFocusWithin:bool IsMouseCaptured:bool IsMouseCaptureWithin:bool IsStylusOver:bool IsStylusDirectlyOver:bool IsVisible:bool IsFocused:bool IsManipulationEnabled:bool -- Read-only dependency property: usable in triggers, not settable.
+FrameworkElement
@rodp ActualWidth:double ActualHeight:double IsInitialized:bool HasAnimatedProperties:bool -- Read-only dependency property: usable in triggers, not settable.
+ButtonBase
@rodp IsPressed:bool -- True while the button is pressed (read-only dependency property).
+ItemsControl
@rodp HasItems:bool IsGrouping:bool -- Read-only dependency property: usable in triggers, not settable.
+ContentControl
@rodp HasContent:bool -- True when Content is not null (read-only dependency property).
+HeaderedContentControl
@rodp HasHeader:bool -- True when Header is not null (read-only dependency property).
+HeaderedItemsControl
@rodp HasHeader:bool -- True when Header is not null (read-only dependency property).
+MenuItem
@rodp IsHighlighted:bool IsPressed:bool IsSuspendingPopupAnimation:bool -- Read-only dependency property of MenuItem.
+ComboBox
@rodp IsSelectionBoxHighlighted:bool -- Read-only dependency property of ComboBox.
+ScrollViewer
@rodp ComputedHorizontalScrollBarVisibility:Visibility ComputedVerticalScrollBarVisibility:Visibility ExtentHeight:double ExtentWidth:double ScrollableHeight:double ScrollableWidth:double ViewportHeight:double ViewportWidth:double -- Read-only dependency property of ScrollViewer.
+ToolBar
@rodp HasOverflowItems:bool -- True when some items are in the overflow panel (read-only dependency property).
+TreeViewItem
@rodp IsSelectionActive:bool -- True while the TreeView has keyboard focus (read-only dependency property).
+DataGridRow
@rodp IsEditing:bool -- True while the row is being edited (read-only dependency property).
+DataGridCell
@rodp IsEditing:bool -- True while the cell is being edited (read-only dependency property).

# ───────── existing types that lacked members ─────────
+Slider
.IsMoveToPointEnabled:bool -- When True, clicking the track moves the thumb straight to the click position.
.IsSelectionRangeEnabled:bool .SelectionStart:double .SelectionEnd:double .AutoToolTipPlacement:string=None|TopLeft|BottomRight .AutoToolTipPrecision:int
+DataGrid
.RowDetailsVisibilityMode:DataGridRowDetailsVisibilityMode -- When the row-details template is shown.
.RowDetailsTemplate:DataTemplate .RowDetailsTemplateSelector:DataTemplateSelector .AreRowDetailsFrozen:bool
+ListView
.View:ViewBase -- Alternate view of the items, e.g. GridView.
+ResourceDictionary
.Source:Uri -- URI of a ResourceDictionary (for the Fluent theme: pack://application:,,,/PresentationFramework.Fluent;component/Themes/Fluent.xaml, .NET 9+).

# ───────── controls and helpers missing from the catalog (D5) ─────────
InkCanvas : FrameworkElement element cp=Children cs=multiple -- Surface that receives and displays ink strokes.
.Background:Brush .Children:UIElement[] .EditingMode:InkCanvasEditingMode .EditingModeInverted:InkCanvasEditingMode .Strokes:StrokeCollection .UseCustomCursor:bool .MoveEnabled:bool .ResizeEnabled:bool .DefaultDrawingAttributes:DrawingAttributes
^Left:double ^Top:double ^Right:double ^Bottom:double
@for target=UIElement children=InkCanvas Left Top Right Bottom
!StrokeCollected:RoutedEventArgs !Gesture:RoutedEventArgs !EditingModeChanged:RoutedEventArgs !SelectionChanged:RoutedEventArgs
FlowDocumentScrollViewer : Control control cp=Document -- Viewer that shows a FlowDocument as one continuously scrolling page.
.Document:FlowDocument .IsSelectionEnabled:bool .IsToolBarVisible:bool .HorizontalScrollBarVisibility:ScrollBarVisibility .VerticalScrollBarVisibility:ScrollBarVisibility .Zoom:double .MinZoom:double .MaxZoom:double .ZoomIncrement:double .SelectionBrush:Brush .SelectionOpacity:double
FlowDocumentPageViewer : Control control cp=Document -- Viewer that shows a FlowDocument one page at a time.
.Document:FlowDocument .IsSelectionEnabled:bool .Zoom:double .MinZoom:double .MaxZoom:double .ZoomIncrement:double .SelectionBrush:Brush .SelectionOpacity:double
FlowDocumentReader : Control control cp=Document -- Reader with page, two-page and scroll views of a FlowDocument.
.Document:FlowDocument .ViewingMode:FlowDocumentReaderViewingMode .IsPageViewEnabled:bool .IsTwoPageViewEnabled:bool .IsScrollViewEnabled:bool .IsFindEnabled:bool .IsPrintEnabled:bool .Zoom:double .MinZoom:double .MaxZoom:double .ZoomIncrement:double .SelectionBrush:Brush .SelectionOpacity:double
DocumentViewer : Control control cp=Document -- Viewer for fixed documents (XPS) with zoom, paging and find.
.Document:IDocumentPaginatorSource .Zoom:double .MaxPagesAcross:int .HorizontalOffset:double .VerticalOffset:double .ShowPageBorders:bool .VerticalPageSpacing:double .HorizontalPageSpacing:double .IsMasterPage:bool
Thumb : Control control -- Control that raises drag events; building block of sliders, scroll bars and GridSplitter.
@rodp IsDragging:bool
!DragStarted:DragStartedEventArgs !DragDelta:DragDeltaEventArgs !DragCompleted:DragCompletedEventArgs
Track : FrameworkElement element -- Lays out the thumb and repeat buttons of a ScrollBar or Slider.
.DecreaseRepeatButton:RepeatButton .IncreaseRepeatButton:RepeatButton .Thumb:Thumb .Maximum:double .Minimum:double .Orientation:Orientation .Value:double .ViewportSize:double .IsDirectionReversed:bool
TickBar : FrameworkElement element -- Draws tick marks for a Slider.
.Fill:Brush .IsDirectionReversed:bool .IsSelectionRangeEnabled:bool .Maximum:double .Minimum:double .Placement:TickBarPlacement .ReservedSpace:double .SelectionStart:double .SelectionEnd:double .TickFrequency:double .Ticks:DoubleCollection
ResizeGrip : Control control -- Grip in the corner of a window that resizes it.
AdornerDecorator : Decorator element -- Provides an adorner layer for the elements below it.
WebBrowser : FrameworkElement element -- Hosts the Internet Explorer (MSHTML) browser control.
.Source:Uri
TaskbarItemInfo : Freezable other -- Taskbar button decoration of a window: overlay, progress and thumbnail buttons.
.Description:string .Overlay:ImageSource .ProgressState:TaskbarItemProgressState .ProgressValue:double .ThumbButtonInfos:ThumbButtonInfo[] .ThumbnailClipMargin:Thickness
ThumbButtonInfo : Freezable other -- Button in the taskbar thumbnail preview.
.Command:ICommand .CommandParameter:object .CommandTarget:IInputElement .Description:string .DismissWhenClicked:bool .ImageSource:ImageSource .IsBackgroundVisible:bool .IsEnabled:bool .IsInteractive:bool .Visibility:Visibility
!Click:EventArgs
WindowChrome : Freezable other -- Customizes the non-client area of a window (custom title bar, resize border, glass frame).
.CaptionHeight:double .CornerRadius:CornerRadius .GlassFrameThickness:Thickness .ResizeBorderThickness:Thickness .UseAeroCaptionButtons:bool .NonClientFrameEdges:string=None|Left|Top|Right|Bottom
^WindowChrome:WindowChrome -- Attach to a Window to customize its chrome.
^IsHitTestVisibleInChrome:bool -- Keeps an element clickable inside the custom caption area.
^ResizeGripDirection:ResizeGripDirection
@for target=Window WindowChrome
@common CaptionHeight ResizeBorderThickness GlassFrameThickness CornerRadius UseAeroCaptionButtons
JumpItem : DependencyObject other abs
JumpTask : JumpItem other -- Entry in the taskbar jump list that starts a program.
.ApplicationPath:string .Arguments:string .Description:string .IconResourcePath:string .IconResourceIndex:int .Title:string .WorkingDirectory:string .CustomCategory:string
JumpPath : JumpItem other -- File entry in the taskbar jump list.
.Path:string .CustomCategory:string
JumpList : DependencyObject other cp=JumpItems cs=multiple -- Taskbar jump list of an application.
.JumpItems:JumpItem[] .ShowFrequentCategory:bool .ShowRecentCategory:bool
^JumpList:JumpList
@for target=Application JumpList
!JumpItemsRejected:EventArgs !JumpItemsRemovedByUser:EventArgs
Table : Block element cp=RowGroups cs=multiple -- Grid-based flow-content table.
.CellSpacing:double .Columns:TableColumn[] .RowGroups:TableRowGroup[]
TableColumn : DependencyObject other -- Column of a Table.
.Width:GridLength .Background:Brush
TableRowGroup : TextElement element cp=Rows cs=multiple -- Group of rows in a Table.
.Rows:TableRow[]
TableRow : TextElement element cp=Cells cs=multiple -- Row of a Table.
.Cells:TableCell[] .Background:Brush
TableCell : TextElement element cp=Blocks cs=multiple -- Cell of a Table.
.Blocks:Block[] .ColumnSpan:int .RowSpan:int .BorderBrush:Brush .BorderThickness:Thickness .Padding:Thickness .TextAlignment:string=Left|Right|Center|Justify
List : Block element cp=ListItems cs=multiple -- Ordered or bulleted list in flow content.
.ListItems:ListItem[] .MarkerStyle:TextMarkerStyle .MarkerOffset:double .StartIndex:int
ListItem : TextElement element cp=Blocks cs=multiple -- Item of a List.
.Blocks:Block[]
BlockUIContainer : Block element cp=Child cs=single -- Hosts a UIElement in flow content.
.Child:UIElement
Floater : AnchoredBlock element -- Floating block of flow content.
.HorizontalAlignment:HorizontalAlignment .Width:double
Figure : AnchoredBlock element -- Anchored block with a fixed position in flow content.
.HorizontalAnchor:FigureHorizontalAnchor .VerticalAnchor:FigureVerticalAnchor .WrapDirection:WrapDirection .Width:string .Height:string

# ───────── @common: attribute names offered first, per type ─────────
+Page
@common x:Class x:Name Title Background WindowTitle ShowsNavigationUI Loaded
+UserControl
@common x:Class x:Name d:DesignHeight d:DesignWidth Background Loaded DataContext
+Button
@common x:Name Content Command CommandParameter Click Margin Width Height HorizontalAlignment IsEnabled Style
+ToggleButton
@common x:Name Content IsChecked Checked Unchecked Command Margin IsEnabled Style
+CheckBox
@common x:Name Content IsChecked Checked Unchecked Command Margin IsEnabled
+RadioButton
@common x:Name Content GroupName IsChecked Checked Margin IsEnabled
+TextBox
@common x:Name Text TextWrapping AcceptsReturn MaxLength IsReadOnly TextChanged Margin Width Height VerticalScrollBarVisibility
+TextBlock
@common x:Name Text TextWrapping TextTrimming FontSize FontWeight Foreground Margin HorizontalAlignment VerticalAlignment
+Label
@common x:Name Content Target FontSize Foreground Margin
+PasswordBox
@common x:Name PasswordChar MaxLength PasswordChanged Margin Width
+Image
@common x:Name Source Stretch Width Height Margin
+Border
@common x:Name Background BorderBrush BorderThickness CornerRadius Padding Margin
+StackPanel
@common x:Name Orientation Margin Background HorizontalAlignment VerticalAlignment
+WrapPanel
@common x:Name Orientation ItemWidth ItemHeight Margin
+ScrollViewer
@common x:Name HorizontalScrollBarVisibility VerticalScrollBarVisibility CanContentScroll Margin
+ComboBox
@common x:Name ItemsSource SelectedItem SelectedValue SelectedIndex DisplayMemberPath SelectedValuePath IsEditable SelectionChanged Margin Width
+ListBox
@common x:Name ItemsSource SelectedItem SelectedIndex SelectionMode ItemTemplate DisplayMemberPath SelectionChanged Margin
+ListView
@common x:Name ItemsSource SelectedItem SelectedIndex View ItemTemplate SelectionChanged Margin
+DataGrid
@common x:Name ItemsSource SelectedItem AutoGenerateColumns CanUserAddRows IsReadOnly SelectionMode Columns Margin
+ItemsControl
@common x:Name ItemsSource ItemTemplate ItemsPanel Margin
+TreeView
@common x:Name ItemsSource SelectedItemChanged ItemTemplate Margin
+TabControl
@common x:Name SelectedIndex SelectedItem TabStripPlacement SelectionChanged Margin
+TabItem
@common x:Name Header IsSelected Content
+MenuItem
@common x:Name Header Command InputGestureText IsCheckable IsChecked Click Icon
+Slider
@common x:Name Minimum Maximum Value TickFrequency IsSnapToTickEnabled ValueChanged Margin Width
+ProgressBar
@common x:Name Minimum Maximum Value IsIndeterminate Height Margin
+Expander
@common x:Name Header IsExpanded ExpandDirection Margin
+GroupBox
@common x:Name Header Margin Padding
+Rectangle
@common x:Name Width Height Fill Stroke StrokeThickness RadiusX RadiusY Margin
+Ellipse
@common x:Name Width Height Fill Stroke StrokeThickness Margin
+Style
@common x:Key TargetType BasedOn
+Setter
@common Property Value TargetName
+Trigger
@common Property Value SourceName
+DataTrigger
@common Binding Value
+ControlTemplate
@common TargetType
+DataTemplate
@common DataType x:Key
+ResourceDictionary
@common x:Key Source
+ContentControl
@common x:Name Content ContentTemplate Margin
`;
