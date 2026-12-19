/** Tiny hand-written schemas (launchSettings.json, global.json) for light completion/hover — no JSON language worker. */
export type JType = 'object' | 'string' | 'boolean' | 'number' | 'array';
export interface JSchema {
  type: JType;
  description?: string;
  enum?: readonly string[];
  props?: Record<string, JSchema>;
  /** Schema of values of free-form keys (dictionaries). */
  additional?: JSchema;
  /** Suggested names for free-form keys. */
  keySuggestions?: readonly string[];
  dynamic?: 'sdkVersions';
  items?: JSchema;
}

const s = (description: string, extra: Partial<JSchema> = {}): JSchema => ({ type: 'string', description, ...extra });
const b = (description: string): JSchema => ({ type: 'boolean', description });

export const PROFILE_SCHEMA: JSchema = {
  type: 'object',
  description: 'A launch profile.',
  props: {
    commandName: s('How the profile starts the app.', { enum: ['Project', 'Executable', 'IISExpress', 'IIS', 'WSL2', 'Docker'] }),
    executablePath: s('Executable to start (commandName = Executable).'),
    commandLineArgs: s('Arguments passed to the application.'),
    workingDirectory: s('Working directory of the process.'),
    environmentVariables: { type: 'object', description: 'Environment variables of the process.', additional: s('Variable value.'), keySuggestions: ['ASPNETCORE_ENVIRONMENT', 'DOTNET_ENVIRONMENT', 'ASPNETCORE_URLS', 'DOTNET_gcServer', 'DOTNET_TieredPGO', 'DOTNET_hostBuilder:reloadConfigOnChange'] },
    applicationUrl: s('Semicolon-separated URLs the web app listens on.'),
    launchBrowser: b('Open the browser when the app starts.'),
    launchUrl: s('URL (relative to applicationUrl) opened in the browser.'),
    dotnetRunMessages: b('Print `dotnet run` messages (Building…).'),
    hotReloadEnabled: b('Enable hot reload for this profile.'),
    inspectUri: s('Browser debugging URI template.'),
    sslPort: { type: 'number', description: 'HTTPS port (IIS Express).' },
    use64Bit: b('Run the 64-bit IIS Express.'),
    nativeDebugging: b('Enable native code debugging.'),
    remoteDebugEnabled: b('Debug on a remote machine.'),
    remoteDebugMachine: s('Remote machine name.'),
  },
};

export const LAUNCH_SCHEMA: JSchema = {
  type: 'object',
  props: {
    $schema: s('Schema URL.'),
    profiles: { type: 'object', description: 'Launch profiles by name.', additional: PROFILE_SCHEMA, keySuggestions: ['http', 'https', 'IIS Express'] },
    iisSettings: { type: 'object', description: 'IIS / IIS Express settings.', props: { windowsAuthentication: b('Windows authentication.'), anonymousAuthentication: b('Anonymous authentication.'), iisExpress: { type: 'object', props: { applicationUrl: s('IIS Express URL.'), sslPort: { type: 'number', description: 'HTTPS port.' } } } } },
  },
};

export const GLOBAL_SCHEMA: JSchema = {
  type: 'object',
  props: {
    sdk: {
      type: 'object',
      description: 'Selects the .NET SDK used for this folder.',
      props: {
        version: s('SDK version to use, e.g. 8.0.100.', { dynamic: 'sdkVersions' }),
        rollForward: s('Roll-forward policy when the exact version is missing.', { enum: ['patch', 'feature', 'minor', 'major', 'latestPatch', 'latestFeature', 'latestMinor', 'latestMajor', 'disable'] }),
        allowPrerelease: b('Allow prerelease SDKs.'),
        paths: { type: 'array', description: 'Folders searched for SDKs (e.g. "$host$").', items: s('Path.') },
        errorMessage: s('Message shown when no SDK matches.'),
      },
    },
    'msbuild-sdks': { type: 'object', description: 'MSBuild SDK versions (name → version).', additional: s('Version.') },
    tools: { type: 'object', description: 'Local tools (dotnet).', additional: s('Version.') },
  },
};

export function schemaForFile(name: string): JSchema | undefined {
  const n = name.toLowerCase();
  return n === 'launchsettings.json' ? LAUNCH_SCHEMA : n === 'global.json' ? GLOBAL_SCHEMA : undefined;
}

/** Walks `path` (keys; `[]` = array item) through the schema. */
export function resolveSchema(root: JSchema, path: readonly string[]): JSchema | undefined {
  let node: JSchema | undefined = root;
  for (const k of path) {
    if (!node) return undefined;
    node = k === '[]' ? node.items : (node.props?.[k] ?? node.additional);
  }
  return node;
}
