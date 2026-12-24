using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Media3D;
using XamlPreviewHost.Protocol;

namespace XamlPreviewHost.Rendering;

/// <summary>Walks the visual tree of the captured root and reports every mapped element (Uid known to the source map).</summary>
internal static class ElementMapper
{
    public static List<ElementDto> Collect(Visual root, HashSet<string> uids, int cap, out bool truncated)
    {
        var list = new List<ElementDto>();
        truncated = false;
        var stack = new Stack<(DependencyObject Node, string? ParentUid)>();
        stack.Push((root, null));

        while (stack.Count > 0)
        {
            var (node, parentUid) = stack.Pop();
            string? myUid = parentUid;
            if (node is UIElement ue)
            {
                if (ue.Visibility != Visibility.Visible) continue; // hidden/collapsed subtrees are not part of the picture
                string uid = ue.Uid;
                if (!string.IsNullOrEmpty(uid) && uids.Contains(uid))
                {
                    if (list.Count >= cap)
                    {
                        truncated = true;
                        break;
                    }
                    try
                    {
                        Rect r = ue.TransformToAncestor(root).TransformBounds(new Rect(ue.RenderSize));
                        if (r.Width > 0 && r.Height > 0 && !double.IsInfinity(r.Width) && !double.IsNaN(r.X))
                        {
                            list.Add(new ElementDto
                            {
                                Uid = uid,
                                Type = SourceExpansion.TypeNameOf(ue) ?? ue.GetType().Name,
                                Name = (ue as FrameworkElement)?.Name is { Length: > 0 } nm ? nm : null,
                                X = Math.Round(r.X, 2),
                                Y = Math.Round(r.Y, 2),
                                W = Math.Round(r.Width, 2),
                                H = Math.Round(r.Height, 2),
                                ParentUid = parentUid,
                            });
                            myUid = uid;
                        }
                    }
                    catch
                    {
                        // not connected to the root (popup content etc.)
                    }
                }
            }

            if (node is Visual || node is Visual3D)
            {
                int n = VisualTreeHelper.GetChildrenCount(node);
                for (int i = n - 1; i >= 0; i--) stack.Push((VisualTreeHelper.GetChild(node, i), myUid));
            }
        }
        return list;
    }
}

internal static class HitTester
{
    /// <summary>
    /// Innermost-first chain of mapped uids at (x, y) in root DIPs. Uses WPF's own hit test first (respects clipping,
    /// IsHitTestVisible, templates) and falls back to the smallest element rectangle containing the point
    /// (transparent areas of panels are invisible to WPF hit testing).
    /// </summary>
    public static List<string> Hit(Visual root, Point p, HashSet<string> uids, List<ElementDto> elements)
    {
        var chain = new List<string>();
        DependencyObject? d = null;
        try
        {
            d = VisualTreeHelper.HitTest(root, p)?.VisualHit;
        }
        catch
        {
            d = null;
        }

        while (d != null)
        {
            if (d is UIElement ue && !string.IsNullOrEmpty(ue.Uid) && uids.Contains(ue.Uid)
                && (chain.Count == 0 || chain[chain.Count - 1] != ue.Uid))
                chain.Add(ue.Uid);
            d = (d is Visual || d is Visual3D) ? VisualTreeHelper.GetParent(d) : LogicalTreeHelper.GetParent(d);
        }
        if (chain.Count > 0) return chain;

        var containing = elements
            .Where(e => p.X >= e.X && p.X <= e.X + e.W && p.Y >= e.Y && p.Y <= e.Y + e.H)
            .OrderBy(e => e.W * e.H);
        foreach (var e in containing)
            if (!chain.Contains(e.Uid)) chain.Add(e.Uid);
        return chain;
    }
}
