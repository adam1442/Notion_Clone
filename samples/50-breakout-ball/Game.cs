using System.IO;
using OpenTK.Mathematics;

namespace LearnOpenGL.BreakoutBallLesson;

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
    // Initial size of the player paddle
    private static readonly Vector2 PlayerSize = new(100.0f, 20.0f);
    // Initial velocity of the player paddle
    private const float PlayerVelocity = 500.0f;
    // Initial velocity of the Ball
    private static readonly Vector2 InitialBallVelocity = new(100.0f, -350.0f);
    // Radius of the ball object
    private const float BallRadius = 12.5f;

    // game state
    public GameState State { get; set; } = GameState.Active;
    public bool[] Keys { get; } = new bool[1024];
    public int Width { get; } = width;
    public int Height { get; } = height;
    public List<GameLevel> Levels { get; } = [];
    public int Level { get; set; }

    // Game-related State data
    private SpriteRenderer _renderer = null!;
    private GameObject _player = null!;
    private BallObject _ball = null!;

    private static string AssetPath(string folder, string file) => Path.Combine(AppContext.BaseDirectory, folder, file);

    /// <summary>Initialize game state (load all shaders/textures/levels).</summary>
    public void Init()
    {
        // load shaders
        ResourceManager.LoadShader(AssetPath("shaders", "sprite.vs"), AssetPath("shaders", "sprite.fs"), null, "sprite");
        // configure shaders
        Matrix4 projection = Matrix4.CreateOrthographicOffCenter(0.0f, Width, Height, 0.0f, -1.0f, 1.0f);
        ResourceManager.GetShader("sprite").Use();
        ResourceManager.GetShader("sprite").SetInt("image", 0);
        ResourceManager.GetShader("sprite").SetMatrix4("projection", projection);
        // set render-specific controls
        _renderer = new SpriteRenderer(ResourceManager.GetShader("sprite"));
        // load textures
        ResourceManager.LoadTexture(AssetPath("textures", "background.jpg"), false, "background");
        ResourceManager.LoadTexture(AssetPath("textures", "awesomeface.png"), true, "face");
        ResourceManager.LoadTexture(AssetPath("textures", "block.png"), false, "block");
        ResourceManager.LoadTexture(AssetPath("textures", "block_solid.png"), false, "block_solid");
        ResourceManager.LoadTexture(AssetPath("textures", "paddle.png"), true, "paddle");
        // load levels
        GameLevel one = new(); one.Load(AssetPath("levels", "one.lvl"), Width, Height / 2);
        GameLevel two = new(); two.Load(AssetPath("levels", "two.lvl"), Width, Height / 2);
        GameLevel three = new(); three.Load(AssetPath("levels", "three.lvl"), Width, Height / 2);
        GameLevel four = new(); four.Load(AssetPath("levels", "four.lvl"), Width, Height / 2);
        Levels.Add(one);
        Levels.Add(two);
        Levels.Add(three);
        Levels.Add(four);
        Level = 0;
        // configure game objects
        Vector2 playerPos = new(Width / 2.0f - PlayerSize.X / 2.0f, Height - PlayerSize.Y);
        _player = new GameObject(playerPos, PlayerSize, ResourceManager.GetTexture("paddle"));
        Vector2 ballPos = playerPos + new Vector2(PlayerSize.X / 2.0f - BallRadius, -BallRadius * 2.0f);
        _ball = new BallObject(ballPos, BallRadius, InitialBallVelocity, ResourceManager.GetTexture("face"));
    }

    // game loop
    public void ProcessInput(float dt)
    {
        if (State == GameState.Active)
        {
            float velocity = PlayerVelocity * dt;
            // move playerboard (WPF Key values index the Keys array)
            if (Keys[(int)System.Windows.Input.Key.A])
            {
                if (_player.Position.X >= 0.0f)
                {
                    _player.Position.X -= velocity;
                    if (_ball.Stuck)
                        _ball.Position.X -= velocity;
                }
            }
            if (Keys[(int)System.Windows.Input.Key.D])
            {
                if (_player.Position.X <= Width - _player.Size.X)
                {
                    _player.Position.X += velocity;
                    if (_ball.Stuck)
                        _ball.Position.X += velocity;
                }
            }
            if (Keys[(int)System.Windows.Input.Key.Space])
                _ball.Stuck = false;
        }
    }

    public void Update(float dt)
    {
        // update objects
        _ball.Move(dt, Width);
    }

    public void Render()
    {
        if (State == GameState.Active)
        {
            // draw background
            _renderer.DrawSprite(ResourceManager.GetTexture("background"),
                new Vector2(0.0f, 0.0f), new Vector2(Width, Height), 0.0f);
            // draw level
            Levels[Level].Draw(_renderer);
            // draw player
            _player.Draw(_renderer);
            _ball.Draw(_renderer);
        }
    }

    public void Dispose() => _renderer?.Dispose();
}
