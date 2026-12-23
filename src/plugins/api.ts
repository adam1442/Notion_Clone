import type * as Monaco from 'monaco-editor';
export interface PluginManifest { id:string; name:string; version:string; publisher:string; description:string; icon:string; readme:string; apiVersion:1; kind:'builtin'|'extension'; permissions:readonly string[] }
export interface PluginContext { readonly monaco:typeof Monaco; readonly subscriptions:{add(value:{dispose():void}):void} }
export interface IdePlugin { readonly manifest:PluginManifest; activate(context:PluginContext):void|Promise<void>; deactivate?():void|Promise<void> }
export interface PluginRecord { manifest:PluginManifest; state:'enabled'|'disabled'|'error'; error?:string }
