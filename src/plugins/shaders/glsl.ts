import type * as Monaco from 'monaco-editor';
import type { IdePlugin } from '../api';
import { GLSL_BUILTINS, GLSL_CONSTANTS, GLSL_DIRECTIVES, GLSL_KEYWORDS, GLSL_SNIPPETS, GLSL_TYPES, GLSL_VERSIONS, STAGE_BUILTINS, shaderStageFromPath } from './catalog';
import { analyzeShader, collectSymbols, semanticTokens, toMarkers } from './analysis';

let languageRegistered=false;
const languageId='glsl';
const legend:Monaco.languages.SemanticTokensLegend={tokenTypes:['keyword','type','function','variable','string','number','comment','macro'],tokenModifiers:['declaration','defaultLibrary']};
const tokenProvider:Monaco.languages.IMonarchLanguage={
  defaultToken:'',tokenizer:{
    root:[
      [/\s+/,'white'],[/\/\/.*$/,'comment'],[/\/\*/,'comment','@comment'],
      [/#\s*[a-zA-Z_]\w*/,'keyword.directive'],
      [/[a-zA-Z_]\w*/,{cases:{'@keywords':'keyword','@types':'type','@default':'identifier'}}],
      [/0[xX][0-9a-fA-F]+[uU]?/,'number'],[/\d+(?:\.\d*)?(?:[eE][+-]?\d+)?[fFuU]?/,'number'],
      [/\.[0-9]+(?:[eE][+-]?\d+)?[fFuU]?/,'number'],
      [/\/[=]?|[=><!~?:&|+\-*%^]+/,'operator'],[/[{}()[\]]/,'@brackets'],[/[;,.]/,'delimiter'],
      [/"/,'string','@string'],[/'[^']*'/,'string']
    ],
    comment:[[/[^/*]+/,'comment'],[/\*\//,'comment','@pop'],[/[/*]/,'comment']],
    string:[[/[^"\\]+/,'string'],[/\\./,'string.escape'],[/"/,'string','@pop']]
  }
};
function languageOptions(monaco:typeof Monaco){
  return{comments:{lineComment:'//',blockComment:['/*','*/'] as [string,string]},brackets:[['{','}'],['[',']'],['(',')']] as [string,string][],autoClosingPairs:[{open:'{',close:'}'},{open:'[',close:']'},{open:'(',close:')'},{open:'"',close:'"'},{open:"'",close:"'"}],surroundingPairs:[{open:'{',close:'}'},{open:'[',close:']'},{open:'(',close:')'},{open:'"',close:'"'},{open:"'",close:"'"}],indentationRules:{increaseIndentPattern:/^(?!.*\/\/).*\{[^}]*$/,decreaseIndentPattern:/^\s*\}/}};
}
function registerDiagnostics(monaco:typeof Monaco, model:Monaco.editor.ITextModel):{dispose():void}{
  const owner='opengl-shader-tools';
  const update=()=>monaco.editor.setModelMarkers(model,owner,toMarkers(model,analyzeShader(model)));
  let timer:ReturnType<typeof setTimeout>|undefined;
  const schedule=()=>{if(timer)clearTimeout(timer);timer=setTimeout(update,120);};
  update();
  const content=model.onDidChangeContent(schedule);
  const dispose=model.onWillDispose(()=>monaco.editor.setModelMarkers(model,owner,[]));
  return{dispose(){if(timer)clearTimeout(timer);content.dispose();dispose.dispose();monaco.editor.setModelMarkers(model,owner,[]);}};
}
export const OpenGLShaderPlugin:IdePlugin={
  manifest:{id:'com.kekenik.opengl-shader-tools',name:'OpenGL Shader Tools',version:'2.0.0',publisher:'Kekenik',description:'Professional GLSL language intelligence: stage-aware completion, diagnostics, navigation, signatures, snippets and semantic highlighting.',icon:'code-2',readme:'src/plugins/shaders/README.md',apiVersion:1,kind:'builtin',permissions:['editor.languageProviders']},
  activate({monaco,subscriptions}){
    if(!languageRegistered){monaco.languages.register({id:languageId,extensions:['.glsl','.vert','.frag','.com','.geo','.geom','.tesc','.tese','.comp'],aliases:['GLSL','OpenGL Shading Language','OpenGL Shader']});languageRegistered=true;}
    subscriptions.add(monaco.languages.setMonarchTokensProvider(languageId,{...tokenProvider,keywords:GLSL_KEYWORDS,types:GLSL_TYPES} as Monaco.languages.IMonarchLanguage));
    subscriptions.add(monaco.languages.setLanguageConfiguration(languageId,languageOptions(monaco)));
    subscriptions.add(monaco.languages.registerCompletionItemProvider(languageId,{
      triggerCharacters:['.','#','(',' '],
      provideCompletionItems(model,position){
        const word=model.getWordUntilPosition(position);const range={startLineNumber:position.lineNumber,endLineNumber:position.lineNumber,startColumn:word.startColumn,endColumn:word.endColumn};
        const stage=shaderStageFromPath(model.uri.path);const line=model.getLineContent(position.lineNumber).slice(0,position.column-1);
        const suggestions:Monaco.languages.CompletionItem[]=[];const seen=new Set<string>();
        const add=(label:string,kind:Monaco.languages.CompletionItemKind,detail:string,insertText=label,sortText='2',documentation?:string,isSnippet=false)=>{if(seen.has(label))return;seen.add(label);suggestions.push({label,kind,detail,documentation,insertText,range,sortText,...(isSnippet?{insertTextRules:monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet}:{})});};
        if(/^\s*#\s*\w*$/.test(line)){for(const d of GLSL_DIRECTIVES)add(d,monaco.languages.CompletionItemKind.Keyword,'Preprocessor directive',' '+d,'0');}
        else if(/^\s*#\s*version\s+\w*$/.test(line)){for(const v of GLSL_VERSIONS)add(v,monaco.languages.CompletionItemKind.Value,'GLSL version profile',v,'0');}
        else{
          for(const s of collectSymbols(model.getValue()))add(s.name,s.kind==='function'?monaco.languages.CompletionItemKind.Function:monaco.languages.CompletionItemKind.Variable,s.detail,s.name,'0');
          for(const k of GLSL_KEYWORDS)add(k,monaco.languages.CompletionItemKind.Keyword,'GLSL keyword');
          for(const t of GLSL_TYPES)add(t,monaco.languages.CompletionItemKind.Class,'GLSL type');
          for(const [name,doc] of Object.entries(GLSL_BUILTINS))add(name,monaco.languages.CompletionItemKind.Function,doc.signature,name,'1',doc.description);
          for(const name of [...STAGE_BUILTINS[stage],...GLSL_CONSTANTS])add(name,monaco.languages.CompletionItemKind.Variable,'Built-in available to '+stage+' shaders');
          for(const snippet of GLSL_SNIPPETS){if(snippet.stage&&snippet.stage!==stage)continue;add(snippet.label,monaco.languages.CompletionItemKind.Snippet,snippet.detail,snippet.body,'0',undefined,true);}
        }
        return{suggestions};
      }
    }));
    subscriptions.add(monaco.languages.registerHoverProvider(languageId,{
      provideHover(model,position){
        const word=model.getWordAtPosition(position);if(!word)return null;
        const builtin=GLSL_BUILTINS[word.word];const symbol=collectSymbols(model.getValue()).find(s=>s.name===word.word);
        const stage=shaderStageFromPath(model.uri.path);
        const stageBuiltin=STAGE_BUILTINS[stage].includes(word.word);
        const content=builtin?'**'+word.word+'**\n\n`'+builtin.signature+'`\n\n'+builtin.description+(builtin.since?'\n\nSince GLSL '+builtin.since:''):symbol?'**'+symbol.name+'**\n\n`'+symbol.detail+'`':stageBuiltin?'**'+word.word+'**\n\nBuilt-in variable for the '+stage+' shader stage.':null;
        return content?{range:new monaco.Range(position.lineNumber,word.startColumn,position.lineNumber,word.endColumn),contents:[{value:content}]}:null;
      }
    }));
    subscriptions.add(monaco.languages.registerSignatureHelpProvider(languageId,{
      signatureHelpTriggerCharacters:['(',','],
      provideSignatureHelp(model,position){
        const before=model.getValueInRange({startLineNumber:1,startColumn:1,endLineNumber:position.lineNumber,endColumn:position.column});
        const match=before.match(/([A-Za-z_]\w*)\s*\(([^()]*)$/);if(!match)return null;
        const doc=GLSL_BUILTINS[match[1]];if(!doc)return null;
        const params=doc.signature.slice(doc.signature.indexOf('(')+1,-1).split(',').map(p=>p.trim()).filter(Boolean);
        const active=Math.max(0,match[2].split(',').length-1);
        return{value:{signatures:[{label:doc.signature,documentation:doc.description,parameters:params.map(p=>({label:p,documentation:p}))}],activeSignature:0,activeParameter:Math.min(active,Math.max(0,params.length-1))},dispose(){}};
      }
    }));
    subscriptions.add(monaco.languages.registerDefinitionProvider(languageId,{
      provideDefinition(model,position){const word=model.getWordAtPosition(position);if(!word)return null;const symbol=collectSymbols(model.getValue()).find(s=>s.name===word.word);if(!symbol)return null;const start=model.getPositionAt(symbol.nameOffset);const end=model.getPositionAt(symbol.nameOffset+symbol.nameLength);return{uri:model.uri,range:new monaco.Range(start.lineNumber,start.column,end.lineNumber,end.column)};}
    }));
    subscriptions.add(monaco.languages.registerReferenceProvider(languageId,{
      provideReferences(model,position){const word=model.getWordAtPosition(position);if(!word)return[];const re=new RegExp('\\b'+word.word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b','g');const locations:Monaco.languages.Location[]=[];for(const match of model.getValue().matchAll(re)){const offset=match.index??0;const start=model.getPositionAt(offset);const end=model.getPositionAt(offset+word.word.length);locations.push({uri:model.uri,range:new monaco.Range(start.lineNumber,start.column,end.lineNumber,end.column)});}return locations;}
    }));
    subscriptions.add(monaco.languages.registerDocumentSymbolProvider(languageId,{
      provideDocumentSymbols(model){return collectSymbols(model.getValue()).filter(s=>s.kind==='function').map(s=>{const start=model.getPositionAt(s.offset),end=model.getPositionAt(s.endOffset),name=model.getPositionAt(s.nameOffset);return{name:s.name,detail:s.detail,kind:monaco.languages.SymbolKind.Function,range:new monaco.Range(start.lineNumber,start.column,end.lineNumber,end.column),selectionRange:new monaco.Range(name.lineNumber,name.column,name.lineNumber,name.column+s.nameLength),tags:[]};});}
    }));
    subscriptions.add(monaco.languages.registerFoldingRangeProvider(languageId,{
      provideFoldingRanges(model){const ranges:Monaco.languages.FoldingRange[]=[];const stack:number[]=[];for(let i=1;i<=model.getLineCount();i++){const line=model.getLineContent(i);if(line.includes('{'))stack.push(i);if(line.includes('}')&&stack.length){const start=stack.pop()!;if(i>start)ranges.push({start,end:i,kind:monaco.languages.FoldingRangeKind.Region});}}return ranges;}
    }));
    subscriptions.add(monaco.languages.registerDocumentSemanticTokensProvider(languageId,{
      getLegend:()=>legend,provideDocumentSemanticTokens(model){return{data:semanticTokens(model,legend),resultId:String(model.getVersionId())};},releaseDocumentSemanticTokens(){}
    }));
    for(const model of monaco.editor.getModels())if(model.getLanguageId()===languageId)subscriptions.add(registerDiagnostics(monaco,model));
    subscriptions.add(monaco.editor.onDidCreateModel(model=>{if(model.getLanguageId()===languageId)subscriptions.add(registerDiagnostics(monaco,model));}));
  },
};
