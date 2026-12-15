using System.Diagnostics;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using OpenTK.Graphics.OpenGL4;

namespace LearnOpenGL.DebuggingLesson;

/// <summary>glGetError helper and OpenGL 4.3 debug output (the two tools of the lesson).</summary>
public static class GlDebug
{
    /// <summary>Raised for every line of output; the window shows it in a TextBox (a WPF app has no console).</summary>
    public static event Action<string>? Output;

    private static void Log(string line)
    {
        Debug.WriteLine(line); // visible in the Visual Studio "Output" window
        Output?.Invoke(line);
    }

    // [CallerFilePath] / [CallerLineNumber] are filled in by the compiler: the C# equivalent of the __FILE__ / __LINE__ macros.
    public static ErrorCode CheckError([CallerFilePath] string file = "", [CallerLineNumber] int line = 0)
    {
        ErrorCode errorCode;
        while ((errorCode = GL.GetError()) != ErrorCode.NoError)
        {
            string error = errorCode switch
            {
                ErrorCode.InvalidEnum => "INVALID_ENUM",
                ErrorCode.InvalidValue => "INVALID_VALUE",
                ErrorCode.InvalidOperation => "INVALID_OPERATION",
                (ErrorCode)1283 => "STACK_OVERFLOW",   // GL_STACK_OVERFLOW (not in the core-profile enum of OpenTK)
                (ErrorCode)1284 => "STACK_UNDERFLOW", // GL_STACK_UNDERFLOW
                ErrorCode.OutOfMemory => "OUT_OF_MEMORY",
                ErrorCode.InvalidFramebufferOperation => "INVALID_FRAMEBUFFER_OPERATION",
                _ => errorCode.ToString(),
            };
            Log($"{error} | {file} ({line})");
        }
        return errorCode;
    }

    // The delegate must stay referenced for as long as OpenGL may call it, otherwise the GC can collect it.
    private static readonly DebugProc Callback = DebugOutput;

    public static void Enable()
    {
        // enable OpenGL debug context if context allows for debug context
        GL.GetInteger(GetPName.ContextFlags, out int flags);
        if ((flags & (int)ContextFlagMask.ContextFlagDebugBit) != 0)
        {
            GL.Enable(EnableCap.DebugOutput);
            GL.Enable(EnableCap.DebugOutputSynchronous); // makes sure errors are displayed synchronously
            GL.DebugMessageCallback(Callback, IntPtr.Zero);
            GL.DebugMessageControl(DebugSourceControl.DontCare, DebugTypeControl.DontCare, DebugSeverityControl.DontCare, 0, (int[]?)null, true);
        }
        else
        {
            Log("No debug context: debug output is not available (a debug context needs OpenGL 4.3 and ContextFlags.Debug).");
        }
    }

    private static void DebugOutput(DebugSource source, DebugType type, int id, DebugSeverity severity,
                                    int length, IntPtr message, IntPtr userParam)
    {
        // ignore non-significant error/warning codes
        if (id is 131169 or 131185 or 131218 or 131204) return;

        string text = Marshal.PtrToStringAnsi(message, length) ?? string.Empty;
        string sourceName = source switch
        {
            DebugSource.DebugSourceApi => "API",
            DebugSource.DebugSourceWindowSystem => "Window System",
            DebugSource.DebugSourceShaderCompiler => "Shader Compiler",
            DebugSource.DebugSourceThirdParty => "Third Party",
            DebugSource.DebugSourceApplication => "Application",
            DebugSource.DebugSourceOther => "Other",
            _ => source.ToString(),
        };
        string typeName = type switch
        {
            DebugType.DebugTypeError => "Error",
            DebugType.DebugTypeDeprecatedBehavior => "Deprecated Behaviour",
            DebugType.DebugTypeUndefinedBehavior => "Undefined Behaviour",
            DebugType.DebugTypePortability => "Portability",
            DebugType.DebugTypePerformance => "Performance",
            DebugType.DebugTypeMarker => "Marker",
            DebugType.DebugTypePushGroup => "Push Group",
            DebugType.DebugTypePopGroup => "Pop Group",
            DebugType.DebugTypeOther => "Other",
            _ => type.ToString(),
        };
        string severityName = severity switch
        {
            DebugSeverity.DebugSeverityHigh => "high",
            DebugSeverity.DebugSeverityMedium => "medium",
            DebugSeverity.DebugSeverityLow => "low",
            DebugSeverity.DebugSeverityNotification => "notification",
            _ => severity.ToString(),
        };

        Log("---------------");
        Log($"Debug message ({id}): {text}");
        Log($"Source: {sourceName}");
        Log($"Type: {typeName}");
        Log($"Severity: {severityName}");
        Log(string.Empty);
    }
}
