using System.Numerics;

namespace PaintApp.Core.Input;

/// <summary>
/// A sample of the pointer: canvas position, pressure in 0..1 (mouse = 1),
/// tilt in 0..1 (0 = pen perpendicular to the tablet, 1 = lying flat) and barrel rotation in radians.
/// </summary>
public readonly record struct StrokePoint(Vector2 Position, float Pressure = 1f, float Tilt = 0f, float Rotation = 0f);
