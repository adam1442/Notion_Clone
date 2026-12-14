namespace PaintApp.Core.Input;

/// <summary>Exponential moving average to tame noisy pressure sensors.</summary>
public sealed class PressureSmoother(float alpha = 0.5f)
{
    private float _value;
    private bool _hasValue;

    public void Reset() => _hasValue = false;

    public float Smooth(float raw)
    {
        raw = Math.Clamp(raw, 0f, 1f);
        if (!_hasValue)
        {
            _value = raw; // the first sample passes through unchanged
            _hasValue = true;
        }
        else
        {
            _value += alpha * (raw - _value);
        }
        return _value;
    }
}
