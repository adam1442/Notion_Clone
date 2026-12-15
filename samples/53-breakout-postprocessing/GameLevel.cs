using System.Globalization;
using System.IO;
using OpenTK.Mathematics;

namespace LearnOpenGL.BreakoutPostprocessingLesson;

/// <summary>
/// GameLevel holds all Tiles as part of a Breakout level and
/// hosts functionality to Load/render levels from the harddisk.
/// </summary>
public sealed class GameLevel
{
    private static readonly char[] Separators = [' ', '\t'];

    // level state
    public List<GameObject> Bricks { get; } = [];

    // loads level from file
    public void Load(string file, int levelWidth, int levelHeight)
    {
        // clear old data
        Bricks.Clear();
        // load from file
        List<List<uint>> tileData = [];
        if (File.Exists(file))
        {
            foreach (string line in File.ReadLines(file)) // read each line from level file
            {
                List<uint> row = [];
                // read each word separated by spaces (tabs/trailing blanks of the level files are skipped)
                foreach (string word in line.Split(Separators, StringSplitOptions.RemoveEmptyEntries))
                    row.Add(uint.Parse(word, CultureInfo.InvariantCulture));
                if (row.Count > 0)
                    tileData.Add(row);
            }
            if (tileData.Count > 0)
                Init(tileData, levelWidth, levelHeight);
        }
    }

    // render level
    public void Draw(SpriteRenderer renderer)
    {
        foreach (GameObject tile in Bricks)
            if (!tile.Destroyed)
                tile.Draw(renderer);
    }

    // check if the level is completed (all non-solid tiles are destroyed)
    public bool IsCompleted()
    {
        foreach (GameObject tile in Bricks)
            if (!tile.IsSolid && !tile.Destroyed)
                return false;
        return true;
    }

    // initialize level from tile data
    private void Init(List<List<uint>> tileData, int levelWidth, int levelHeight)
    {
        // calculate dimensions
        int height = tileData.Count;
        int width = tileData[0].Count; // note we can index the list at [0] since this function is only called if height > 0
        float unitWidth = levelWidth / (float)width;
        float unitHeight = levelHeight / height; // (integer division, exactly as in the original C++ code)
        // initialize level tiles based on tileData
        for (int y = 0; y < height; ++y)
        {
            for (int x = 0; x < width; ++x)
            {
                // check block type from level data (2D level array)
                if (tileData[y][x] == 1) // solid
                {
                    Vector2 pos = new(unitWidth * x, unitHeight * y);
                    Vector2 size = new(unitWidth, unitHeight);
                    GameObject obj = new(pos, size,
                        ResourceManager.GetTexture("block_solid"),
                        new Vector3(0.8f, 0.8f, 0.7f))
                    {
                        IsSolid = true,
                    };
                    Bricks.Add(obj);
                }
                else if (tileData[y][x] > 1) // non-solid; now determine its color based on level data
                {
                    Vector3 color = Vector3.One; // original: white
                    if (tileData[y][x] == 2)
                        color = new Vector3(0.2f, 0.6f, 1.0f);
                    else if (tileData[y][x] == 3)
                        color = new Vector3(0.0f, 0.7f, 0.0f);
                    else if (tileData[y][x] == 4)
                        color = new Vector3(0.8f, 0.8f, 0.4f);
                    else if (tileData[y][x] == 5)
                        color = new Vector3(1.0f, 0.5f, 0.0f);

                    Vector2 pos = new(unitWidth * x, unitHeight * y);
                    Vector2 size = new(unitWidth, unitHeight);
                    Bricks.Add(new GameObject(pos, size, ResourceManager.GetTexture("block"), color));
                }
            }
        }
    }
}
