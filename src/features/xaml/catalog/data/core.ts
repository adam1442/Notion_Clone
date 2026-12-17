/** Base chain, layout panels, containers and application-level types (WPF presentation namespace). DSL: see ../dsl.ts */
export const CORE = String.raw`
DependencyObject : - other abs -- Base of every object that supports dependency properties.
Freezable : DependencyObject other abs -- Object that can be made read-only (frozen) for better performance.
Visual : DependencyObject other abs -- Provides rendering support, including hit testing and coordinate transformation.
UIElement : Visual element abs -- Base class for core-level elements: input, focus, events and layout.
.AllowDrop:bool -- Whether the element can be a drop target.
.Opacity:double -- Opacity from 0.0 (transparent) to 1.0 (opaque).
.OpacityMask:Brush
.IsEnabled:bool -- Whether the element is enabled in the user interface.
.IsHitTestVisible:bool -- Whether the element can be the target of hit testing.
.Visibility:Visibility -- Visible, Hidden (keeps layout space) or Collapsed (no space).
.Focusable:bool -- Whether the element can receive focus.
.ClipToBounds:bool .Clip:Geometry .RenderTransform:Transform .RenderTransformOrigin:Point .Effect:Effect .CacheMode:CacheMode
.SnapsToDevicePixels:bool .UseLayoutRounding:bool .IsManipulationEnabled:bool
.InputBindings:InputBinding[] -- Input bindings (key and mouse gestures) for this element.
.CommandBindings:CommandBinding[] -- Command bindings for this element.
!MouseDown:MouseButtonEventArgs !MouseUp:MouseButtonEventArgs !MouseMove:MouseEventArgs !MouseEnter:MouseEventArgs !MouseLeave:MouseEventArgs !MouseWheel:MouseWheelEventArgs
!MouseLeftButtonDown:MouseButtonEventArgs !MouseLeftButtonUp:MouseButtonEventArgs !MouseRightButtonDown:MouseButtonEventArgs !MouseRightButtonUp:MouseButtonEventArgs
!PreviewMouseDown:MouseButtonEventArgs !PreviewMouseUp:MouseButtonEventArgs !PreviewMouseMove:MouseEventArgs !PreviewMouseWheel:MouseWheelEventArgs
!PreviewMouseLeftButtonDown:MouseButtonEventArgs !PreviewMouseLeftButtonUp:MouseButtonEventArgs !PreviewMouseRightButtonDown:MouseButtonEventArgs !PreviewMouseRightButtonUp:MouseButtonEventArgs
!KeyDown:KeyEventArgs !KeyUp:KeyEventArgs !PreviewKeyDown:KeyEventArgs !PreviewKeyUp:KeyEventArgs !TextInput:TextCompositionEventArgs !PreviewTextInput:TextCompositionEventArgs
!GotFocus:RoutedEventArgs !LostFocus:RoutedEventArgs !GotKeyboardFocus:KeyboardFocusChangedEventArgs !LostKeyboardFocus:KeyboardFocusChangedEventArgs
!PreviewGotKeyboardFocus:KeyboardFocusChangedEventArgs !PreviewLostKeyboardFocus:KeyboardFocusChangedEventArgs
!IsEnabledChanged:DependencyPropertyChangedEventArgs !IsVisibleChanged:DependencyPropertyChangedEventArgs !FocusableChanged:DependencyPropertyChangedEventArgs
!DragEnter:DragEventArgs !DragLeave:DragEventArgs !DragOver:DragEventArgs !Drop:DragEventArgs !PreviewDragEnter:DragEventArgs !PreviewDragOver:DragEventArgs !PreviewDrop:DragEventArgs
FrameworkElement : UIElement element abs -- Base class for WPF framework-level elements (layout, data binding, styles, resources).
.Name:string -- Identifying name of the element (same as x:Name).
.Width:double -- Width of the element (Auto or NaN to size automatically).
.Height:double -- Height of the element (Auto or NaN to size automatically).
.MinWidth:double .MinHeight:double .MaxWidth:double .MaxHeight:double
.Margin:Thickness -- Outer margin: one, two (horizontal,vertical) or four (left,top,right,bottom) numbers.
.HorizontalAlignment:HorizontalAlignment -- How the element is arranged horizontally in its parent.
.VerticalAlignment:VerticalAlignment -- How the element is arranged vertically in its parent.
.FlowDirection:FlowDirection -- Text and layout direction (LeftToRight or RightToLeft).
.DataContext:object -- Default source object for data bindings.
.Tag:object -- Free-form object associated with the element.
.ToolTip:object -- Tooltip content shown when the pointer rests on the element.
.Cursor:Cursor -- Mouse cursor shown over the element.
.ContextMenu:ContextMenu .Style:Style .Resources:ResourceDictionary .Triggers:TriggerBase[] .LayoutTransform:Transform .FocusVisualStyle:Style
.Language:string .OverridesDefaultStyle:bool .ForceCursor:bool .Uid:string
!Loaded:RoutedEventArgs !Unloaded:RoutedEventArgs !Initialized:EventArgs !SizeChanged:SizeChangedEventArgs !DataContextChanged:DependencyPropertyChangedEventArgs
!ContextMenuOpening:ContextMenuEventArgs !ContextMenuClosing:ContextMenuEventArgs !ToolTipOpening:ToolTipEventArgs !ToolTipClosing:ToolTipEventArgs
!SourceUpdated:DataTransferEventArgs !TargetUpdated:DataTransferEventArgs !LayoutUpdated:EventArgs
FrameworkContentElement : DependencyObject element abs -- Base for content elements such as Paragraph and Run.
.Name:string .Tag:object .Style:Style .Resources:ResourceDictionary .DataContext:object .Language:string .FlowDirection:FlowDirection .Cursor:Cursor .ToolTip:object
Control : FrameworkElement control abs -- Base class for controls that use a ControlTemplate.
.Background:Brush -- Brush that paints the control background.
.Foreground:Brush -- Brush that paints the text and other foreground content.
.BorderBrush:Brush .BorderThickness:Thickness
.FontFamily:FontFamily -- Font family used for text.
.FontSize:double -- Font size in device-independent pixels.
.FontWeight:FontWeight .FontStyle:FontStyle .FontStretch:FontStretch
.HorizontalContentAlignment:HorizontalAlignment .VerticalContentAlignment:VerticalAlignment
.Padding:Thickness -- Space between the control border and its content.
.TabIndex:int .IsTabStop:bool .Template:ControlTemplate -- Control template that defines the visual tree.
!MouseDoubleClick:MouseButtonEventArgs !PreviewMouseDoubleClick:MouseButtonEventArgs
ContentControl : Control control cp=Content cs=single -- Control with a single piece of content of any type.
.Content:object -- The content of the control.
.ContentTemplate:DataTemplate .ContentStringFormat:string .ContentTemplateSelector:DataTemplateSelector
HeaderedContentControl : ContentControl control -- Content control that also has a header.
.Header:object -- Header content.
.HeaderTemplate:DataTemplate .HeaderStringFormat:string
ItemsControl : Control control cp=Items cs=multiple -- Control that presents a collection of items.
.ItemsSource:IEnumerable -- Collection used to generate the items (data binding).
.ItemTemplate:DataTemplate -- Template used to display each item.
.ItemsPanel:ItemsPanelTemplate -- Template that defines the panel which lays out the items.
.ItemContainerStyle:Style .DisplayMemberPath:string .ItemStringFormat:string .Items:object[] .AlternationCount:int .GroupStyle:GroupStyle[]
.ItemTemplateSelector:DataTemplateSelector .ItemContainerStyleSelector:StyleSelector
^AlternationIndex:int
HeaderedItemsControl : ItemsControl control -- Items control that also has a header.
.Header:object .HeaderTemplate:DataTemplate .HeaderStringFormat:string
Selector : ItemsControl control abs -- Items control that lets the user select items.
.SelectedIndex:int .SelectedItem:object .SelectedValue:object .SelectedValuePath:string .IsSynchronizedWithCurrentItem:bool?
^IsSelected:bool ^IsSelectionActive:bool
!SelectionChanged:SelectionChangedEventArgs
Panel : FrameworkElement panel abs cp=Children cs=multiple -- Base class for elements that position and arrange child elements.
.Background:Brush .Children:UIElement[] .IsItemsHost:bool
^ZIndex:int -- Draw order of a child inside its panel (higher is on top).
Decorator : FrameworkElement element abs cp=Child cs=single -- Element that wraps a single child.
.Child:UIElement
Grid : Panel panel cp=Children cs=multiple -- Arranges children in rows and columns.
.RowDefinitions:RowDefinition[] -- Row definitions of the grid.
.ColumnDefinitions:ColumnDefinition[] -- Column definitions of the grid.
.ShowGridLines:bool
^Row:int -- Zero-based row of the child inside its Grid.
^Column:int -- Zero-based column of the child inside its Grid.
^RowSpan:int -- Number of rows the child spans.
^ColumnSpan:int -- Number of columns the child spans.
^IsSharedSizeScope:bool
DefinitionBase : DependencyObject other abs
.SharedSizeGroup:string
RowDefinition : DefinitionBase other -- Defines row-specific properties of a Grid.
.Height:GridLength -- Row height: Auto, * (star), 2* or a pixel value.
.MinHeight:double .MaxHeight:double
ColumnDefinition : DefinitionBase other -- Defines column-specific properties of a Grid.
.Width:GridLength -- Column width: Auto, * (star), 2* or a pixel value.
.MinWidth:double .MaxWidth:double
StackPanel : Panel panel -- Arranges children in a single line, horizontally or vertically.
.Orientation:Orientation
DockPanel : Panel panel -- Arranges children relative to the edges of the panel.
.LastChildFill:bool
^Dock:Dock -- Edge of the DockPanel the child is docked to.
WrapPanel : Panel panel -- Positions children sequentially and breaks content to the next line at the edge.
.Orientation:Orientation .ItemWidth:double .ItemHeight:double
Canvas : Panel panel -- Positions children using explicit coordinates.
^Left:double -- Distance from the left edge of the Canvas.
^Top:double -- Distance from the top edge of the Canvas.
^Right:double ^Bottom:double
UniformGrid : Panel panel -- Grid whose cells all have the same size.
.Rows:int .Columns:int .FirstColumn:int
VirtualizingPanel : Panel panel abs
^IsVirtualizing:bool ^VirtualizationMode:VirtualizationMode ^IsVirtualizingWhenGrouping:bool ^ScrollUnit:ScrollUnit ^CacheLength:double
VirtualizingStackPanel : VirtualizingPanel panel
.Orientation:Orientation
Border : Decorator element -- Draws a border, background, or both around another element.
.Background:Brush .BorderBrush:Brush .BorderThickness:Thickness .CornerRadius:CornerRadius .Padding:Thickness
Viewbox : Decorator element -- Defines a content decorator that stretches and scales its child.
.Stretch:Stretch .StretchDirection:StretchDirection
ScrollViewer : ContentControl control -- Scrollable area that can contain other visible elements.
.HorizontalScrollBarVisibility:ScrollBarVisibility .VerticalScrollBarVisibility:ScrollBarVisibility .CanContentScroll:bool .IsDeferredScrollingEnabled:bool
^HorizontalScrollBarVisibility:ScrollBarVisibility ^VerticalScrollBarVisibility:ScrollBarVisibility ^CanContentScroll:bool ^IsDeferredScrollingEnabled:bool ^PanningMode:string=None|HorizontalOnly|VerticalOnly|Both|HorizontalFirst|VerticalFirst
!ScrollChanged:ScrollChangedEventArgs
GroupBox : HeaderedContentControl control -- Container with a border and a header.
Expander : HeaderedContentControl control -- Header with a collapsible content area.
.IsExpanded:bool -- Whether the content is shown.
.ExpandDirection:ExpandDirection
!Expanded:RoutedEventArgs !Collapsed:RoutedEventArgs
TabControl : Selector control -- Control that contains multiple items sharing the same space.
.TabStripPlacement:Dock
TabItem : HeaderedContentControl control -- Selectable item inside a TabControl.
.IsSelected:bool
Separator : Control control -- Control that draws a line to separate items.
GridSplitter : Control control -- Lets the user resize Grid rows or columns.
.ResizeDirection:GridResizeDirection .ResizeBehavior:GridResizeBehavior .ShowsPreview:bool .KeyboardIncrement:double .DragIncrement:double
Window : ContentControl control -- A top-level window with a title bar and border.
.Title:string -- Title shown in the title bar.
.Icon:ImageSource .WindowStyle:WindowStyle .WindowState:WindowState .WindowStartupLocation:WindowStartupLocation .ResizeMode:ResizeMode .SizeToContent:SizeToContent
.Topmost:bool .ShowInTaskbar:bool .AllowsTransparency:bool .Owner:Window .Left:double .Top:double .ShowActivated:bool
!Closing:CancelEventArgs !Closed:EventArgs !Activated:EventArgs !Deactivated:EventArgs !StateChanged:EventArgs !LocationChanged:EventArgs !ContentRendered:EventArgs !SourceInitialized:EventArgs
NavigationWindow : Window control -- Window that hosts navigable content.
.Source:Uri .ShowsNavigationUI:bool
Page : FrameworkElement element cp=Content cs=single -- Content that can be navigated to and hosted in a Frame or NavigationWindow.
.Content:object .Title:string .WindowTitle:string .ShowsNavigationUI:bool .Background:Brush .Foreground:Brush .FontFamily:FontFamily .FontSize:double .Padding:Thickness
UserControl : ContentControl control -- Reusable composite control defined in XAML.
Frame : ContentControl control -- Content control that supports navigation.
.Source:Uri .NavigationUIVisibility:NavigationUIVisibility
Application : - other -- Encapsulates a WPF application: resources, startup and shutdown.
.StartupUri:Uri -- URI of the window or page shown when the application starts.
.ShutdownMode:ShutdownMode -- When the application shuts down.
.Resources:ResourceDictionary .MainWindow:Window
!Startup:StartupEventArgs !Exit:ExitEventArgs !DispatcherUnhandledException:DispatcherUnhandledExceptionEventArgs !SessionEnding:SessionEndingCancelEventArgs !Activated:EventArgs !Deactivated:EventArgs
`;
