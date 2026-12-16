using System.Text;

namespace PaintApp.Core.Diagnostics;

/// <summary>What a person must look at on Windows. Everything here is UNTESTED by the automatic suite: it needs a window, a mouse or a GPU.</summary>
public sealed record ManualCheck(string Lesson, string Title, IReadOnlyList<string> Steps, string Expect);

/// <summary>
/// Lesson 35b: the by-hand part of verification, as data (so a test can keep it complete and the app can print it).
/// Written against the window as it is wired in lesson 35 (menus File / Edit / View / Brush / Help; panels Layers, Artboards, Mirror, Presets, Vector, Free Transform, Define Brush, Brush tabs).
/// Control labels beyond the menu bar may differ slightly on your machine; the intent of each step is what counts.
/// </summary>
public static class ManualChecklist
{
    public static IReadOnlyList<ManualCheck> Items { get; } =
    [
        new("25b/25c", "The window opens and the canvas is fully visible",
            ["Start the app.", "View ▸ Fit on screen (Ctrl+0), then Actual pixels (Ctrl+1), then zoom with Ctrl++ / Ctrl+-."],
            "The whole 1920×1080 artboard is drawn, not a half; zoom and pan are smooth; no exception dialog."),
        new("35", "The tiled surface is active (this lesson)",
            ["Help ▸ Surface info… on the empty document.", "Draw one short stroke, open Surface info again.", "Close the app, run it with the environment variable PAINTAPP_SURFACE=cpu, repeat."],
            "First run: 'tiled', tiles 0 → a few (not all). With PAINTAPP_SURFACE=cpu: 'cpu' and the stroke looks the same."),
        new("35b", "Self-check passes on this machine",
            ["Help ▸ Self-check…"],
            $"Every line says PASS ({SelfCheck.Checks.Count} checks). A FAIL line names the lesson to re-read; send the text file whose path the dialog shows."),
        new("4-15", "Brush parameters respond",
            ["Pick the Brush tool, draw with default settings.", "In the Brush tabs change Size, Hardness, Spacing, then enable Scattering and Shape Dynamics and draw again."],
            "Each change visibly changes the next stroke; Undo (Ctrl+Z) removes exactly one stroke."),
        new("16", "Presets",
            ["In the Presets panel save the current brush, change settings, select the saved preset."],
            "The settings return to the saved values."),
        new("17-18b", "Layers, blend modes, groups, masks",
            ["In the Layers panel add two layers, paint on each, set the top layer's blend mode to Multiply and its opacity to 50%.", "Group the two layers."],
            "The picture changes accordingly; hiding the group hides both; Undo restores each step."),
        new("19", "Save and open",
            ["Draw, File ▸ Save As… (.paintdoc), close, File ▸ Open…."],
            "The document returns exactly; the title shows no unsaved mark right after opening."),
        new("20", "Smudge",
            ["Paint two colours side by side, select Smudge, drag across the border."],
            "The colours smear along the drag."),
        new("21", "Selection and brush from selection",
            ["Make a rectangle selection, paint across its edge, then Edit ▸ Invert selection and paint again.", "Use the Define Brush panel to turn a selection into a brush."],
            "Paint appears only inside the active selection; the new brush paints the selected shape."),
        new("22/25", "Artboards and Export",
            ["Create a second artboard in the Artboards panel, draw across its border.", "File ▸ Export… and File ▸ Export all artboards…; open the PNG files."],
            "Content is clipped to each artboard in the PNG files; the number of files equals the number of artboards."),
        new("23/24/27/28", "Vector shapes and the Pen tool",
            ["In the Vector panel draw a shape, then use the Pen to draw a curve and edit its points."],
            "Shapes stay editable until you rasterise; Undo walks back each edit."),
        new("29/32b", "Free Transform (Ctrl+T)",
            ["Paint something, press Ctrl+T, drag a corner, rotate outside the box, press Enter; try Esc on another attempt."],
            "Enter applies one Undo step; Esc restores the original pixels."),
        new("30/32c", "Mirror",
            ["Open the Mirror tab, choose Vertical, draw on the left side; try Quad and Radial."],
            "The stroke is mirrored live; the guide line is drawn on the canvas."),
        new("32d", "Finishing panel (wet edges, build-up, noise)",
            ["Brush tab ▸ Finish: enable Wet Edges and draw; switch it off and draw again."],
            "The wet stroke has darker edges and a lighter middle."),
        new("33", "Tiled display and status bar",
            ["Draw a long stroke, then Undo and Redo several times and zoom out."],
            "The status bar shows a tile counter; no stale rectangles stay behind after Undo/Redo/Esc/zoom."),
        new("34", "Asynchronous brush",
            ["Set the brush size to 500 and draw fast across the canvas.", "Press Esc in the middle of a stroke.", "Press Ctrl+Z immediately after finishing a stroke; press Ctrl+S immediately after finishing one."],
            "The window keeps responding while you draw; Esc leaves no stroke; Undo and Save include the last stroke (never half of it)."),
        new("36", "Infinite canvas window",
            ["View ▸ Infinite canvas…; draw a stroke, then drag with the middle button (or hold Space and drag) far to the left and above the start and draw again.", "Scroll the wheel to zoom at the cursor; press Home; press Ctrl+Z twice and Ctrl+Y once.", "Press \"Frame = view\", pan away, press \"Export frame…\" and \"Export content…\" and open both PNG files."],
            "Strokes appear under the cursor at every zoom; the status bar shows negative world coordinates; Home shows everything; Undo/Redo work wherever the view is; the frame PNG has the size of the view when you set it, the content PNG fits the paint tightly."),
        new("36b", "Saving and opening an infinite sheet",
            ["In the infinite window draw in two places far apart, press Frame = view, then \"Save sheet…\" and choose a file name.", "Press Clear, then \"Open sheet…\" and choose the file; press Ctrl+Z.", "Open a file that is not a sheet (rename any text file to .paintsheet)."],
            "Everything returns exactly as saved, including the view and the frame; Ctrl+Z does nothing (the history is cleared on open); the wrong file shows a message and leaves the sheet untouched."),
        new("36c", "Sparse .paintdoc (version 3)",
            ["Help ▸ Self-check…: the eleventh line, paintdoc-v3, must say PASS.", "File ▸ New… with a large canvas (for example 8000 × 8000), paint two small strokes far apart, then Ctrl+S and choose a name. Read the status bar.", "File ▸ Document file info… and choose the file you just saved. Then close the window, start the app and File ▸ Open… the same file."],
            "The status bar and the info box say file v3, one tiled surface per layer, only a handful of tiles and a file of a few KiB against hundreds of MiB dense; Open gives back exactly the two strokes; the size of the file grows with the painted area, not with the canvas."),
        new("37", "Free artboards and Canvas Size",
            ["Help ▸ Self-check…: the twelfth line, canvas-grow, must say PASS.", "Image ▸ Canvas Size…: choose 3000 × 2000 with the bottom-right anchor on a 1920 × 1080 canvas, then Ctrl+Z, then Ctrl+Y.", "In the Artboards panel press \"Add free\" twice, then \"Fit canvas\", then Ctrl+Z. Paint on the second board and use File ▸ Export all artboards….", "Draw a vector shape, then try Canvas Size with the Center anchor."],
            "The status bar shows the new size at every step; Undo/Redo give exact sizes and pixels back; the second board appears to the right of the first and the canvas grows with it; Fit canvas trims to the boards; the exported files have the board sizes; with a shape present and a content-shifting anchor the window refuses and tells you to rasterize first."),
        new("41", "Distort, Perspective and Warp",
            ["Help ▸ Self-check…: the thirteenth line, distort-warp, must say PASS.", "Draw a few strokes on one layer, press Ctrl+T and, in the panel, choose Distort. Drag a corner far outwards, drag an edge handle, drag inside the box, drag outside it (rotate). Hold Shift while dragging a corner, then Alt.", "Choose Perspective: drag a top corner sideways, then a corner up or down. Try to drag a corner across the opposite one. Then choose Free: the status bar must refuse and say why. Press \"Reset shape\" and choose Free again.", "Choose Warp: drag a round point, then drag inside the surface. Press Ctrl+Z inside the session twice and Ctrl+Y once. Press Enter. Press Ctrl+Z and Ctrl+Y once in the document.", "Make a rectangular selection, press Ctrl+T, choose Perspective, drag a corner, press Enter, then Ctrl+Z."],
            "Each drag moves exactly the handle you hold (it does not jump when you press); a corner dragged into an impossible shape stays at its last legal place and follows again when you come back; Perspective mirrors the move on the neighbouring corner and draws no side handles; Warp shows the control net and the surface follows the points; Enter is ONE undo step; the selection is distorted with the pixels and returns with Ctrl+Z; the picture does not jump when you switch between Free and Distort."),
        new("42", "Performance lab and the live brush counter",
            ["Help ▸ Self-check…: the fourteenth line, perf-lab, must say PASS.", "Start the app WITHOUT a debugger and in Release (for example: dotnet run -c Release --project src/PaintApp.Wpf). Help ▸ Performance lab…: the warning box must be empty. Press Run selected with the defaults and wait for the report.", "Press Save baseline…, run again, then Compare with baseline… and open the file you saved.", "Close the lab, choose the Brush tool with size 200 and draw one long stroke; read the right-hand part of the status bar."],
            "The report has one row per scenario (14), brush.dual is the slowest brush row and brush.baseline one of the cheapest (on the author's Linux machine dual was about 6 to 7 times the plain stroke; Windows numbers differ, the order should not — expected, never seen on Windows). The comparison shows no REGRESSION when nothing changed (a busy PC can show one Slower row: run it again). The status bar says 'brush: N steps, X ms busy (worst step Y ms), Z MB allocated' after every stroke and the numbers grow with the brush size."),
        new("43", "Pen channels, Initial Direction and the wheel",
            ["Help ▸ Self-check…: the fifteenth line, pen-controls, must say PASS.", "Brush tab ▸ Shape Dynamics: enable it, pick an elongated tip (Roundness 0.3), set Angle control to Direction, drag a hook-shaped stroke with the mouse; then set Angle control to InitialDirection and drag the same hook.", "Brush tab ▸ Shape Dynamics ▸ Size control = Wheel, Minimum 0.2. Brush pose ▸ Enabled + Override wheel: draw three strokes with the Wheel slider at 1, 0.5 and 0.1.", "If you own a pen tablet: draw with the pen and watch the status bar (P T R W); hover over it to read which channels the driver reports. With an airbrush pen turn the finger wheel while drawing."],
            "Direction turns the tip along the hook; InitialDirection keeps the angle of the first few pixels for the whole stroke. The three Wheel strokes get thinner as the slider goes down. Status bar: with the mouse it reads 'mouse P 1.00 T 0.00 R 0° W 1.00' (or your Pose override); with a pen P changes with the pressure, T and R only if the tooltip says yes. Whether the airbrush wheel appears as W is UNVERIFIED (expected, never seen on Windows)."),
    ];

    public static string ToMarkdown()
    {
        var sb = new StringBuilder();
        sb.AppendLine("# PaintApp — manual checklist for Windows");
        sb.AppendLine();
        sb.AppendLine("None of these items has been run by the course author. Tick each after you have looked at it.");
        foreach (ManualCheck item in Items)
        {
            sb.AppendLine();
            sb.AppendLine($"## [ ] Lesson {item.Lesson} — {item.Title}");
            for (int i = 0; i < item.Steps.Count; i++) sb.AppendLine($"{i + 1}. {item.Steps[i]}");
            sb.AppendLine($"**Expect:** {item.Expect}");
        }

        return sb.ToString();
    }
}
