/** Item types, metadata and static value lists used by completion, hover and the visual editors. */
export interface ItemDef { name: string; doc: string; spec: 'Include' | 'Update' | 'Remove'; meta: readonly string[] }

const std = ['Condition', 'Exclude', 'Link', 'Visible', 'DependentUpon'] as const;
export const ITEM_CATALOG: readonly ItemDef[] = [
  { name: 'PackageReference', spec: 'Include', doc: 'Reference to a NuGet package. Version may be omitted when Central Package Management is on.', meta: ['Version', 'VersionOverride', 'PrivateAssets', 'IncludeAssets', 'ExcludeAssets', 'GeneratePathProperty', 'Aliases', 'NoWarn', 'Condition'] },
  { name: 'ProjectReference', spec: 'Include', doc: 'Reference to another project (relative path).', meta: ['PrivateAssets', 'ReferenceOutputAssembly', 'OutputItemType', 'SetTargetFramework', 'Private', 'Condition'] },
  { name: 'FrameworkReference', spec: 'Include', doc: 'Reference to a shared framework such as Microsoft.AspNetCore.App.', meta: ['Condition'] },
  { name: 'Reference', spec: 'Include', doc: 'Reference to an assembly (GAC name or HintPath).', meta: ['HintPath', 'Private', 'SpecificVersion', 'Aliases', 'Condition'] },
  { name: 'COMReference', spec: 'Include', doc: 'Reference to a COM type library.', meta: ['Guid', 'VersionMajor', 'VersionMinor', 'Lcid', 'WrapperTool', 'Isolated'] },
  { name: 'Using', spec: 'Include', doc: 'Global using directive added to the compilation.', meta: ['Alias', 'Static', 'Condition'] },
  { name: 'Compile', spec: 'Include', doc: 'C#/VB source file compiled into the assembly.', meta: [...std, 'AutoGen', 'DesignTime', 'SubType'] },
  { name: 'EmbeddedResource', spec: 'Include', doc: 'File embedded into the assembly as a manifest resource.', meta: [...std, 'Generator', 'LastGenOutput', 'LogicalName', 'ManifestResourceName', 'SubType', 'WithCulture'] },
  { name: 'Content', spec: 'Include', doc: 'File treated as content (copied on build/publish when asked to).', meta: [...std, 'CopyToOutputDirectory', 'CopyToPublishDirectory', 'Pack', 'PackagePath', 'TargetPath'] },
  { name: 'None', spec: 'Include', doc: 'File shown in the project but not part of the build.', meta: [...std, 'CopyToOutputDirectory', 'CopyToPublishDirectory', 'Pack', 'PackagePath', 'Generator', 'LastGenOutput', 'SubType'] },
  { name: 'Resource', spec: 'Include', doc: 'WPF resource compiled into the assembly (pack://application URI).', meta: [...std, 'CopyToOutputDirectory', 'Generator'] },
  { name: 'Page', spec: 'Include', doc: 'WPF XAML page compiled to BAML.', meta: [...std, 'Generator', 'SubType'] },
  { name: 'ApplicationDefinition', spec: 'Include', doc: 'WPF App.xaml (application entry).', meta: [...std, 'Generator', 'SubType'] },
  { name: 'SplashScreen', spec: 'Include', doc: 'WPF splash screen image.', meta: ['Condition'] },
  { name: 'AdditionalFiles', spec: 'Include', doc: 'Extra files passed to analyzers / source generators.', meta: ['Condition', 'Link'] },
  { name: 'EditorConfigFiles', spec: 'Include', doc: '.editorconfig files passed to the compiler.', meta: ['Condition'] },
  { name: 'Analyzer', spec: 'Include', doc: 'Analyzer assembly.', meta: ['Condition'] },
  { name: 'InternalsVisibleTo', spec: 'Include', doc: 'Adds [InternalsVisibleTo] for the given assembly name.', meta: ['Key', 'Condition'] },
  { name: 'AssemblyAttribute', spec: 'Include', doc: 'Adds an assembly-level attribute (with _Parameter1 metadata).', meta: ['_Parameter1', '_Parameter2', 'Condition'] },
  { name: 'Folder', spec: 'Include', doc: 'Empty folder shown in the project.', meta: [] },
  { name: 'PackageVersion', spec: 'Include', doc: 'Central Package Management: the version of a package (Directory.Packages.props).', meta: ['Version', 'Condition'] },
  { name: 'GlobalPackageReference', spec: 'Include', doc: 'Central Package Management: a PackageReference added to every project.', meta: ['Version', 'PrivateAssets', 'IncludeAssets', 'ExcludeAssets'] },
  { name: 'PackageDownload', spec: 'Include', doc: 'Download a package without referencing it (exact version in brackets).', meta: ['Version'] },
  { name: 'Watch', spec: 'Include', doc: 'Extra files watched by dotnet watch.', meta: ['Watch'] },
  { name: 'RuntimeHostConfigurationOption', spec: 'Include', doc: 'Runtime configuration knob written to runtimeconfig.json.', meta: ['Value', 'Trim'] },
];

