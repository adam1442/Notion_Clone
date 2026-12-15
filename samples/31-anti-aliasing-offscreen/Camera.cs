using OpenTK.Mathematics;

namespace LearnOpenGL.AntiAliasingOffscreenLesson;

// Defines possible movement options without depending on a window-system-specific input API.
public enum CameraMovement
{
    Forward,
    Backward,
    Left,
    Right,
}

/// <summary>
/// C# port of LearnOpenGL's camera.h. WPF translates its input events into these methods.
/// </summary>
public sealed class Camera
{
    private const float DefaultYaw = -90.0f;
    private const float DefaultPitch = 0.0f;
    private const float DefaultSpeed = 2.5f;
    private const float DefaultSensitivity = 0.1f;
    private const float DefaultZoom = 45.0f;

    public Vector3 Position { get; set; }
    public Vector3 Front { get; private set; } = -Vector3.UnitZ;
    public Vector3 Up { get; private set; }
    public Vector3 Right { get; private set; }
    public Vector3 WorldUp { get; set; }

    public float Yaw { get; private set; }
    public float Pitch { get; private set; }

    public float MovementSpeed { get; set; } = DefaultSpeed;
    public float MouseSensitivity { get; set; } = DefaultSensitivity;

    // C# 14's field keyword keeps the original zoom invariant in one place.
    public float Zoom
    {
        get;
        private set => field = MathHelper.Clamp(value, 1.0f, 45.0f);
    } = DefaultZoom;

    public Camera(Vector3 position, Vector3? up = null, float yaw = DefaultYaw, float pitch = DefaultPitch)
    {
        Position = position;
        WorldUp = up ?? Vector3.UnitY;
        Yaw = yaw;
        Pitch = pitch;
        UpdateCameraVectors();
    }

    public Camera(float posX, float posY, float posZ,
        float upX, float upY, float upZ, float yaw = DefaultYaw, float pitch = DefaultPitch)
        : this(new Vector3(posX, posY, posZ), new Vector3(upX, upY, upZ), yaw, pitch)
    {
    }

    public Matrix4 GetViewMatrix() => Matrix4.LookAt(Position, Position + Front, Up);

    public void ProcessKeyboard(CameraMovement direction, float deltaTime)
    {
        float velocity = MovementSpeed * deltaTime;
        switch (direction)
        {
            case CameraMovement.Forward:
                Position += Front * velocity;
                break;
            case CameraMovement.Backward:
                Position -= Front * velocity;
                break;
            case CameraMovement.Left:
                Position -= Right * velocity;
                break;
            case CameraMovement.Right:
                Position += Right * velocity;
                break;
        }
    }

    public void ProcessMouseMovement(float xoffset, float yoffset, bool constrainPitch = true)
    {
        xoffset *= MouseSensitivity;
        yoffset *= MouseSensitivity;

        Yaw += xoffset;
        Pitch += yoffset;

        if (constrainPitch)
            Pitch = MathHelper.Clamp(Pitch, -89.0f, 89.0f);

        UpdateCameraVectors();
    }

    public void ProcessMouseScroll(float yoffset) => Zoom -= yoffset;

    private void UpdateCameraVectors()
    {
        float yaw = MathHelper.DegreesToRadians(Yaw);
        float pitch = MathHelper.DegreesToRadians(Pitch);
        Vector3 front = new(
            MathF.Cos(yaw) * MathF.Cos(pitch),
            MathF.Sin(pitch),
            MathF.Sin(yaw) * MathF.Cos(pitch));

        Front = Vector3.Normalize(front);
        Right = Vector3.Normalize(Vector3.Cross(Front, WorldUp));
        Up = Vector3.Normalize(Vector3.Cross(Right, Front));
    }
}
