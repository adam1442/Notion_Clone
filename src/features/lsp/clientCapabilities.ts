const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);

export const STANDARD_TOKEN_TYPES = [
  'namespace', 'type', 'class', 'enum', 'interface', 'struct', 'typeParameter', 'parameter', 'variable', 'property', 'enumMember',
  'event', 'function', 'method', 'macro', 'keyword', 'modifier', 'comment', 'string', 'number', 'regexp', 'operator', 'decorator',
];
export const STANDARD_TOKEN_MODIFIERS = ['declaration', 'definition', 'readonly', 'static', 'deprecated', 'abstract', 'async', 'modification', 'documentation', 'defaultLibrary'];

/** Advertises exactly what the adapters in `adapters/` implement. */
export function buildClientCapabilities(extraTokenTypes: readonly string[] = []): Record<string, unknown> {
  const dyn = { dynamicRegistration: true };
  return {
    /** csharp-ls: serve decompiled metadata under csharp:/ URIs (fetched via csharp/metadata). */
    experimental: { csharp: { metadataUris: true } },
    general: { positionEncodings: ['utf-16'], regularExpressions: { engine: 'ECMAScript' }, markdown: { parser: 'marked' }, staleRequestSupport: { cancel: true, retryOnContentModified: [] } },
    window: { workDoneProgress: true, showMessage: { messageActionItem: { additionalPropertiesSupport: false } }, showDocument: { support: true } },
    workspace: {
      applyEdit: true,
      workspaceEdit: { documentChanges: true, resourceOperations: ['create', 'rename', 'delete'], failureHandling: 'abort', normalizesLineEndings: false, changeAnnotationSupport: { groupsOnLabel: false } },
      didChangeConfiguration: dyn,
      didChangeWatchedFiles: { dynamicRegistration: true, relativePatternSupport: false },
      symbol: { dynamicRegistration: true, symbolKind: { valueSet: range(26) }, resolveSupport: { properties: ['location.range'] } },
      executeCommand: dyn,
      workspaceFolders: true,
      configuration: true,
      semanticTokens: { refreshSupport: true },
      inlayHint: { refreshSupport: true },
      diagnostics: { refreshSupport: true },
      codeLens: { refreshSupport: true },
    },
    textDocument: {
      synchronization: { dynamicRegistration: true, willSave: false, willSaveWaitUntil: false, didSave: true },
      completion: {
        dynamicRegistration: true,
        contextSupport: true,
        insertTextMode: 2,
        completionItem: {
          snippetSupport: true, commitCharactersSupport: true, documentationFormat: ['markdown', 'plaintext'], deprecatedSupport: true,
          preselectSupport: true, tagSupport: { valueSet: [1] }, insertReplaceSupport: true, resolveSupport: { properties: ['documentation', 'detail', 'additionalTextEdits', 'command'] },
          insertTextModeSupport: { valueSet: [1, 2] }, labelDetailsSupport: true,
        },
        completionItemKind: { valueSet: range(25) },
        completionList: { itemDefaults: ['commitCharacters', 'editRange', 'insertTextFormat', 'insertTextMode'] },
      },
      hover: { dynamicRegistration: true, contentFormat: ['markdown', 'plaintext'] },
      signatureHelp: {
        dynamicRegistration: true,
        signatureInformation: { documentationFormat: ['markdown', 'plaintext'], parameterInformation: { labelOffsetSupport: true }, activeParameterSupport: true },
        contextSupport: true,
      },
      declaration: { dynamicRegistration: true, linkSupport: true },
      definition: { dynamicRegistration: true, linkSupport: true },
      typeDefinition: { dynamicRegistration: true, linkSupport: true },
      implementation: { dynamicRegistration: true, linkSupport: true },
      references: dyn,
      documentHighlight: dyn,
      documentSymbol: { dynamicRegistration: true, symbolKind: { valueSet: range(26) }, hierarchicalDocumentSymbolSupport: true, tagSupport: { valueSet: [1] }, labelSupport: true },
      codeAction: {
        dynamicRegistration: true,
        isPreferredSupport: true,
        disabledSupport: true,
        dataSupport: true,
        resolveSupport: { properties: ['edit', 'command'] },
        codeActionLiteralSupport: { codeActionKind: { valueSet: ['', 'quickfix', 'refactor', 'refactor.extract', 'refactor.inline', 'refactor.rewrite', 'source', 'source.organizeImports', 'source.fixAll'] } },
      },
      codeLens: dyn,
      callHierarchy: dyn,
      typeHierarchy: dyn,
      documentLink: { dynamicRegistration: true, tooltipSupport: true },
      formatting: dyn,
      rangeFormatting: dyn,
      onTypeFormatting: dyn,
      rename: { dynamicRegistration: true, prepareSupport: true, prepareSupportDefaultBehavior: 1 },
      foldingRange: { dynamicRegistration: true, lineFoldingOnly: true, foldingRangeKind: { valueSet: ['comment', 'imports', 'region'] } },
      selectionRange: dyn,
      linkedEditingRange: dyn,
      publishDiagnostics: { relatedInformation: true, tagSupport: { valueSet: [1, 2] }, codeDescriptionSupport: true, dataSupport: true, versionSupport: true },
      diagnostic: { dynamicRegistration: true, relatedDocumentSupport: true },
      semanticTokens: {
        dynamicRegistration: true,
        requests: { range: true, full: { delta: true } },
        tokenTypes: [...STANDARD_TOKEN_TYPES, ...extraTokenTypes],
        tokenModifiers: STANDARD_TOKEN_MODIFIERS,
        formats: ['relative'],
        overlappingTokenSupport: false,
        multilineTokenSupport: false,
        serverCancelSupport: true,
        augmentsSyntaxTokens: true,
      },
      inlayHint: { dynamicRegistration: true, resolveSupport: { properties: ['tooltip', 'textEdits', 'label.tooltip', 'label.location', 'label.command'] } },
    },
  };
}
