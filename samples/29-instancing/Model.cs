using System.IO;
using File = System.IO.File; // Silk.NET.Assimp also defines File
using LearnOpenGL.Shared;
using OpenTK.Graphics.OpenGL4;
using OpenTK.Mathematics;
using Silk.NET.Assimp;
using StbImageSharp;
using TextureWrapMode = OpenTK.Graphics.OpenGL4.TextureWrapMode; // Silk.NET.Assimp has a type with the same name
using AssimpMesh = Silk.NET.Assimp.Mesh;

namespace LearnOpenGL.InstancingLesson;

// NOTE: this file uses Silk.NET.Assimp, whose types (Scene, Node, Mesh, Material, ...) are raw native structs used through pointers,
// hence 'unsafe' (the project sets <AllowUnsafeBlocks>). Our own Mesh/Texture types win over the ones imported from Silk.NET.Assimp
// because they live in this file's namespace; Assimp's mesh is reached through the alias AssimpMesh.
public sealed class Model : IDisposable
{
    // model data
    private readonly List<Texture> _texturesLoaded = []; // stores all the textures loaded so far, optimization to make sure textures aren't loaded more than once.
    private readonly List<Mesh> _meshes = [];
    private readonly Assimp _assimp = Assimp.GetApi();
    private string _directory = string.Empty;

    /// <summary>Public in this lesson (like <c>meshes</c> and <c>textures_loaded</c> in the original C++ class).</summary>
    public IReadOnlyList<Mesh> Meshes => _meshes;
    public IReadOnlyList<Texture> TexturesLoaded => _texturesLoaded;

    // constructor, expects a filepath to a 3D model.
    public Model(string path)
    {
        LoadModel(path);
    }

    // draws the model, and thus all its meshes
    public void Draw(Shader shader)
    {
        for (int i = 0; i < _meshes.Count; i++)
            _meshes[i].Draw(shader);
    }

    // loads a model with supported ASSIMP extensions from file and stores the resulting meshes in the meshes list.
    private unsafe void LoadModel(string path)
    {
        // read file via ASSIMP
        Scene* scene = _assimp.ImportFile(path, (uint)(PostProcessSteps.Triangulate | PostProcessSteps.FlipUVs));

        // check for errors
        if (scene == null || (scene->MFlags & (uint)SceneFlags.Incomplete) != 0 || scene->MRootNode == null)
            throw new InvalidOperationException("ERROR::ASSIMP::" + _assimp.GetErrorStringS());

        try
        {
            // retrieve the directory path of the filepath
            _directory = Path.GetDirectoryName(path) ?? string.Empty;

            // process ASSIMP's root node recursively
            ProcessNode(scene->MRootNode, scene);
        }
        finally
        {
            // the C++ Assimp::Importer frees the scene in its destructor; with the C API we do it ourselves.
            _assimp.ReleaseImport(scene);
        }
    }

    // processes a node in a recursive fashion. Processes each individual mesh located at the node and repeats this process on its children nodes (if any).
    private unsafe void ProcessNode(Node* node, Scene* scene)
    {
        // process each mesh located at the current node
        for (uint i = 0; i < node->MNumMeshes; i++)
        {
            // the node object only contains indices to index the actual objects in the scene.
            // the scene contains all the data, node is just to keep stuff organized (like relations between nodes).
            AssimpMesh* mesh = scene->MMeshes[node->MMeshes[i]];
            _meshes.Add(ProcessMesh(mesh, scene));
        }
        // after we've processed all of the meshes (if any) we then recursively process each of the children nodes
        for (uint i = 0; i < node->MNumChildren; i++)
        {
            ProcessNode(node->MChildren[i], scene);
        }
    }

