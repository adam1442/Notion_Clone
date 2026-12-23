import type * as Monaco from 'monaco-editor';
import { GLSL_BUILTINS, GLSL_KEYWORDS, GLSL_TYPES, STAGE_BUILTINS, shaderStageFromPath } from './catalog';

export interface ShaderSymbol {
  name: string;
  detail: string;
  kind: 'variable' | 'function' | 'type';
  offset: number;
  endOffset: number;
  nameOffset: number;
  nameLength: number;
}
export interface ShaderToken { value: string; offset: number; length: number; kind: 'identifier'|'number'|'string'|'comment'|'operator'|'punctuation'; }
export interface ShaderDiagnostic { message: string; severity: Monaco.MarkerSeverity; code: string; start: number; end: number; }

export function lex(source: string): ShaderToken[] {
  const out: ShaderToken[] = [];
  let i = 0;
  while (i < source.length) {
    const start = i, c = source[i], n = source[i + 1];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && n === '/') { i += 2; while (i < source.length && source[i] !== '\n') i++; out.push({ value: source.slice(start,i), offset:start,length:i-start,kind:'comment' }); continue; }
    if (c === '/' && n === '*') { i += 2; while (i < source.length && !(source[i] === '*' && source[i+1] === '/')) i++; i = Math.min(source.length, i + 2); out.push({ value:source.slice(start,i),offset:start,length:i-start,kind:'comment' }); continue; }
    if (c === '"' || c === "'") { const quote=c; i++; while(i<source.length){ if(source[i]==='\\'){i+=2;continue;} if(source[i++]===quote)break; } out.push({value:source.slice(start,i),offset:start,length:i-start,kind:'string'});continue; }
    if (/[A-Za-z_]/.test(c)) { i++; while(i<source.length && /[A-Za-z0-9_]/.test(source[i]))i++;out.push({value:source.slice(start,i),offset:start,length:i-start,kind:'identifier'});continue; }
    if (/[0-9]/.test(c) || (c==='.' && /[0-9]/.test(n??''))) { i++;while(i<source.length && /[A-Za-z0-9_.+-]/.test(source[i])){if((source[i]==='+'||source[i]==='-')&&!/[eEpP]/.test(source[i-1]??''))break;i++;}out.push({value:source.slice(start,i),offset:start,length:i-start,kind:'number'});continue; }
    i++; if ('{}[]();,.'.includes(c)) out.push({value:c,offset:start,length:1,kind:'punctuation'}); else out.push({value:c,offset:start,length:1,kind:'operator'});
  }
  return out;
}

export function collectSymbols(source: string): ShaderSymbol[] {
  const tokens = lex(source).filter(t => t.kind !== 'comment' && t.kind !== 'string');
  const out: ShaderSymbol[] = [];
  const typeSet = new Set(GLSL_TYPES);
  for (let i=0;i<tokens.length;i++) {
    const t=tokens[i];
    if (t.kind!=='identifier') continue;
    // Function declaration/definition: return-type name (parameters) { ... }
    if (i>=1 && typeSet.has(tokens[i-1].value) && tokens[i+1]?.value==='(') {
      let depth=0, close=-1;
      for(let j=i+1;j<tokens.length;j++){if(tokens[j].value==='(')depth++;else if(tokens[j].value===')'&&--depth===0){close=j;break;}}
      if(close>0 && (tokens[close+1]?.value==='{'||tokens[close+1]?.value===';')) {
        const end=tokens[close+1].offset+tokens[close+1].length;
        out.push({name:t.value,detail:source.slice(tokens[i-1].offset,end).trim(),kind:'function',offset:tokens[i-1].offset,endOffset:end,nameOffset:t.offset,nameLength:t.length});
        continue;
      }
    }
    // Global/interface declarations, including layout and precision qualifiers.
    if (i>=1 && (typeSet.has(tokens[i-1].value) || ['in','out','uniform','const','buffer','attribute','varying'].includes(tokens[i-1].value))) {
      if (tokens[i+1]?.value==='(') continue;
      if (tokens[i+1]?.value===';'||tokens[i+1]?.value==='='||tokens[i+1]?.value==='['||tokens[i+1]?.value===',') {
        out.push({name:t.value,detail:source.slice(Math.max(0,t.offset-32),Math.min(source.length,t.offset+t.length+24)).trim(),kind:'variable',offset:t.offset,endOffset:t.offset+t.length,nameOffset:t.offset,nameLength:t.length});
      }
    }
  }
  const seen=new Set<string>();
  return out.filter(s=>{const key=s.kind+':'+s.name+':'+s.nameOffset;if(seen.has(key))return false;seen.add(key);return true;});
}

