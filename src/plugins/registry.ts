import type { IdePlugin } from './api';
const plugins=new Map<string,IdePlugin>();
export function registerPlugin(plugin:IdePlugin):void { const {id,apiVersion}=plugin.manifest; if(!/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(id)) throw new Error('Invalid plugin id: '+id); if(apiVersion!==1) throw new Error('Unsupported plugin API version: '+id); if(plugins.has(id)) throw new Error('Duplicate plugin: '+id); plugins.set(id,plugin); }
export function getPlugins():IdePlugin[]{return [...plugins.values()]}