    private unsafe Mesh ProcessMesh(AssimpMesh* mesh, Scene* scene)
    {
        // data to fill
        List<Vertex> vertices = [];
        List<uint> indices = [];
        List<Texture> textures = [];

        // walk through each of the mesh's vertices
        for (uint i = 0; i < mesh->MNumVertices; i++)
        {
            Vertex vertex = default;
            // we declare a placeholder vector since Assimp uses its own vector class (System.Numerics.Vector3)
            // that doesn't directly convert to OpenTK's Vector3 class so we transfer the data to this placeholder first.
            Vector3 vector;
            // positions
            vector.X = mesh->MVertices[i].X;
            vector.Y = mesh->MVertices[i].Y;
            vector.Z = mesh->MVertices[i].Z;
            vertex.Position = vector;
            // normals (a mesh without normals, e.g. when GenNormals was not requested, has a null pointer here)
            if (mesh->MNormals != null)
            {
                vector.X = mesh->MNormals[i].X;
                vector.Y = mesh->MNormals[i].Y;
                vector.Z = mesh->MNormals[i].Z;
                vertex.Normal = vector;
            }
            // texture coordinates
            if (mesh->MTextureCoords[0] != null) // does the mesh contain texture coordinates?
            {
                // a vertex can contain up to 8 different texture coordinates. We thus make the assumption that we won't
                // use models where a vertex can have multiple texture coordinates so we always take the first set (0).
                Vector2 vec;
                vec.X = mesh->MTextureCoords[0][i].X;
                vec.Y = mesh->MTextureCoords[0][i].Y;
                vertex.TexCoords = vec;
            }
            else
                vertex.TexCoords = new Vector2(0.0f, 0.0f);

            vertices.Add(vertex);
        }

        // now walk through each of the mesh's faces (a face is a mesh's triangle) and retrieve the corresponding vertex indices.
        for (uint i = 0; i < mesh->MNumFaces; i++)
        {
            Face face = mesh->MFaces[i];
            // retrieve all indices of the face and store them in the indices list
            for (uint j = 0; j < face.MNumIndices; j++)
                indices.Add(face.MIndices[j]);
        }

        // process materials. (MMaterialIndex is unsigned, so the C++ test '>= 0' is always true; we check the range instead.)
        if (mesh->MMaterialIndex < scene->MNumMaterials)
        {
            Material* material = scene->MMaterials[mesh->MMaterialIndex];
            // we assume a convention for sampler names in the shaders. Each diffuse texture should be named
            // as 'texture_diffuseN' where N is a sequential number ranging from 1 to MAX_SAMPLER_NUMBER.
            // Same applies to other texture as the following list summarizes:
            // diffuse: texture_diffuseN
            // specular: texture_specularN

            // 1. diffuse maps
            List<Texture> diffuseMaps = LoadMaterialTextures(material, TextureType.Diffuse, "texture_diffuse");
            textures.AddRange(diffuseMaps);
            // 2. specular maps
            List<Texture> specularMaps = LoadMaterialTextures(material, TextureType.Specular, "texture_specular");
            textures.AddRange(specularMaps);
        }

        // return a mesh object created from the extracted mesh data
        return new Mesh(vertices.ToArray(), indices.ToArray(), textures);
    }

    // checks all material textures of a given type and loads the textures if they're not loaded yet.
    // the required info is returned as a Texture struct.
    private unsafe List<Texture> LoadMaterialTextures(Material* mat, TextureType type, string typeName)
    {
        List<Texture> textures = [];
        uint textureCount = _assimp.GetMaterialTextureCount(mat, type);
        for (uint i = 0; i < textureCount; i++)
        {
            AssimpString str;
            _assimp.GetMaterialTexture(mat, type, i, &str, null, null, null, null, null, null);
            string texturePath = str.AsString;

            // check if texture was loaded before and if so, continue to next iteration: skip loading a new texture
            bool skip = false;
            for (int j = 0; j < _texturesLoaded.Count; j++)
            {
                if (_texturesLoaded[j].Path == texturePath)
                {
                    textures.Add(_texturesLoaded[j]);
                    skip = true; // a texture with the same filepath has already been loaded, continue to next one. (optimization)
                    break;
                }
            }
            if (!skip)
            {
                // if texture hasn't been loaded already, load it
                Texture texture = new()
                {
                    Id = TextureFromFile(texturePath, _directory),
                    Type = typeName,
                    Path = texturePath,
                };
                textures.Add(texture);
                _texturesLoaded.Add(texture); // store it as texture loaded for entire model, to ensure we won't unnecessarily load duplicate textures.
            }
        }
        return textures;
    }

    // loads an image file with StbImageSharp and creates an OpenGL texture from it (the port of TextureFromFile).
    private static int TextureFromFile(string path, string directory)
    {
        string filename = Path.Combine(directory, path);

        int textureId = GL.GenTexture();
        GL.BindTexture(TextureTarget.Texture2D, textureId);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.Repeat);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.Repeat);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.LinearMipmapLinear);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);

        // Always decode to RGBA: valid for any number of channels of the source image.
        using FileStream stream = File.OpenRead(filename);
        ImageResult image = ImageResult.FromStream(stream, ColorComponents.RedGreenBlueAlpha);
        GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba, image.Width, image.Height, 0,
            PixelFormat.Rgba, PixelType.UnsignedByte, image.Data);
        GL.GenerateMipmap(GenerateMipmapTarget.Texture2D);
        return textureId;
    }

    /// <summary>Frees all GL objects of the model. Call with the context current.</summary>
    public void Dispose()
    {
        foreach (Mesh mesh in _meshes)
            mesh.Dispose();
        foreach (Texture texture in _texturesLoaded)
            GL.DeleteTexture(texture.Id);
    }
}
