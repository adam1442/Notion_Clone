using PaintApp.Core.Geometry;
using PaintApp.Core.Transforms;

namespace PaintApp.Preview;

/// <summary>
/// Lesson 41 picture: reference output of the CPU resamplers (not a screenshot of the app and not Photoshop). One 40×40 test sprite
/// (teal, white grid every 10 px, an orange "F" that shows mirroring and turning) seen four ways: untouched, Distort, Perspective, Warp.
/// Every panel is 120×110 pixels, bilinear, drawn over a gray checkerboard and enlarged ×2 with nearest-neighbor.
/// </summary>
public static class Figures41
{
    private const int Src = 40, PanelW = 120, PanelH = 110, Zoom = 2, Gap = 10;

    private static byte[] Sprite()
    {
        var data = new byte[Src * Src * 4];
        for (int y = 0; y < Src; y++)
        {
            for (int x = 0; x < Src; x++)
            {
                bool grid = x % 10 == 0 || y % 10 == 0 || x == Src - 1 || y == Src - 1;
                bool stem = x is >= 14 and <= 18 && y is >= 8 and <= 32;
                bool top = y is >= 8 and <= 12 && x is >= 14 and <= 30;
                bool middle = y is >= 18 and <= 21 && x is >= 14 and <= 26;
                (byte r, byte g, byte b) = grid ? ((byte)255, (byte)255, (byte)255)
                    : stem || top || middle ? ((byte)240, (byte)140, (byte)30)
                    : ((byte)20, (byte)110, (byte)120);
                int i = (y * Src + x) * 4;
                data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
            }
        }

        return data;
    }

    private static byte[] Panel(Func<PixelRect, byte[]> draw)
    {
        var dest = new PixelRect(0, 0, PanelW, PanelH);
        byte[] layer = draw(dest);
        var rgba = new byte[PanelW * Zoom * PanelH * Zoom * 4];
        int width = PanelW * Zoom;
        for (int y = 0; y < PanelH * Zoom; y++)
        {
            for (int x = 0; x < width; x++)
            {
                int sx = x / Zoom, sy = y / Zoom;
                int bg = ((sx / 8) + (sy / 8)) % 2 == 0 ? 200 : 224;
                int i = (sy * PanelW + sx) * 4, o = (y * width + x) * 4;
                int inv = 255 - layer[i + 3];
                for (int c = 0; c < 3; c++) rgba[o + c] = (byte)Math.Min(255, layer[i + c] + bg * inv / 255);
                rgba[o + 3] = 255;
            }
        }

        return rgba;
    }

    public static IEnumerable<RawFigure> Raw => Build();

    private static List<RawFigure> Build()
    {
        byte[] sprite = Sprite();
        ResampleMode mode = ResampleMode.Bilinear;

        byte[] original = Panel(dest => Resampler.Resample(sprite, Src, Src, 4, Affine2.Translation(40, 35), mode, dest));

        var distortQuad = new Quad((18, 14), (100, 26), (88, 96), (30, 78));
        Homography.TryFromQuad(Src, Src, distortQuad, out Homography distort);
        byte[] distorted = Panel(dest => ProjectiveResampler.Resample(sprite, Src, Src, 4, distort, mode, dest));

        var perspectiveQuad = new Quad((46, 12), (74, 12), (104, 98), (16, 98));
        Homography.TryFromQuad(Src, Src, perspectiveQuad, out Homography perspective);
        byte[] perspectived = Panel(dest => ProjectiveResampler.Resample(sprite, Src, Src, 4, perspective, mode, dest));

        WarpGrid grid = WarpGrid.FromQuad(Quad.FromRect(new PixelRect(20, 15, 80, 80)));
        grid = grid.With(1, 1, (grid[1, 1].X - 10, grid[1, 1].Y - 22)).With(2, 1, (grid[2, 1].X + 10, grid[2, 1].Y - 22))
                   .With(1, 3, (grid[1, 3].X, grid[1, 3].Y - 12)).With(2, 3, (grid[2, 3].X, grid[2, 3].Y - 12))
                   .With(3, 2, (grid[3, 2].X + 12, grid[3, 2].Y));
        byte[] warped = Panel(dest => MeshResampler.Resample(sprite, Src, Src, 4, grid, MeshResampler.DefaultSubdivisions, mode, dest));

        int tile = PanelW * Zoom, height = PanelH * Zoom, width = 4 * tile + 3 * Gap;
        var all = new byte[width * height * 4];
        for (int i = 0; i < all.Length; i += 4) { all[i] = 40; all[i + 1] = 40; all[i + 2] = 46; all[i + 3] = 255; }
        byte[][] panels = [original, distorted, perspectived, warped];
        for (int p = 0; p < 4; p++)
            for (int y = 0; y < height; y++)
                Buffer.BlockCopy(panels[p], y * tile * 4, all, (y * width + p * (tile + Gap)) * 4, tile * 4);

        return [new RawFigure("l41-distort-warp", width, height, all)];
    }
}
