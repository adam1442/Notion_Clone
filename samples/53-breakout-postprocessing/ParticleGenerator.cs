using OpenTK.Graphics.OpenGL4;
using OpenTK.Mathematics;
using LearnOpenGL.Shared;

namespace LearnOpenGL.BreakoutPostprocessingLesson;

/// <summary>
/// ParticleGenerator acts as a container for rendering a large number of
/// particles by repeatedly spawning and updating particles and killing
/// them after a given amount of time.
/// </summary>
public sealed class ParticleGenerator : IDisposable
{
    // state
    private readonly Particle[] _particles;
    private readonly int _amount;
    // render state
    private readonly Shader _shader;
    private readonly Texture2D _texture;
    private int _vao;
    private int _vbo;
    // stores the index of the last particle used (for quick access to next dead particle)
    private int _lastUsedParticle;

    /// <summary>Constructor.</summary>
    public ParticleGenerator(Shader shader, Texture2D texture, int amount)
    {
        _shader = shader;
        _texture = texture;
        _amount = amount;
        _particles = new Particle[amount];
        Init();
    }

    /// <summary>Update all particles.</summary>
    public void Update(float dt, GameObject obj, int newParticles, Vector2? offset = null)
    {
        Vector2 spawnOffset = offset ?? Vector2.Zero;
        // add new particles
        for (int i = 0; i < newParticles; ++i)
        {
            int unusedParticle = FirstUnusedParticle();
            RespawnParticle(ref _particles[unusedParticle], obj, spawnOffset);
        }
        // update all particles
        for (int i = 0; i < _amount; ++i)
        {
            ref Particle p = ref _particles[i];
            p.Life -= dt; // reduce life
            if (p.Life > 0.0f)
            { // particle is alive, thus update
                p.Position -= p.Velocity * dt;
                p.Color.W -= dt * 2.5f;
            }
        }
    }

    /// <summary>Render all particles.</summary>
    public void Draw()
    {
        // use additive blending to give it a 'glow' effect
        GL.BlendFunc(BlendingFactor.SrcAlpha, BlendingFactor.One);
        _shader.Use();
        foreach (Particle particle in _particles)
        {
            if (particle.Life > 0.0f)
            {
                _shader.SetVector2("offset", particle.Position);
                _shader.SetVector4("color", particle.Color);
                _texture.Bind();
                GL.BindVertexArray(_vao);
                GL.DrawArrays(PrimitiveType.Triangles, 0, 6);
                GL.BindVertexArray(0);
            }
        }
        // don't forget to reset to default blending mode
        GL.BlendFunc(BlendingFactor.SrcAlpha, BlendingFactor.OneMinusSrcAlpha);
    }

    // initializes buffer and vertex attributes
    private void Init()
    {
        // set up mesh and attribute properties
        float[] particleQuad =
        [
            0.0f, 1.0f, 0.0f, 1.0f,
            1.0f, 0.0f, 1.0f, 0.0f,
            0.0f, 0.0f, 0.0f, 0.0f,

            0.0f, 1.0f, 0.0f, 1.0f,
            1.0f, 1.0f, 1.0f, 1.0f,
            1.0f, 0.0f, 1.0f, 0.0f,
        ];
        _vao = GL.GenVertexArray();
        _vbo = GL.GenBuffer();
        GL.BindVertexArray(_vao);
        // fill mesh buffer
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        GL.BufferData(BufferTarget.ArrayBuffer, particleQuad.Length * sizeof(float), particleQuad, BufferUsageHint.StaticDraw);
        // set mesh attributes
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 4, VertexAttribPointerType.Float, false, 4 * sizeof(float), 0);
        GL.BindVertexArray(0);

        // create this->amount default particle instances
        for (int i = 0; i < _amount; ++i)
            _particles[i] = new Particle();
    }

    // returns the first Particle index that's currently unused e.g. Life <= 0.0f or 0 if no particle is currently inactive
    private int FirstUnusedParticle()
    {
        // first search from last used particle, this will usually return almost instantly
        for (int i = _lastUsedParticle; i < _amount; ++i)
        {
            if (_particles[i].Life <= 0.0f)
            {
                _lastUsedParticle = i;
                return i;
            }
        }
        // otherwise, do a linear search
        for (int i = 0; i < _lastUsedParticle; ++i)
        {
            if (_particles[i].Life <= 0.0f)
            {
                _lastUsedParticle = i;
                return i;
            }
        }
        // all particles are taken, override the first one (note that if it repeatedly hits this case, more particles should be reserved)
        _lastUsedParticle = 0;
        return 0;
    }

    // respawns particle
    private static void RespawnParticle(ref Particle particle, GameObject obj, Vector2 offset)
    {
        float random = (Random.Shared.Next(100) - 50) / 10.0f;
        float rColor = 0.5f + (Random.Shared.Next(100) / 100.0f);
        particle.Position = obj.Position + new Vector2(random) + offset;
        particle.Color = new Vector4(rColor, rColor, rColor, 1.0f);
        particle.Life = 1.0f;
        particle.Velocity = obj.Velocity * 0.1f;
    }

    public void Dispose()
    {
        GL.DeleteVertexArray(_vao);
        GL.DeleteBuffer(_vbo);
    }
}
