/** Shapes, geometries, brushes, transforms, effects and value-type elements. DSL: see ../dsl.ts */
export const GRAPHICS = String.raw`
Shape : FrameworkElement shape abs -- Base class for shapes drawn with a fill and a stroke.
.Fill:Brush -- Brush that paints the interior.
.Stroke:Brush -- Brush that paints the outline.
.StrokeThickness:double -- Width of the outline.
.StrokeDashArray:string .StrokeDashOffset:double .StrokeDashCap:PenLineCap .StrokeStartLineCap:PenLineCap .StrokeEndLineCap:PenLineCap .StrokeLineJoin:PenLineJoin .StrokeMiterLimit:double .Stretch:Stretch
Rectangle : Shape shape -- Draws a rectangle.
.RadiusX:double .RadiusY:double
Ellipse : Shape shape -- Draws an ellipse.
Line : Shape shape -- Draws a straight line.
.X1:double .Y1:double .X2:double .Y2:double
Path : Shape shape -- Draws a series of connected lines and curves.
.Data:Geometry -- Geometry (or path mini-language string) to draw.
Polygon : Shape shape -- Draws a closed polygon.
.Points:string .FillRule:FillRule
Polyline : Shape shape -- Draws a series of connected straight lines.
.Points:string .FillRule:FillRule
Geometry : Freezable other abs
.Transform:Transform
PathGeometry : Geometry other cp=Figures cs=multiple -- Geometry made of PathFigure objects.
.Figures:PathFigure[] .FillRule:FillRule
PathFigure : DependencyObject other cp=Segments cs=multiple
.StartPoint:Point .IsClosed:bool .IsFilled:bool .Segments:PathSegment[]
PathSegment : Freezable other abs
.IsStroked:bool
LineSegment : PathSegment other
.Point:Point
ArcSegment : PathSegment other
.Point:Point .Size:Size .RotationAngle:double .IsLargeArc:bool .SweepDirection:SweepDirection
BezierSegment : PathSegment other
.Point1:Point .Point2:Point .Point3:Point
QuadraticBezierSegment : PathSegment other
.Point1:Point .Point2:Point
PolyLineSegment : PathSegment other
.Points:string
StreamGeometry : Geometry other cs=text -- Lightweight geometry described by a path mini-language string.
RectangleGeometry : Geometry other
.Rect:Rect .RadiusX:double .RadiusY:double
EllipseGeometry : Geometry other
.Center:Point .RadiusX:double .RadiusY:double
LineGeometry : Geometry other
.StartPoint:Point .EndPoint:Point
GeometryGroup : Geometry other cp=Children cs=multiple
.Children:Geometry[] .FillRule:FillRule
Brush : Freezable brush abs -- Paints an area.
.Opacity:double .Transform:Transform .RelativeTransform:Transform
SolidColorBrush : Brush brush cp=Color cs=text -- Paints with a single color.
.Color:Color
GradientBrush : Brush brush abs cp=GradientStops cs=multiple
.GradientStops:GradientStop[] .SpreadMethod:SpreadMethod .MappingMode:BrushMappingMode .ColorInterpolationMode:ColorInterpolationMode
LinearGradientBrush : GradientBrush brush -- Paints with a linear gradient.
.StartPoint:Point .EndPoint:Point
RadialGradientBrush : GradientBrush brush -- Paints with a radial gradient.
.Center:Point .GradientOrigin:Point .RadiusX:double .RadiusY:double
GradientStop : Freezable other -- Color and offset in a gradient.
.Color:Color .Offset:double
TileBrush : Brush brush abs
.Stretch:Stretch .TileMode:TileMode .AlignmentX:AlignmentX .AlignmentY:AlignmentY .Viewbox:Rect .Viewport:Rect .ViewboxUnits:BrushMappingMode .ViewportUnits:BrushMappingMode
ImageBrush : TileBrush brush -- Paints with an image.
.ImageSource:ImageSource
DrawingBrush : TileBrush brush
.Drawing:Drawing
VisualBrush : TileBrush brush
.Visual:Visual
Transform : Freezable transform abs
RotateTransform : Transform transform -- Rotates by an angle in degrees.
.Angle:double .CenterX:double .CenterY:double
ScaleTransform : Transform transform
.ScaleX:double .ScaleY:double .CenterX:double .CenterY:double
TranslateTransform : Transform transform
.X:double .Y:double
SkewTransform : Transform transform
.AngleX:double .AngleY:double .CenterX:double .CenterY:double
MatrixTransform : Transform transform
.Matrix:Matrix
TransformGroup : Transform transform cp=Children cs=multiple
.Children:Transform[]
Effect : Freezable other abs
DropShadowEffect : Effect other -- Drop shadow behind a visual.
.Color:Color .BlurRadius:double .ShadowDepth:double .Direction:double .Opacity:double .RenderingBias:string=Performance|Quality
BlurEffect : Effect other -- Blur effect.
.Radius:double .KernelType:string=Box|Gaussian .RenderingBias:string=Performance|Quality
Drawing : Freezable other abs
Color : - resource cs=text -- Color value (#AARRGGBB, #RRGGBB or a name).
Thickness : - resource cs=text -- Edge thickness (left, top, right, bottom).
CornerRadius : - resource cs=text
GridLength : - resource cs=text
FontFamily : - resource cs=text
Point : - resource cs=text
Size : - resource cs=text
Rect : - resource cs=text
Duration : - resource cs=text
KeyTime : - resource cs=text
`;