export const ITEM_BY_NAME: ReadonlyMap<string, ItemDef> = new Map(ITEM_CATALOG.map((i) => [i.name.toLowerCase(), i]));

export const METADATA_DOCS: Readonly<Record<string, string>> = {
  include: 'File, path or identity added by this item (semicolons and wildcards allowed).',
  update: 'Modify metadata of items that were already included.',
  remove: 'Remove matching items from the item list.',
  exclude: 'Globs removed from this Include.',
  condition: 'MSBuild condition; the element is ignored when it evaluates to false.',
  version: 'Version or version range (e.g. 1.2.3, [1.0,2.0), 8.*).',
  versionoverride: 'CPM: use a different version than Directory.Packages.props for this project.',
  privateassets: 'Assets that do not flow to dependents (all, none, compile;runtime;build…).',
  includeassets: 'Assets of the package that are used.',
  excludeassets: 'Assets of the package that are not used.',
  generatepathproperty: 'Create a Pkg<Id> property pointing to the package folder.',
  copytooutputdirectory: 'Never, Always or PreserveNewest — copy the file next to the build output.',
  copytopublishdirectory: 'Never, Always or PreserveNewest — copy the file on publish.',
  dependentupon: 'File this item is nested under in the IDE (e.g. Form1.cs for Form1.Designer.cs).',
  generator: 'Custom tool that generates code (ResXFileCodeGenerator, MSBuild:Compile …).',
  lastgenoutput: 'Output file of the custom tool.',
  subtype: 'IDE designer hint (Designer, Form, Component, Code).',
  link: 'Virtual path shown in the IDE for a file outside the project folder.',
  referenceoutputassembly: 'false = build order dependency only, do not reference the assembly.',
  outputitemtype: 'Item type that receives the referenced project output.',
  hintpath: 'Path where the assembly can be found.',
  private: 'Copy the reference to the output folder (CopyLocal).',
  alias: 'Using alias name.',
  static: 'Make the using static (using static X).',
  pack: 'Include the file in the NuGet package.',
  packagepath: 'Path inside the NuGet package.',
  logicalname: 'Manifest resource name of an embedded resource.',
};

export const BOOL_VALUES = ['true', 'false'] as const;
export const LANGVERSIONS = ['latest', 'preview', 'default', 'latestMajor', '15.0', '14.0', '13.0', '12.0', '11.0', '10.0', '9.0', '8.0', '7.3'] as const;
export const SDK_NAMES = ['Microsoft.NET.Sdk', 'Microsoft.NET.Sdk.Web', 'Microsoft.NET.Sdk.Razor', 'Microsoft.NET.Sdk.WindowsDesktop', 'Microsoft.NET.Sdk.Worker', 'Microsoft.NET.Sdk.BlazorWebAssembly', 'Microsoft.NET.Sdk.Web.ProjectSystem', 'MSTest.Sdk'] as const;
export const COPY_VALUES = ['PreserveNewest', 'Always', 'Never'] as const;
export const COMMON_RIDS = ['win-x64', 'win-x86', 'win-arm64', 'linux-x64', 'linux-arm64', 'linux-musl-x64', 'osx-x64', 'osx-arm64'] as const;
export const FALLBACK_TFMS = ['net10.0', 'net9.0', 'net8.0', 'net7.0', 'net6.0', 'netstandard2.1', 'netstandard2.0', 'net48', 'net472', 'net462'] as const;
export const ASSET_VALUES = ['all', 'none', 'compile', 'runtime', 'build', 'buildTransitive', 'native', 'contentFiles', 'analyzers'] as const;

export const CONDITION_SNIPPETS: readonly { label: string; insert: string }[] = [
  { label: "Configuration == Release", insert: "'$(Configuration)' == 'Release'" },
  { label: "Configuration == Debug", insert: "'$(Configuration)' == 'Debug'" },
  { label: "TargetFramework == net8.0", insert: "'$(TargetFramework)' == 'net8.0'" },
  { label: "OS is Windows", insert: "$([MSBuild]::IsOSPlatform('Windows'))" },
  { label: "Platform == x64", insert: "'$(Platform)' == 'x64'" },
  { label: "Exists(file)", insert: "Exists('$(MSBuildProjectDirectory)/file')" },
  { label: "Property is empty", insert: "'$(Property)' == ''" },
];

/** `net8.0-windows` style TFM sanity check used by diagnostics. */
export const isWindowsTfm = (tfm: string): boolean => /-windows/i.test(tfm);
