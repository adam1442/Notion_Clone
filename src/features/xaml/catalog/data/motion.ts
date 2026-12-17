/** Animation, easing and input bindings. DSL: see ../dsl.ts */
export const MOTION = String.raw`
Timeline : Freezable animation abs -- Segment of time.
.BeginTime:TimeSpan .Duration:Duration .SpeedRatio:double .AutoReverse:bool .RepeatBehavior:RepeatBehavior .FillBehavior:FillBehavior .AccelerationRatio:double .DecelerationRatio:double
TimelineGroup : Timeline animation abs cp=Children cs=multiple
.Children:Timeline[]
ParallelTimeline : TimelineGroup animation
Storyboard : ParallelTimeline animation -- Container timeline that provides targeting information for child animations.
^TargetName:string -- Name of the element the animation targets.
^TargetProperty:PropertyPath -- Property the animation targets, e.g. Opacity or (UIElement.RenderTransform).(ScaleTransform.ScaleX).
^Target:DependencyObject
AnimationTimeline : Timeline animation abs
DoubleAnimation : AnimationTimeline animation -- Animates a double value.
.From:double .To:double .By:double .EasingFunction:IEasingFunction .IsAdditive:bool .IsCumulative:bool
ColorAnimation : AnimationTimeline animation -- Animates a Color value.
.From:Color .To:Color .By:Color .EasingFunction:IEasingFunction
ThicknessAnimation : AnimationTimeline animation
.From:Thickness .To:Thickness .By:Thickness .EasingFunction:IEasingFunction
PointAnimation : AnimationTimeline animation
.From:Point .To:Point .By:Point .EasingFunction:IEasingFunction
DoubleAnimationUsingKeyFrames : AnimationTimeline animation cp=KeyFrames cs=multiple
.KeyFrames:DoubleKeyFrame[]
ColorAnimationUsingKeyFrames : AnimationTimeline animation cp=KeyFrames cs=multiple
.KeyFrames:ColorKeyFrame[]
ObjectAnimationUsingKeyFrames : AnimationTimeline animation cp=KeyFrames cs=multiple
.KeyFrames:ObjectKeyFrame[]
ThicknessAnimationUsingKeyFrames : AnimationTimeline animation cp=KeyFrames cs=multiple
.KeyFrames:ThicknessKeyFrame[]
DoubleKeyFrame : Freezable animation abs
.KeyTime:KeyTime .Value:double
LinearDoubleKeyFrame : DoubleKeyFrame animation
DiscreteDoubleKeyFrame : DoubleKeyFrame animation
SplineDoubleKeyFrame : DoubleKeyFrame animation
.KeySpline:string
EasingDoubleKeyFrame : DoubleKeyFrame animation
.EasingFunction:IEasingFunction
ColorKeyFrame : Freezable animation abs
.KeyTime:KeyTime .Value:Color
LinearColorKeyFrame : ColorKeyFrame animation
DiscreteColorKeyFrame : ColorKeyFrame animation
SplineColorKeyFrame : ColorKeyFrame animation
.KeySpline:string
EasingColorKeyFrame : ColorKeyFrame animation
.EasingFunction:IEasingFunction
ObjectKeyFrame : Freezable animation abs
.KeyTime:KeyTime .Value:object
DiscreteObjectKeyFrame : ObjectKeyFrame animation
ThicknessKeyFrame : Freezable animation abs
.KeyTime:KeyTime .Value:Thickness
LinearThicknessKeyFrame : ThicknessKeyFrame animation
DiscreteThicknessKeyFrame : ThicknessKeyFrame animation
SplineThicknessKeyFrame : ThicknessKeyFrame animation
.KeySpline:string
EasingFunctionBase : Freezable animation abs
.EasingMode:EasingMode
CubicEase : EasingFunctionBase animation
QuadraticEase : EasingFunctionBase animation
QuarticEase : EasingFunctionBase animation
QuinticEase : EasingFunctionBase animation
SineEase : EasingFunctionBase animation
CircleEase : EasingFunctionBase animation
ExponentialEase : EasingFunctionBase animation
.Exponent:double
PowerEase : EasingFunctionBase animation
.Power:double
BackEase : EasingFunctionBase animation
.Amplitude:double
ElasticEase : EasingFunctionBase animation
.Oscillations:int .Springiness:double
BounceEase : EasingFunctionBase animation
.Bounces:int .Bounciness:double
InputBinding : Freezable other abs
.Command:ICommand .CommandParameter:object .CommandTarget:IInputElement .Gesture:string
KeyBinding : InputBinding other -- Binds a key gesture to a command.
.Key:Key .Modifiers:ModifierKeys
MouseBinding : InputBinding other -- Binds a mouse gesture to a command.
.MouseAction:MouseAction
CommandBinding : - other -- Binds a command to its handlers.
.Command:ICommand
!Executed:ExecutedRoutedEventArgs !CanExecute:CanExecuteRoutedEventArgs !PreviewExecuted:ExecutedRoutedEventArgs !PreviewCanExecute:CanExecuteRoutedEventArgs
`;
