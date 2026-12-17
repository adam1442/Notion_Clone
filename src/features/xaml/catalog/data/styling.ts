/** Resources, styles, triggers, templates, visual states, data objects. DSL: see ../dsl.ts */
export const STYLING = String.raw`
ResourceDictionary : - resource -- Container of resources, addressed by x:Key.
.Source:Uri -- URI of a ResourceDictionary file to load.
.MergedDictionaries:ResourceDictionary[] -- Dictionaries merged into this one.
SetterBase : - other abs
Setter : SetterBase other -- Sets a property to a value inside a Style or trigger.
.Property:string -- Dependency property to set (e.g. Background or Grid.Row).
.Value:object -- Value to apply.
.TargetName:string -- Name of the element inside a template to set the property on.
TriggerBase : - other abs
.EnterActions:TriggerAction[] .ExitActions:TriggerAction[]
Trigger : TriggerBase other cp=Setters cs=multiple -- Applies setters when a property has a given value.
.Property:string .Value:object .SourceName:string .Setters:SetterBase[]
DataTrigger : TriggerBase other cp=Setters cs=multiple -- Applies setters when a bound value matches.
.Binding:BindingBase .Value:object .Setters:SetterBase[]
MultiTrigger : TriggerBase other cp=Setters cs=multiple
.Conditions:Condition[] .Setters:SetterBase[]
MultiDataTrigger : TriggerBase other cp=Setters cs=multiple
.Conditions:Condition[] .Setters:SetterBase[]
Condition : - other
.Property:string .Value:object .Binding:BindingBase .SourceName:string
EventTrigger : TriggerBase other cp=Actions cs=multiple -- Runs actions when a routed event is raised.
.RoutedEvent:string .SourceName:string .Actions:TriggerAction[]
TriggerAction : - other abs
BeginStoryboard : TriggerAction other cp=Storyboard cs=single -- Trigger action that starts a Storyboard.
.Storyboard:Storyboard .Name:string .HandoffBehavior:HandoffBehavior
StopStoryboard : TriggerAction other
.BeginStoryboardName:string
PauseStoryboard : TriggerAction other
.BeginStoryboardName:string
ResumeStoryboard : TriggerAction other
.BeginStoryboardName:string
RemoveStoryboard : TriggerAction other
.BeginStoryboardName:string
Style : - resource cp=Setters cs=multiple -- Shares property values, resources and triggers across elements.
.TargetType:Type -- Type of element the style applies to.
.BasedOn:Style -- Style this style inherits from.
.Setters:SetterBase[] .Triggers:TriggerBase[] .Resources:ResourceDictionary
FrameworkTemplate : - template abs
.Resources:ResourceDictionary
ControlTemplate : FrameworkTemplate template cp=VisualTree cs=single -- Defines the visual structure of a control.
.TargetType:Type .Triggers:TriggerBase[] .VisualTree:FrameworkElement
DataTemplate : FrameworkTemplate template cp=VisualTree cs=single -- Defines how a data object is presented.
.DataType:object .Triggers:TriggerBase[] .VisualTree:FrameworkElement
HierarchicalDataTemplate : DataTemplate template -- Data template for hierarchical data (tree views).
.ItemsSource:BindingBase .ItemTemplate:DataTemplate .ItemContainerStyle:Style .ItemStringFormat:string
ItemsPanelTemplate : FrameworkTemplate template cp=VisualTree cs=single -- Panel used to lay out the items of an ItemsControl.
.VisualTree:Panel
ContentPresenter : FrameworkElement element -- Displays the content of a ContentControl inside its template.
.Content:object .ContentSource:string .ContentTemplate:DataTemplate .RecognizesAccessKey:bool .ContentStringFormat:string
ItemsPresenter : FrameworkElement element -- Marks where the items panel appears in an ItemsControl template.
AdornerDecorator : Decorator element
GroupStyle : - other
.HeaderTemplate:DataTemplate .ContainerStyle:Style .Panel:ItemsPanelTemplate
VisualStateManager : - other abs -- Manages visual states of controls.
^VisualStateGroups:VisualStateGroup[] ^CustomVisualStateManager:VisualStateManager
VisualStateGroup : DependencyObject other cp=States cs=multiple
.Name:string .States:VisualState[] .Transitions:VisualTransition[]
VisualState : DependencyObject other cp=Storyboard cs=single
.Name:string .Storyboard:Storyboard
VisualTransition : DependencyObject other cp=Storyboard cs=single
.From:string .To:string .GeneratedDuration:Duration .Storyboard:Storyboard
BindingBase : - other abs
.FallbackValue:object .TargetNullValue:object .StringFormat:string .BindingGroupName:string .Delay:int
Binding : BindingBase ext pos=Path -- Data binding between a target property and a source.
.Path:PropertyPath -- Path to the source property.
.Mode:BindingMode -- Direction of the data flow.
.Source:object -- Source object (instead of the DataContext).
.ElementName:string -- Name of the source element.
.RelativeSource:RelativeSource -- Source located relative to the target.
.Converter:IValueConverter -- Converts values between source and target.
.ConverterParameter:object .ConverterCulture:string .UpdateSourceTrigger:UpdateSourceTrigger .IsAsync:bool .XPath:string
.NotifyOnSourceUpdated:bool .NotifyOnTargetUpdated:bool .NotifyOnValidationError:bool .ValidatesOnDataErrors:bool .ValidatesOnExceptions:bool .ValidatesOnNotifyDataErrors:bool .BindsDirectlyToSource:bool
MultiBinding : BindingBase ext cp=Bindings cs=multiple -- Binds a target property to several sources.
.Bindings:BindingBase[] .Converter:IMultiValueConverter .ConverterParameter:object .Mode:BindingMode .UpdateSourceTrigger:UpdateSourceTrigger .NotifyOnSourceUpdated:bool .NotifyOnTargetUpdated:bool
PriorityBinding : BindingBase other cp=Bindings cs=multiple
.Bindings:BindingBase[]
StaticResource : - ext pos=ResourceKey -- References a resource once, at load time.
.ResourceKey:object
DynamicResource : - ext pos=ResourceKey -- References a resource and tracks changes at run time.
.ResourceKey:object
TemplateBinding : - ext pos=Property -- Binds a template property to a property of the templated parent.
.Property:string .Converter:IValueConverter .ConverterParameter:object
RelativeSource : - ext pos=Mode -- Describes a binding source relative to the binding target.
.Mode:RelativeSourceMode .AncestorType:Type .AncestorLevel:int
CollectionViewSource : DependencyObject resource -- Proxy for a CollectionView: sorting, grouping, filtering.
.Source:object .SortDescriptions:SortDescription[] .GroupDescriptions:PropertyGroupDescription[] .IsLiveSortingRequested:bool
!Filter:FilterEventArgs
SortDescription : - other
.PropertyName:string .Direction:ListSortDirection
PropertyGroupDescription : - other
.PropertyName:string .Converter:IValueConverter .StringComparison:string
ObjectDataProvider : - resource -- Creates an object or calls a method as a binding source.
.ObjectType:Type .MethodName:string .ObjectInstance:object .ConstructorParameters:object[] .MethodParameters:object[] .IsAsynchronous:bool
XmlDataProvider : - resource cs=text -- XML data source.
.Source:Uri .XPath:string
`;
