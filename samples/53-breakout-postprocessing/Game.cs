using System.IO;
using OpenTK.Mathematics;

namespace LearnOpenGL.BreakoutPostprocessingLesson;

// typedef std::tuple<bool, Direction, glm::vec2> Collision;  (a C# 12 alias for a tuple type)
using Collision = (bool Hit, Direction Dir, OpenTK.Mathematics.Vector2 Difference);

/// <summary>Represents the current state of the game.</summary>
public enum GameState
{
    Active, // GAME_ACTIVE
    Menu,   // GAME_MENU
    Win,    // GAME_WIN
}

/// <summary>Direction of a collision (the order matters: it is the index into the compass of VectorDirection).</summary>
public enum Direction
{
    Up,
    Right,
    Down,
    Left,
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
    private ParticleGenerator _particles = null!;
    private PostProcessor _effects = null!;
    private float _shakeTime;
    private float _time; // accumulated time for the postprocessing shader (replaces glfwGetTime)

    /// <summary>The framebuffer of the GLWpfControl (set by the window every frame; the "screen" is not framebuffer 0).</summary>
    public int ScreenFramebuffer { get; set; }

    private static string AssetPath(string folder, string file) => Path.Combine(AppContext.BaseDirectory, folder, file);

    /// <summary>Initialize game state (load all shaders/textures/levels).</summary>
    public void Init(int framebufferWidth, int framebufferHeight)
    {
        // load shaders
        ResourceManager.LoadShader(AssetPath("shaders", "sprite.vs"), AssetPath("shaders", "sprite.fs"), null, "sprite");
        ResourceManager.LoadShader(AssetPath("shaders", "particle.vs"), AssetPath("shaders", "particle.fs"), null, "particle");
        ResourceManager.LoadShader(AssetPath("shaders", "post_processing.vs"), AssetPath("shaders", "post_processing.fs"), null, "postprocessing");
        // configure shaders
        Matrix4 projection = Matrix4.CreateOrthographicOffCenter(0.0f, Width, Height, 0.0f, -1.0f, 1.0f);
        ResourceManager.GetShader("sprite").Use();
        ResourceManager.GetShader("sprite").SetInt("image", 0);
        ResourceManager.GetShader("sprite").SetMatrix4("projection", projection);
        ResourceManager.GetShader("particle").Use();
        ResourceManager.GetShader("particle").SetInt("sprite", 0);
        ResourceManager.GetShader("particle").SetMatrix4("projection", projection);
        // set render-specific controls
        _renderer = new SpriteRenderer(ResourceManager.GetShader("sprite"));
        // load textures
        ResourceManager.LoadTexture(AssetPath("textures", "background.jpg"), false, "background");
        ResourceManager.LoadTexture(AssetPath("textures", "awesomeface.png"), true, "face");
        ResourceManager.LoadTexture(AssetPath("textures", "block.png"), false, "block");
        ResourceManager.LoadTexture(AssetPath("textures", "block_solid.png"), false, "block_solid");
        ResourceManager.LoadTexture(AssetPath("textures", "paddle.png"), true, "paddle");
        ResourceManager.LoadTexture(AssetPath("textures", "particle.png"), true, "particle");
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
        _effects = new PostProcessor(ResourceManager.GetShader("postprocessing"), framebufferWidth, framebufferHeight);
        _particles = new ParticleGenerator(
            ResourceManager.GetShader("particle"),
            ResourceManager.GetTexture("particle"),
            500
        );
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
        _time += dt;
        // update objects
        _ball.Move(dt, Width);
        // check for collisions
        DoCollisions();
        // update particles
        _particles.Update(dt, _ball, 2, new Vector2(_ball.Radius / 2.0f));
        if (_ball.Position.Y >= Height) // did ball reach bottom edge?
        {
            ResetLevel();
            ResetPlayer();
        }

        if (_shakeTime > 0.0f)
        {
            _shakeTime -= dt;
            if (_shakeTime <= 0.0f)
                _effects.Shake = false;
        }
    }

    public void Render()
    {
        if (State == GameState.Active)
        {
            _effects.ScreenFramebuffer = ScreenFramebuffer;
            _effects.BeginRender();
                // draw background
                _renderer.DrawSprite(ResourceManager.GetTexture("background"),
                    new Vector2(0.0f, 0.0f), new Vector2(Width, Height), 0.0f);
                // draw level
                Levels[Level].Draw(_renderer);
                // draw player
                _player.Draw(_renderer);
                // draw particles
                _particles.Draw();
                // draw ball
                _ball.Draw(_renderer);
            _effects.EndRender();
            _effects.Render(_time);
        }
    }

    private void ResetLevel()
    {
        string[] files = ["one.lvl", "two.lvl", "three.lvl", "four.lvl"];
        Levels[Level].Load(AssetPath("levels", files[Level]), Width, Height / 2);
    }

    private void ResetPlayer()
    {
        // reset player/ball stats
        _player.Size = PlayerSize;
        _player.Position = new Vector2(Width / 2.0f - PlayerSize.X / 2.0f, Height - PlayerSize.Y);
        _ball.Reset(_player.Position + new Vector2(PlayerSize.X / 2.0f - BallRadius, -(BallRadius * 2.0f)), InitialBallVelocity);
    }

