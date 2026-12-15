namespace LearnOpenGL.BreakoutSetupLesson;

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
public class Game(int width, int height)
{
    // game state
    public GameState State { get; set; } = GameState.Active;
    public bool[] Keys { get; } = new bool[1024];
    public int Width { get; } = width;
    public int Height { get; } = height;

    /// <summary>Initialize game state (load all shaders/textures/levels).</summary>
    public void Init()
    {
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
    }
}
