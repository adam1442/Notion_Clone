/** Dev-only stand-in for '@/app/services' inside the visual harness. */
const fsStub = { stat: async () => null, readDir: async () => [], mkdir: async () => undefined, writeBytes: async () => undefined, readText: async () => '', readBytes: async () => new Uint8Array() };
const stub = {
  system: { info: async () => ({ os: 'windows', arch: 'x64', appDataDir: 'C:/data', exeDir: 'C:/app', portable: true, homeDir: 'C:/u' }) },
  fs: fsStub, process: {}, store: { get: async () => null, set: async () => undefined }, dialog: {},
};
export const platform = () => stub as never;
export const setPlatform = () => undefined;
export const hasPlatform = () => true;
export const platformReady = Promise.resolve(stub as never);
export const startServices = async () => undefined;
