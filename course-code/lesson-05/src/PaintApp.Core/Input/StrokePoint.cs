using System.Numerics;

namespace PaintApp.Core.Input;

/// <summary>A sample of the pointer: canvas position and pressure in 0..1 (mouse = 1).</summary>
public readonly record struct StrokePoint(Vector2 Position, float Pressure = 1f);
