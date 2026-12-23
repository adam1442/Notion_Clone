import type * as Monaco from 'monaco-editor';
import type {IdePlugin,PluginRecord} from './api';
import {getPlugins} from './registry';
const KEY='kekenik.plugins.disabled.v1';
const active=new Map<string,{dispose():void}[]>();
const errors=new Map<string,string>();
function disabled():Set<string>{try{const v=JSON.parse(localStorage.getItem(KEY)??'[]');return new Set(Array.isArray(v)?v.filter((x):x is string=>typeof x==='string'):[])}catch{return new Set()}}
function save(v:Set<string>):void{try{localStorage.setItem(KEY,JSON.stringify([...v]))}catch{/* storage unavailable */}}
export function pluginRecords():PluginRecord[]{const off=disabled();return getPlugins().map(p=>({manifest:p.manifest,state:errors.has(p.manifest.id)?'error':off.has(p.manifest.id)?'disabled':'enabled',error:errors.get(p.manifest.id)}))}
async function activateOne(p:IdePlugin,monaco:typeof Monaco):Promise<void>{const id=p.manifest.id;if(active.has(id))return;const resources:{dispose():void}[]=[];try{await p.activate({monaco,subscriptions:{add:d=>resources.push(d)}});active.set(id,resources);errors.delete(id)}catch(e){for(const d of resources.reverse())try{d.dispose()}catch{}errors.set(id,e instanceof Error?e.message:String(e));throw e}}
export async function activatePlugins(monaco:typeof Monaco):Promise<void>{for(const p of getPlugins())if(!disabled().has(p.manifest.id))try{await activateOne(p,monaco)}catch(e){console.error('[plugin]',p.manifest.id,e)}}
export async function setPluginEnabled(id:string,enabled:boolean,monaco?:typeof Monaco):Promise<void>{const p=getPlugins().find(x=>x.manifest.id===id);if(!p)throw new Error('Unknown plugin: '+id);const off=disabled();if(!enabled){off.add(id);save(off);try{await p.deactivate?.()}finally{for(const d of(active.get(id)??[]).reverse())try{d.dispose()}catch{}active.delete(id);errors.delete(id)}return}off.delete(id);save(off);if(!monaco)throw new Error('Editor runtime is not ready; reopen Plugins settings and try again.');await activateOne(p,monaco)}
