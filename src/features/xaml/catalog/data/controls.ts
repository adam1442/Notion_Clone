/** Concrete controls, documents and data presenters. DSL: see ../dsl.ts */
export const CONTROLS = String.raw`
ButtonBase : ContentControl control abs -- Base class for button controls.
.Command:ICommand -- Command invoked when the button is clicked.
.CommandParameter:object .CommandTarget:IInputElement .ClickMode:ClickMode
!Click:RoutedEventArgs
Button : ButtonBase control -- A button that reacts to Click.
.IsDefault:bool -- Activated by pressing Enter.
.IsCancel:bool -- Activated by pressing Esc.
ToggleButton : ButtonBase control -- Button that can be toggled.
.IsChecked:bool? -- Checked state (True, False, or {x:Null} for indeterminate).
.IsThreeState:bool
!Checked:RoutedEventArgs !Unchecked:RoutedEventArgs !Indeterminate:RoutedEventArgs
RepeatButton : ButtonBase control -- Raises Click repeatedly while pressed.
.Delay:int .Interval:int
CheckBox : ToggleButton control -- A check box.
RadioButton : ToggleButton control -- A radio button that is mutually exclusive within its group.
.GroupName:string
TextBoxBase : Control control abs
.IsReadOnly:bool .AcceptsReturn:bool .AcceptsTab:bool .HorizontalScrollBarVisibility:ScrollBarVisibility .VerticalScrollBarVisibility:ScrollBarVisibility .IsUndoEnabled:bool .UndoLimit:int .SelectionBrush:Brush .CaretBrush:Brush
!TextChanged:TextChangedEventArgs !SelectionChanged:RoutedEventArgs
TextBox : TextBoxBase control cp=Text cs=text -- Control for displaying and editing plain text.
.Text:string -- The text contents.
.TextWrapping:TextWrapping .TextAlignment:TextAlignment .MaxLength:int .MinLines:int .MaxLines:int .CharacterCasing:CharacterCasing .TextDecorations:string=Underline|Strikethrough|OverLine|Baseline
.SelectionStart:int .SelectionLength:int .SelectedText:string
PasswordBox : Control control -- Control for entering passwords.
.Password:string .PasswordChar:string .MaxLength:int .SelectionBrush:Brush
!PasswordChanged:RoutedEventArgs
RichTextBox : TextBoxBase control cp=Document cs=single -- Rich text editing control hosting a FlowDocument.
.Document:FlowDocument
TextBlock : FrameworkElement element cp=Inlines cs=multiple -- Lightweight control for displaying small amounts of flow content.
.Text:string -- The text to display.
.TextWrapping:TextWrapping -- NoWrap, Wrap or WrapWithOverflow.
.TextAlignment:TextAlignment .TextTrimming:TextTrimming .TextDecorations:string=Underline|Strikethrough|OverLine|Baseline
.Foreground:Brush .Background:Brush .FontFamily:FontFamily .FontSize:double .FontWeight:FontWeight .FontStyle:FontStyle .FontStretch:FontStretch
.LineHeight:double .LineStackingStrategy:LineStackingStrategy .Padding:Thickness .Inlines:Inline[]
TextElement : FrameworkContentElement element abs
.Foreground:Brush .Background:Brush .FontFamily:FontFamily .FontSize:double .FontWeight:FontWeight .FontStyle:FontStyle .FontStretch:FontStretch
^FontFamily:FontFamily ^FontSize:double ^FontWeight:FontWeight ^FontStyle:FontStyle ^FontStretch:FontStretch ^Foreground:Brush ^Background:Brush
Inline : TextElement element abs
.TextDecorations:string=Underline|Strikethrough|OverLine|Baseline
Run : Inline element cp=Text cs=text -- Inline element that contains plain text.
.Text:string
Span : Inline element cp=Inlines cs=multiple -- Groups other inline elements.
.Inlines:Inline[]
Bold : Span element -- Renders text in bold.
Italic : Span element -- Renders text in italic.
Underline : Span element -- Underlines text.
Hyperlink : Span element -- Inline element that hosts a hyperlink.
.NavigateUri:Uri -- URI to navigate to.
.Command:ICommand .CommandParameter:object .TargetName:string
!Click:RoutedEventArgs !RequestNavigate:RequestNavigateEventArgs
LineBreak : Inline element -- Forces a line break.
InlineUIContainer : Inline element cp=Child cs=single -- Hosts a UIElement inside flow content.
.Child:UIElement
Block : TextElement element abs
.TextAlignment:TextAlignment .Margin:Thickness .Padding:Thickness .BorderBrush:Brush .BorderThickness:Thickness
Paragraph : Block element cp=Inlines cs=multiple -- Block of inline content.
.Inlines:Inline[] .TextIndent:double
Section : Block element cp=Blocks cs=multiple
.Blocks:Block[]
FlowDocument : FrameworkContentElement element cp=Blocks cs=multiple -- Hosts rich flow content.
.Blocks:Block[] .PagePadding:Thickness .TextAlignment:TextAlignment .LineHeight:double
Label : ContentControl control -- Text label with access-key support.
.Target:UIElement -- Element that receives focus when the access key is pressed.
ListBoxItem : ContentControl control -- Item of a ListBox.
.IsSelected:bool
!Selected:RoutedEventArgs !Unselected:RoutedEventArgs
ListBox : Selector control -- Control that contains a selectable list of items.
.SelectionMode:SelectionMode
ComboBoxItem : ListBoxItem control
ComboBox : Selector control -- Drop-down list of items with optional editing.
.IsEditable:bool .IsReadOnly:bool .IsDropDownOpen:bool .MaxDropDownHeight:double .StaysOpenOnEdit:bool .Text:string
!DropDownOpened:EventArgs !DropDownClosed:EventArgs
ViewBase : DependencyObject other abs
GridView : ViewBase other cp=Columns cs=multiple -- View mode that displays items in columns.
.Columns:GridViewColumn[] .AllowsColumnReorder:bool .ColumnHeaderContainerStyle:Style
GridViewColumn : DependencyObject other -- Column in a GridView.
.Header:object .DisplayMemberBinding:BindingBase .Width:double .CellTemplate:DataTemplate .HeaderTemplate:DataTemplate .HeaderStringFormat:string
GridViewRowPresenter : FrameworkElement element -- Creates the layout for a row of a GridView.
.Columns:GridViewColumn[] .Content:object
ListView : ListBox control -- Displays a list of data items.
.View:ViewBase
DataGrid : Selector control cp=Columns cs=multiple -- Displays data in a customizable grid.
.AutoGenerateColumns:bool .CanUserAddRows:bool .CanUserDeleteRows:bool .CanUserResizeColumns:bool .CanUserResizeRows:bool .CanUserReorderColumns:bool .CanUserSortColumns:bool .IsReadOnly:bool
.GridLinesVisibility:DataGridGridLinesVisibility .HeadersVisibility:DataGridHeadersVisibility .SelectionMode:DataGridSelectionMode .SelectionUnit:DataGridSelectionUnit
.ColumnWidth:DataGridLength .RowHeight:double .MinRowHeight:double .RowHeaderWidth:double .AlternatingRowBackground:Brush .RowBackground:Brush .HorizontalGridLinesBrush:Brush .VerticalGridLinesBrush:Brush
.Columns:DataGridColumn[] .RowDetailsTemplate:DataTemplate .RowStyle:Style .CellStyle:Style .ColumnHeaderStyle:Style .FrozenColumnCount:int .EnableRowVirtualization:bool .EnableColumnVirtualization:bool
!CellEditEnding:DataGridCellEditEndingEventArgs !RowEditEnding:DataGridRowEditEndingEventArgs !AutoGeneratingColumn:DataGridAutoGeneratingColumnEventArgs !Sorting:DataGridSortingEventArgs !LoadingRow:DataGridRowEventArgs !BeginningEdit:DataGridBeginningEditEventArgs !CurrentCellChanged:EventArgs
DataGridColumn : DependencyObject other abs
.Header:object .Width:DataGridLength .MinWidth:double .MaxWidth:double .IsReadOnly:bool .CanUserSort:bool .CanUserResize:bool .CanUserReorder:bool .Visibility:Visibility .SortMemberPath:string .SortDirection:ListSortDirection .HeaderStyle:Style .CellStyle:Style .DisplayIndex:int .HeaderTemplate:DataTemplate
DataGridBoundColumn : DataGridColumn other abs
.Binding:BindingBase .ElementStyle:Style .EditingElementStyle:Style
DataGridTextColumn : DataGridBoundColumn other -- Text column of a DataGrid.
.FontFamily:FontFamily .FontSize:double .FontStyle:FontStyle .FontWeight:FontWeight .Foreground:Brush
DataGridCheckBoxColumn : DataGridBoundColumn other -- Check box column of a DataGrid.
DataGridComboBoxColumn : DataGridColumn other -- Combo box column of a DataGrid.
.ItemsSource:IEnumerable .SelectedItemBinding:BindingBase .SelectedValueBinding:BindingBase .SelectedValuePath:string .DisplayMemberPath:string .TextBinding:BindingBase
DataGridHyperlinkColumn : DataGridBoundColumn other -- Hyperlink column of a DataGrid.
.ContentBinding:BindingBase
DataGridTemplateColumn : DataGridColumn other cp=CellTemplate cs=single -- Column whose cells use a template.
.CellTemplate:DataTemplate .CellEditingTemplate:DataTemplate
TreeView : ItemsControl control -- Hierarchical tree of items.
!SelectedItemChanged:RoutedPropertyChangedEventArgs<object>
TreeViewItem : HeaderedItemsControl control -- Item of a TreeView.
.IsExpanded:bool .IsSelected:bool
!Expanded:RoutedEventArgs !Collapsed:RoutedEventArgs !Selected:RoutedEventArgs !Unselected:RoutedEventArgs
MenuBase : ItemsControl control abs
Menu : MenuBase control -- Menu bar.
.IsMainMenu:bool
MenuItem : HeaderedItemsControl control -- Item of a Menu or ContextMenu.
.Command:ICommand .CommandParameter:object .CommandTarget:IInputElement .Icon:object .InputGestureText:string .IsCheckable:bool .IsChecked:bool .StaysOpenOnClick:bool
!Click:RoutedEventArgs !Checked:RoutedEventArgs !Unchecked:RoutedEventArgs !SubmenuOpened:RoutedEventArgs
ContextMenu : MenuBase control -- Pop-up menu opened on right-click.
.IsOpen:bool .Placement:PlacementMode .PlacementTarget:UIElement .HorizontalOffset:double .VerticalOffset:double .StaysOpen:bool
!Opened:RoutedEventArgs !Closed:RoutedEventArgs
ToolBarTray : FrameworkElement element cp=ToolBars cs=multiple -- Container for ToolBar controls.
.Orientation:Orientation .IsLocked:bool .ToolBars:ToolBar[]
ToolBar : HeaderedItemsControl control -- Container for a group of commands.
.Band:int .BandIndex:int
^OverflowMode:OverflowMode
StatusBar : ItemsControl control -- Status bar at the bottom of a window.
StatusBarItem : ContentControl control
RangeBase : Control control abs
.Minimum:double .Maximum:double .Value:double .SmallChange:double .LargeChange:double
!ValueChanged:RoutedPropertyChangedEventArgs<double>
ProgressBar : RangeBase control -- Indicates the progress of an operation.
.IsIndeterminate:bool .Orientation:Orientation
Slider : RangeBase control -- Lets the user select from a range of values by moving a thumb.
.Orientation:Orientation .TickFrequency:double .TickPlacement:TickPlacement .IsSnapToTickEnabled:bool .IsDirectionReversed:bool .IsSelectionRangeEnabled:bool .SelectionStart:double .SelectionEnd:double .AutoToolTipPlacement:AutoToolTipPlacement .Ticks:string
ScrollBar : RangeBase control -- Scroll bar.
.Orientation:Orientation .ViewportSize:double
!Scroll:ScrollEventArgs
DatePicker : Control control -- Date selection with a drop-down calendar.
.SelectedDate:DateTime? .DisplayDate:DateTime .DisplayDateStart:DateTime? .DisplayDateEnd:DateTime? .FirstDayOfWeek:DayOfWeek .IsDropDownOpen:bool .SelectedDateFormat:DatePickerFormat .Text:string
!SelectedDateChanged:SelectionChangedEventArgs
Calendar : Control control -- Month, year or decade calendar.
.SelectedDate:DateTime? .DisplayDate:DateTime .DisplayMode:CalendarMode .SelectionMode:CalendarSelectionMode .FirstDayOfWeek:DayOfWeek .IsTodayHighlighted:bool
!SelectedDatesChanged:SelectionChangedEventArgs
Image : FrameworkElement element -- Displays an image.
.Source:ImageSource -- URI of the image to display.
.Stretch:Stretch .StretchDirection:StretchDirection
!ImageFailed:ExceptionRoutedEventArgs
MediaElement : FrameworkElement element -- Plays audio and video.
.Source:Uri .LoadedBehavior:MediaState .UnloadedBehavior:MediaState .Stretch:Stretch .StretchDirection:StretchDirection .Volume:double .IsMuted:bool .ScrubbingEnabled:bool
!MediaOpened:RoutedEventArgs !MediaEnded:RoutedEventArgs !MediaFailed:ExceptionRoutedEventArgs
Popup : FrameworkElement element cp=Child cs=single -- Floating content window over the application.
.IsOpen:bool .Placement:PlacementMode .PlacementTarget:UIElement .PlacementRectangle:Rect .StaysOpen:bool .AllowsTransparency:bool .PopupAnimation:PopupAnimation .HorizontalOffset:double .VerticalOffset:double .Child:UIElement
!Opened:EventArgs !Closed:EventArgs
ToolTip : ContentControl control -- Pop-up that shows information about an element.
.IsOpen:bool .Placement:PlacementMode .PlacementTarget:UIElement .HasDropShadow:bool .StaysOpen:bool .HorizontalOffset:double .VerticalOffset:double
ToolTipService : - other abs -- Attached properties that control tooltip behaviour.
^ToolTip:object ^InitialShowDelay:int ^ShowDuration:int ^BetweenShowDelay:int ^IsEnabled:bool ^Placement:PlacementMode ^HasDropShadow:bool ^ShowOnDisabled:bool ^PlacementTarget:UIElement ^HorizontalOffset:double ^VerticalOffset:double
ContextMenuService : - other abs
^IsEnabled:bool ^Placement:PlacementMode ^ShowOnDisabled:bool ^HasDropShadow:bool ^HorizontalOffset:double ^VerticalOffset:double
Validation : - other abs -- Attached properties for data validation.
^ErrorTemplate:ControlTemplate ^HasError:bool ^Errors:object ^ValidationAdornerSite:DependencyObject
KeyboardNavigation : - other abs
^TabNavigation:KeyboardNavigationMode ^ControlTabNavigation:KeyboardNavigationMode ^DirectionalNavigation:KeyboardNavigationMode ^IsTabStop:bool ^TabIndex:int ^AcceptsReturn:bool
FocusManager : - other abs
^FocusedElement:IInputElement ^IsFocusScope:bool
AutomationProperties : - other abs
^Name:string ^AutomationId:string ^HelpText:string ^LabeledBy:UIElement ^ItemStatus:string
RenderOptions : - other abs
^BitmapScalingMode:BitmapScalingMode ^EdgeMode:EdgeMode
TextOptions : - other abs
^TextFormattingMode:TextFormattingMode ^TextRenderingMode:TextRenderingMode
SpellCheck : - other abs
^IsEnabled:bool
Mouse : - other abs
^OverrideCursor:Cursor
`;
