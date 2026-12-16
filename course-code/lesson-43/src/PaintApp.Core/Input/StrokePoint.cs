using System.Numerics;

namespace PaintApp.Core.Input;

/// <summary>
/// A sample of the pointer: canvas position, pressure in 0..1 (mouse = 1),
/// tilt in 0..1 (0 = pen perpendicular to the tablet, 1 = lying flat), barrel rotation in radians,
/// and the airbrush finger wheel in 0..1 (lesson 43; a device that does not report it gives 1 = "full effect", like the pressure of a mouse).
/// </summary>
public readonly record struct StrokePoint(Vector2 Position, float Pressure = 1f, float Tilt = 0f, float Rotation = 0f, float Wheel = 1f);
