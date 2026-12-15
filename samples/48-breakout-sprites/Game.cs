using System.IO;
using OpenTK.Mathematics;

namespace LearnOpenGL.BreakoutSpritesLesson;

/// <summary>Represents the current state of the game.</summary>
public enum GameState
{
    Active, // GAME_ACTIVE
    Menu,   // GAME_MENU
    Win,    // GAME_WIN
}

/// <summary>
/// Game holds all game-related state and functionality.
/// Combines all game-related data into a single class for easy access to each of the components and manageability.
/// </summary>
public sealed class Game(int width, int height) : IDisposable
{
    // game state
    public GameState State { get; set; } = GameState.Active;
    public bool[] Keys { get; } = new bool[1024];
    public int Width { get; } = width;
    public int Height { get; } = height;

    // Game-related State data
    private SpriteRenderer _renderer = null!;

    /// <summary>Initialize game state (load all shaders/textures/levels).</summary>
    public void Init()
    {
        // load shaders
        string shaderDir = Path.Combine(AppContext.BaseDirectory, "shaders");
        ResourceManager.LoadShader(Path.Combine(shaderDir, "sprite.vs"), Path.Combine(shaderDir, "sprite.fs"), null, "sprite");
        // configure shaders
        Matrix4 projection = Matrix4.CreateOrthographicOffCenter(0.0f, Width, Height, 0.0f, -1.0f, 1.0f);
        ResourceManager.GetShader("sprite").Use();
        ResourceManager.GetShader("sprite").SetInt("image", 0);
        ResourceManager.GetShader("sprite").SetMatrix4("projection", projection);
        // set render-specific controls
        _renderer = new SpriteRenderer(ResourceManager.GetShader("sprite"));
        // load textures
        ResourceManager.LoadTexture(Path.Combine(AppContext.BaseDirectory, "textures", "awesomeface.png"), true, "face");
    }

    // game loop
    public void ProcessInput(float dt)
    {
    }

    public void Update(float dt)
    {
    }

    public void Render()
    {
        _renderer.DrawSprite(ResourceManager.GetTexture("face"),
            new Vector2(200.0f, 200.0f), new Vector2(300.0f, 400.0f), 45.0f, new Vector3(0.0f, 1.0f, 0.0f));
    }

    public void Dispose() => _renderer?.Dispose();
}