export function analyzeShader(model: Monaco.editor.ITextModel): ShaderDiagnostic[] {
  const source=model.getValue();
  if(source.length>500_000 || model.getLineCount()>8_000)return [];
  const tokens=lex(source);
  const diagnostics:ShaderDiagnostic[]=[];
  const stack:{value:string;offset:number}[]=[];
  const pairs:Record<string,string>={')':'(',']':'[','}':'{'};
  for(const t of tokens){
    if(t.kind!=='punctuation')continue;
    if('([{'.includes(t.value))stack.push({value:t.value,offset:t.offset});
    else if(')]}'.includes(t.value)){
      const top=stack[stack.length-1];
      if(!top || top.value!==pairs[t.value]) diagnostics.push({message:'Unmatched closing delimiter '+t.value+'.',severity:8,code:'glsl-unmatched-close',start:t.offset,end:t.offset+t.length});
      else stack.pop();
    }
  }
  for(const t of stack)diagnostics.push({message:'Unclosed delimiter '+t.value+'.',severity:8,code:'glsl-unclosed-delimiter',start:t.offset,end:t.offset+1});

  const stage=shaderStageFromPath(model.uri.path);
  const versionLines=[...source.matchAll(/^\s*#\s*version\s+([^\r\n]+)/gm)];
  if(versionLines.length>1)for(const m of versionLines.slice(1)){const offset=m.index??0;diagnostics.push({message:'A shader may contain only one #version directive.',severity:1,code:'glsl-duplicate-version',start:offset,end:offset+m[0].length});}
  const validVersions=new Set(['100','110','120','130','140','150','300','310','320','330','400','410','420','430','440','450','460']);
  if(versionLines[0]){
    const raw=versionLines[0][1].trim().replace(/\s+/g,' ');
    const parsed=raw.match(/^(\d{3,4})(?:\s+(?:core|compatibility|es))?$/);
    if(!parsed || !validVersions.has(parsed[1])){const offset=(versionLines[0].index??0)+versionLines[0][0].indexOf(versionLines[0][1]);diagnostics.push({message:'Unknown GLSL version profile. Use a version supported by the target OpenGL/OpenGL ES context.',severity:4,code:'glsl-unknown-version',start:offset,end:offset+versionLines[0][1].length});}
  }
  const allowed=new Set(STAGE_BUILTINS[stage]);
  const stageOnly=new Map<string,string>([
    ['gl_FragCoord','fragment'],['gl_FrontFacing','fragment'],['gl_FragDepth','fragment'],['gl_PointCoord','fragment'],
    ['gl_GlobalInvocationID','compute'],['gl_LocalInvocationID','compute'],['gl_WorkGroupID','compute'],['gl_NumWorkGroups','compute'],
    ['gl_InvocationID','geometry or tess-control'],['gl_TessCoord','tessellation-evaluation'],
  ]);
  for(const t of tokens){
    if(t.kind!=='identifier')continue;
    const expected=stageOnly.get(t.value);
    if(expected && stage!=='generic' && !expected.split(' or ').includes(stage) && !allowed.has(t.value)){
      const start=model.getPositionAt(t.offset),end=model.getPositionAt(t.offset+t.length);
      diagnostics.push({message:t.value+' is not available in the '+stage+' shader stage.',severity:8,code:'glsl-stage-builtin',start:t.offset,end:t.offset+t.length});
    }
  }
  if(['vertex','fragment','geometry','tess-control','tess-evaluation','compute'].includes(stage) && !/\bvoid\s+main\s*\(/.test(tokens.filter(t=>t.kind!=='comment'&&t.kind!=='string').map(t=>t.value).join(' '))){
    diagnostics.push({message:'This shader stage normally requires a void main() entry point.',severity:4,code:'glsl-missing-main',start:0,end:Math.min(source.length,1)});
  }
  return diagnostics;
}

export function toMarkers(model: Monaco.editor.ITextModel, diagnostics: ShaderDiagnostic[]): Monaco.editor.IMarkerData[] {
  return diagnostics.map(d=>{const start=model.getPositionAt(d.start),end=model.getPositionAt(Math.max(d.start+1,d.end));return{severity:d.severity,message:d.message,code:d.code,source:'OpenGL Shader Tools',startLineNumber:start.lineNumber,startColumn:start.column,endLineNumber:end.lineNumber,endColumn:end.column};});
}

export function semanticTokens(model: Monaco.editor.ITextModel, legend: Monaco.languages.SemanticTokensLegend): Uint32Array {
  const source=model.getValue();const tokens=lex(source);const symbols=collectSymbols(source);const declarations=new Set(symbols.map(s=>s.nameOffset));
  const keyword=new Set(GLSL_KEYWORDS),types=new Set(GLSL_TYPES),builtin=new Set(Object.keys(GLSL_BUILTINS));
  const out:{line:number;column:number;length:number;type:number;mods:number}[]=[];
  const add=(offset:number,length:number,name:string,mods=0)=>{const type=legend.tokenTypes.indexOf(name);if(type<0)return;const p=model.getPositionAt(offset);out.push({line:p.lineNumber-1,column:p.column-1,length,type,mods});};
  for(const t of tokens){
    if(t.kind==='comment'){let offset=t.offset;for(const part of t.value.split('\\n')){if(part.length)add(offset,part.length,'comment');offset+=part.length+1;}continue;}
    if(t.kind==='string'){add(t.offset,t.length,'string');continue;}
    if(t.kind==='number'){add(t.offset,t.length,'number');continue;}
    if(t.kind!=='identifier')continue;
    if(declarations.has(t.offset)){const s=symbols.find(x=>x.nameOffset===t.offset);add(t.offset,t.length,s?.kind==='function'?'function':'variable',1);continue;}
    if(keyword.has(t.value))add(t.offset,t.length,'keyword');
    else if(types.has(t.value))add(t.offset,t.length,'type');
    else if(t.value.startsWith('gl_'))add(t.offset,t.length,'variable',2);
    else if(builtin.has(t.value))add(t.offset,t.length,'function',2);
    else if(t.value[0]==='u'&&t.value.length>1)add(t.offset,t.length,'variable');
  }
  out.sort((a,b)=>a.line-b.line||a.column-b.column);
  const data:number[]=[];let line=0,column=0,lastEnd=-1;
  for(const t of out){if(t.length<=0||(t.line===line&&t.column<lastEnd))continue;const dl=t.line-line;data.push(dl,dl===0?t.column-column:t.column,t.length,t.type,t.mods);line=t.line;column=t.column;lastEnd=t.column+t.length;}
  return new Uint32Array(data);
}
