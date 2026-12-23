import {useEffect,useState} from 'react';
import {Code2, Puzzle} from 'lucide-react';
import {getPlugins} from '@/plugins/registry';
import {pluginRecords,setPluginEnabled} from '@/plugins/runtime';
import {getMonaco,loadMonaco} from '@/features/editor/monaco/loader';
import {Button} from '@/ui/Button';
import shaderReadme from '@/plugins/shaders/README.md?raw';

export function PluginsPage(){
 const [,refresh]=useState(0);
 const [busy,setBusy]=useState<string|null>(null);
 const records=pluginRecords();

 useEffect(()=>{
  let mounted=true;
  void loadMonaco()
   .then(m=>import('@/plugins/runtime').then(r=>r.activatePlugins(m)))
   .then(()=>{if(mounted)refresh(v=>v+1)})
   .catch(error=>{console.error('[plugins] failed to initialize plugin page',error);if(mounted)refresh(v=>v+1)});
  return ()=>{mounted=false};
 },[]);

 const toggle=async(id:string,enabled:boolean)=>{
  setBusy(id);
  try{
   await setPluginEnabled(id,enabled,getMonaco()??undefined);
  }catch(error){
   console.error('[plugins] failed to change plugin state',id,error);
  }finally{
   setBusy(null);
   refresh(v=>v+1);
  }
 };

 return <div>
  <div className="st-note">Manage registered extensions. Existing IDE features remain built-in and independent of plugins.</div>
  {records.map(r=>{
   const Icon=r.manifest.icon==='code-2'?Code2:Puzzle;
   const actionLabel=busy===r.manifest.id?'Working…':r.state==='enabled'?'Disable':r.state==='error'?'Retry':'Enable';
   return <section key={r.manifest.id} className="st-section">
    <div className="st-title">
     <Icon size={18} aria-hidden="true"/>
     <b>{r.manifest.name}</b>
     <span className="st-badge">{r.manifest.version}</span>
     <span className="st-badge" aria-live="polite">{r.state}</span>
    </div>
    <div className="st-desc">{r.manifest.description}</div>
    <div className="st-note">Publisher: {r.manifest.publisher} · API: {r.manifest.apiVersion} · {r.manifest.kind}</div>
    <div className="st-note">Permissions: {r.manifest.permissions.join(', ')||'None'}</div>
    {r.error&&<div className="st-error" role="alert">{r.error}</div>}
    <div className="st-toolbar">
     <Button disabled={busy===r.manifest.id} onClick={()=>void toggle(r.manifest.id,r.state!=='enabled')}>{actionLabel}</Button>
     {r.state==='error'&&<Button variant="secondary" disabled={busy===r.manifest.id} onClick={()=>void toggle(r.manifest.id,false)}>Disable</Button>}
    </div>
    {r.manifest.id==='com.kekenik.opengl-shader-tools'&&<details className="st-note"><summary>View README</summary><pre className="st-pre">{shaderReadme}</pre></details>}
   </section>
  })}
  {getPlugins().length===0&&<div className="st-note">No plugins registered.</div>}
  <div className="st-note">V1 executes trusted bundled modules only. Community package installation, isolated third-party runtime, marketplace, updates and uninstall are not yet exposed. See docs/PLUGINS.md.</div>
 </div>;
}
