using PaintApp.Core.History;

namespace PaintApp.Core.Vector;

/// <summary>
/// Owns the current <see cref="VectorScene"/> and turns every change into ONE undo step. Because scenes are immutable, the command is just
/// "before" and "after" references (a Memento that costs almost no memory). The editor never draws; whoever shows the scene listens to <see cref="Changed"/>.
/// </summary>
public sealed class VectorSceneEditor(UndoStack history, VectorScene? initial = null)
{
    public VectorScene Scene { get; private set; } = initial ?? VectorScene.Empty;

    public event Action? Changed;

    public void Add(VectorObject obj) => Apply($"Add {obj.Name}", s => s.Add(obj));

    public bool Remove(Guid id) => Apply("Delete shape", s => s.Remove(id));

    /// <summary>Applies <paramref name="change"/> to one object (move, restyle, rename…). Returns false when nothing changed.</summary>
    public bool Update(Guid id, Func<VectorObject, VectorObject> change, string name = "Edit shape")
    {
        VectorObject? current = Scene.Find(id);
        if (current is null) return false;
        VectorObject changed = change(current) with { Id = id };             // the id can never be changed by an edit
        return Apply(name, s => s.Replace(changed));
    }

    public bool Reorder(Guid id, int index) => Apply("Arrange shape", s => s.Reorder(id, index));

    private bool Apply(string name, Func<VectorScene, VectorScene> change)
    {
        VectorScene before = Scene, after = change(before);
        if (ReferenceEquals(before, after) || SameContent(before, after)) return false;
        Set(after);
        history.Push(new SceneCommand(name, this, before, after));
        return true;
    }

    internal void Set(VectorScene scene)
    {
        Scene = scene;
        Changed?.Invoke();
    }

    private static bool SameContent(VectorScene a, VectorScene b)
    {
        if (a.Count != b.Count) return false;
        for (int i = 0; i < a.Count; i++)
            if (!ReferenceEquals(a.Objects[i], b.Objects[i]) && !a.Objects[i].Equals(b.Objects[i])) return false;
        return true;
    }

    private sealed class SceneCommand(string name, VectorSceneEditor editor, VectorScene before, VectorScene after) : IHistoryCommand
    {
        public string Name => name;

        // Scenes share their unchanged objects, so a step costs about one array of references. 64 bytes is a deliberately rough estimate.
        public long SizeInBytes => 64L + 8L * (before.Count + after.Count);

        public void Undo() => editor.Set(before);

        public void Redo() => editor.Set(after);
    }
}