    // collision detection and resolution
    private void DoCollisions()
    {
        foreach (GameObject box in Levels[Level].Bricks)
        {
            if (!box.Destroyed)
            {
                Collision collision = CheckCollision(_ball, box);
                if (collision.Hit) // if collision is true
                {
                    // destroy block if not solid
                    if (!box.IsSolid)
                        box.Destroyed = true;
                    else
                    { // if block is solid, enable shake effect
                        _shakeTime = 0.05f;
                        _effects.Shake = true;
                    }
                    // collision resolution
                    Direction dir = collision.Dir;
                    Vector2 diffVector = collision.Difference;
                    if (dir == Direction.Left || dir == Direction.Right) // horizontal collision
                    {
                        _ball.Velocity.X = -_ball.Velocity.X; // reverse horizontal velocity
                        // relocate
                        float penetration = _ball.Radius - MathF.Abs(diffVector.X);
                        if (dir == Direction.Left)
                            _ball.Position.X += penetration; // move ball to right
                        else
                            _ball.Position.X -= penetration; // move ball to left
                    }
                    else // vertical collision
                    {
                        _ball.Velocity.Y = -_ball.Velocity.Y; // reverse vertical velocity
                        // relocate
                        float penetration = _ball.Radius - MathF.Abs(diffVector.Y);
                        if (dir == Direction.Up)
                            _ball.Position.Y -= penetration; // move ball back up
                        else
                            _ball.Position.Y += penetration; // move ball back down
                    }
                }
            }
        }

        // also check collisions for player pad (unless stuck)
        Collision result = CheckCollision(_ball, _player);
        if (!_ball.Stuck && result.Hit)
        {
            // check where it hit the board, and change velocity based on where it hit the board
            float centerBoard = _player.Position.X + _player.Size.X / 2.0f;
            float distance = (_ball.Position.X + _ball.Radius) - centerBoard;
            float percentage = distance / (_player.Size.X / 2.0f);
            // then move accordingly
            float strength = 2.0f;
            Vector2 oldVelocity = _ball.Velocity;
            _ball.Velocity.X = InitialBallVelocity.X * percentage * strength;
            // _ball.Velocity.Y = -_ball.Velocity.Y;
            _ball.Velocity.Y = -1.0f * MathF.Abs(_ball.Velocity.Y); // fix for the "sticky paddle" issue
            _ball.Velocity = _ball.Velocity.Normalized() * oldVelocity.Length;
        }
    }

    // AABB - AABB collision
    private static bool CheckCollision(GameObject one, GameObject two)
    {
        // collision x-axis?
        bool collisionX = one.Position.X + one.Size.X >= two.Position.X &&
            two.Position.X + two.Size.X >= one.Position.X;
        // collision y-axis?
        bool collisionY = one.Position.Y + one.Size.Y >= two.Position.Y &&
            two.Position.Y + two.Size.Y >= one.Position.Y;
        // collision only if on both axes
        return collisionX && collisionY;
    }

    // AABB - Circle collision
    private static Collision CheckCollision(BallObject one, GameObject two)
    {
        // get center point circle first
        Vector2 center = one.Position + new Vector2(one.Radius);
        // calculate AABB info (center, half-extents)
        Vector2 aabbHalfExtents = new(two.Size.X / 2.0f, two.Size.Y / 2.0f);
        Vector2 aabbCenter = new(
            two.Position.X + aabbHalfExtents.X,
            two.Position.Y + aabbHalfExtents.Y
        );
        // get difference vector between both centers
        Vector2 difference = center - aabbCenter;
        Vector2 clamped = Vector2.Clamp(difference, -aabbHalfExtents, aabbHalfExtents);
        // add clamped value to AABB_center and we get the value of box closest to circle
        Vector2 closest = aabbCenter + clamped;
        // retrieve vector between center circle and closest point AABB and check if length <= radius
        difference = closest - center;
        if (difference.Length <= one.Radius)
            return (true, VectorDirection(difference), difference);
        else
            return (false, Direction.Up, Vector2.Zero);
    }

    // calculates which direction a vector is facing (N,E,S or W)
    private static Direction VectorDirection(Vector2 target)
    {
        Vector2[] compass =
        [
            new Vector2(0.0f, 1.0f),  // up
            new Vector2(1.0f, 0.0f),  // right
            new Vector2(0.0f, -1.0f), // down
            new Vector2(-1.0f, 0.0f), // left
        ];
        float max = 0.0f;
        int bestMatch = -1;
        for (int i = 0; i < 4; i++)
        {
            float dotProduct = Vector2.Dot(target.Normalized(), compass[i]);
            if (dotProduct > max)
            {
                max = dotProduct;
                bestMatch = i;
            }
        }
        return (Direction)bestMatch;
    }

    public void Dispose()
    {
        _effects?.Dispose();
        _particles?.Dispose();
        _renderer?.Dispose();
    }
}
