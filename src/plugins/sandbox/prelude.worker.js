/*
 * Kekenik plugin sandbox prelude (Tier C).
 *
 * This file is plain JavaScript that is *concatenated* in front of the plugin's own source and started as a blob
 * Worker (CSP `worker-src blob:`). There is no eval / Function constructor anywhere. A worker created from a blob
 * inherits the creator's CSP, so `connect-src` (no network) applies to it as well; the lock-down below is a second layer.
 *
 * Protocol: see src/plugins/sandbox/rpc.ts (k: req | res | err | ntf | cancel).
 */
(function (global) {
  'use strict';

  var post = global.postMessage.bind(global);

  /* ---- lock-down: remove ambient authority before the plugin code runs ---------------------------------- */
  var BLOCKED = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'Worker', 'SharedWorker', 'BroadcastChannel', 'indexedDB', 'caches', 'WebTransport', 'postMessage'];
  function blocked(name) {
    return function () {
      throw new Error(name + ' is not available to Kekenik plugins');
    };
  }
  BLOCKED.forEach(function (name) {
    for (var o = global; o; o = Object.getPrototypeOf(o)) {
      try {
        if (Object.prototype.hasOwnProperty.call(o, name)) {
          Object.defineProperty(o, name, { value: blocked(name), writable: false, configurable: false });
        }
      } catch (e) {
        /* non-configurable in this engine: the CSP still blocks it */
      }
    }
  });

  /* ---- RPC ------------------------------------------------------------------------------------------------ */
  var nextId = 1;
  var pending = Object.create(null);
  var inflight = Object.create(null);
  var requestHandlers = Object.create(null);
  var notificationHandlers = Object.create(null);

  function CancelSource() {
    this.cancelled = false;
    this.listeners = [];
    var self = this;
    this.token = {
      get isCancellationRequested() {
        return self.cancelled;
      },
      onCancellationRequested: function (fn) {
        if (self.cancelled) {
          fn();
          return { dispose: function () {} };
        }
        self.listeners.push(fn);
        return {
          dispose: function () {
            var i = self.listeners.indexOf(fn);
            if (i >= 0) self.listeners.splice(i, 1);
          },
        };
      },
    };
  }
  CancelSource.prototype.cancel = function () {
    if (this.cancelled) return;
    this.cancelled = true;
    var list = this.listeners.slice();
    this.listeners = [];
    list.forEach(function (fn) {
      try {
        fn();
      } catch (e) {}
    });
  };

  function request(method, params) {
    return new Promise(function (resolve, reject) {
      var id = nextId++;
      pending[id] = { resolve: resolve, reject: reject };
      post({ k: 'req', id: id, m: method, p: params });
    });
  }
  function notify(method, params) {
    post({ k: 'ntf', m: method, p: params });
  }

  function handleRequest(msg) {
    var handler = requestHandlers[msg.m];
    if (!handler) {
      post({ k: 'err', id: msg.id, e: { message: 'Unknown method "' + msg.m + '"', code: 'method-not-found' } });
      return;
    }
    var source = new CancelSource();
    inflight[msg.id] = source;
    Promise.resolve()
      .then(function () {
        return handler(msg.p, source.token);
      })
      .then(
        function (result) {
          post({ k: 'res', id: msg.id, r: result === undefined ? null : result });
        },
        function (error) {
          post({ k: 'err', id: msg.id, e: { message: String((error && error.message) || error), code: 'error' } });
        }
      )
      .then(function () {
        delete inflight[msg.id];
      });
  }

  global.onmessage = function (event) {
    var msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.k === 'req') handleRequest(msg);
    else if (msg.k === 'res' && pending[msg.id]) {
      pending[msg.id].resolve(msg.r);
      delete pending[msg.id];
    } else if (msg.k === 'err' && pending[msg.id]) {
      pending[msg.id].reject(new Error(msg.e && msg.e.message));
      delete pending[msg.id];
    } else if (msg.k === 'ntf') {
      var fn = notificationHandlers[msg.m];
      if (fn) {
        try {
          fn(msg.p);
        } catch (e) {}
      }
    } else if (msg.k === 'cancel' && inflight[msg.id]) inflight[msg.id].cancel();
  };

  /* ---- documents mirrored from the host ------------------------------------------------------------------- */
  var docs = Object.create(null);
  var activeUri = null;
  var editorListeners = { open: [], change: [], close: [] };
  var subscribed = false;

  function makeDoc(info) {
    var lines = null;
    var text = info.text;
    return {
      uri: info.uri,
      path: info.path,
      languageId: info.languageId,
      version: info.version,
      get lineCount() {
        lines = lines || text.split(/\r\n|\r|\n/);
        return lines.length;
      },
      getText: function () {
        return text;
      },
      lineAt: function (n) {
        lines = lines || text.split(/\r\n|\r|\n/);
        return lines[n - 1] || '';
      },
    };
  }
  function fire(kind, doc) {
    editorListeners[kind].slice().forEach(function (fn) {
      try {
        fn(doc);
      } catch (e) {
        log('error', 'document listener failed: ' + (e && e.message));
      }
    });
  }
  notificationHandlers['doc.open'] = function (info) {
    docs[info.uri] = makeDoc(info);
    fire('open', docs[info.uri]);
  };
  notificationHandlers['doc.change'] = function (info) {
    docs[info.uri] = makeDoc(info);
    fire('change', docs[info.uri]);
  };
  notificationHandlers['doc.close'] = function (info) {
    var doc = docs[info.uri];
    delete docs[info.uri];
    if (doc) fire('close', doc);
  };
  notificationHandlers['doc.active'] = function (info) {
    activeUri = info.uri;
  };

  /* ---- context ---------------------------------------------------------------------------------------------- */
  var providers = Object.create(null);
  var nextProvider = 1;
  var commandHandlers = Object.create(null);
  var settingValues = {};
  var settingListeners = Object.create(null);
  var module_ = null;
  var factory = null;
  var store = null;

  function log(level, message) {
    notify('log', { level: level, message: String(message) });
  }
  function disposable(fn) {
    var done = false;
    return {
      dispose: function () {
        if (done) return;
        done = true;
        fn();
      },
    };
  }
  function makeStore() {
    var items = [];
    return {
      add: function (d) {
        items.push(d);
        return d;
      },
      dispose: function () {
        var list = items.splice(0, items.length);
        list.forEach(function (d) {
          try {
            d.dispose();
          } catch (e) {}
        });
      },
    };
  }

  function registerProvider(kind, selector, impl, options) {
    var id = nextProvider++;
    providers[id] = impl;
    notify('languages.registerProvider', { kind: kind, selector: selector, providerId: id, options: options || {} });
    return disposable(function () {
      delete providers[id];
      notify('languages.unregister', { providerId: id });
    });
  }

  function statusBarItem(options) {
    var handle = nextProvider++;
    var state = { text: '', tooltip: undefined, command: undefined };
    notify('statusBar.create', { handle: handle, options: options });
    function push() {
      notify('statusBar.update', { handle: handle, text: state.text, tooltip: state.tooltip, command: state.command });
    }
    return {
      get text() { return state.text; },
      set text(v) { state.text = String(v); push(); },
      get tooltip() { return state.tooltip; },
      set tooltip(v) { state.tooltip = v === undefined ? undefined : String(v); push(); },
      get command() { return state.command; },
      set command(v) { state.command = v; push(); },
      show: function () { notify('statusBar.visibility', { handle: handle, visible: true }); },
      hide: function () { notify('statusBar.visibility', { handle: handle, visible: false }); },
      dispose: function () { notify('statusBar.dispose', { handle: handle }); },
    };
  }

  function eventOf(kind) {
    return function (listener) {
      if (!subscribed) {
        subscribed = true;
        notify('editor.subscribe', {});
      }
      editorListeners[kind].push(listener);
      return disposable(function () {
        var i = editorListeners[kind].indexOf(listener);
        if (i >= 0) editorListeners[kind].splice(i, 1);
      });
    };
  }

  function buildContext(init) {
    var subscriptions = makeStore();
    store = subscriptions;
    settingValues = init.settings || {};
    var languages = {
      registerLanguage: function (language) {
        notify('languages.registerLanguage', language);
        return disposable(function () { notify('languages.unregisterLanguage', { id: language.id }); });
      },
      registerSmartTyping: function (languageId, options) {
        notify('languages.registerSmartTyping', { languageId: languageId, options: options || {} });
        return disposable(function () { notify('languages.unregisterSmartTyping', { languageId: languageId }); });
      },
      createDiagnosticCollection: function (name) {
        return {
          name: name,
          set: function (uri, diagnostics) { notify('diagnostics.set', { name: name, uri: uri, diagnostics: diagnostics }); },
          delete: function (uri) { notify('diagnostics.delete', { name: name, uri: uri }); },
          clear: function () { notify('diagnostics.clear', { name: name }); },
          dispose: function () { notify('diagnostics.dispose', { name: name }); },
        };
      },
    };
    [
      ['registerCompletionItemProvider', 'completion'], ['registerHoverProvider', 'hover'],
      ['registerSignatureHelpProvider', 'signatureHelp'], ['registerDefinitionProvider', 'definition'],
      ['registerReferenceProvider', 'references'], ['registerRenameProvider', 'rename'],
      ['registerDocumentSymbolProvider', 'documentSymbols'], ['registerFoldingRangeProvider', 'foldingRanges'],
      ['registerSelectionRangeProvider', 'selectionRanges'], ['registerDocumentSemanticTokensProvider', 'semanticTokens'],
      ['registerCodeActionProvider', 'codeActions'], ['registerDocumentFormattingProvider', 'formatting'],
      ['registerInlayHintsProvider', 'inlayHints'], ['registerColorProvider', 'colors'],
      ['registerDocumentHighlightProvider', 'documentHighlights'],
    ].forEach(function (pair) {
      languages[pair[0]] = function (selector, impl) {
        var options = {};
        if (impl && impl.triggerCharacters) options.triggerCharacters = impl.triggerCharacters;
        if (impl && impl.legend) options.legend = impl.legend;
        return registerProvider(pair[1], selector, impl, options);
      };
    });
    var showMessage = function (level) {
      return function (message) {
        return request('window.show', { level: level, message: String(message), actions: Array.prototype.slice.call(arguments, 1).map(String) }).then(function (r) {
          return r === null ? undefined : r;
        });
      };
    };
    return {
      subscriptions: subscriptions,
      manifest: init.manifest,
      extensionPath: init.extensionPath,
      storage: {
        get: function (key) { return request('storage.get', { key: key }).then(function (v) { return v === null ? undefined : v; }); },
        set: function (key, value) { return request('storage.set', { key: key, value: value }).then(function () {}); },
        delete: function (key) { return request('storage.delete', { key: key }).then(function () {}); },
        keys: function () { return request('storage.keys', {}); },
      },
      log: {
        info: function (m) { log('info', m); },
        warn: function (m) { log('warn', m); },
        error: function (m) { log('error', m); },
      },
      commands: {
        register: function (id, handler) {
          commandHandlers[id] = handler;
          notify('commands.register', { id: id });
          return disposable(function () {
            delete commandHandlers[id];
            notify('commands.unregister', { id: id });
          });
        },
        execute: function (id) { return request('commands.execute', { id: id, args: Array.prototype.slice.call(arguments, 1) }); },
      },
      settings: {
        get: function (key) { return settingValues[key]; },
        onDidChange: function (key, listener) {
          (settingListeners[key] = settingListeners[key] || []).push(listener);
          return disposable(function () {
            var list = settingListeners[key] || [];
            var i = list.indexOf(listener);
            if (i >= 0) list.splice(i, 1);
          });
        },
      },
      window: {
        showInformation: showMessage('info'),
        showWarning: showMessage('warning'),
        showError: showMessage('error'),
        statusBar: { createItem: statusBarItem },
      },
      workspace: {
        rootPath: init.rootPath,
        readFile: function (path) { return request('workspace.readFile', { path: path }); },
      },
      languages: languages,
      editor: {
        onDidOpenDocument: eventOf('open'),
        onDidChangeDocument: eventOf('change'),
        onDidCloseDocument: eventOf('close'),
        getActiveDocument: function () { return activeUri ? docs[activeUri] : undefined; },
      },
    };
  }

  notificationHandlers['settings.changed'] = function (info) {
    settingValues[info.key] = info.value;
    (settingListeners[info.key] || []).slice().forEach(function (fn) {
      try { fn(info.value); } catch (e) { log('error', 'settings listener failed: ' + (e && e.message)); }
    });
  };

  /* ---- host -> plugin requests ---------------------------------------------------------------------------- */
  requestHandlers['activate'] = function (init) {
    var mod = { exports: {} };
    factory(mod, mod.exports);
    module_ = mod.exports && typeof mod.exports === 'object' || typeof mod.exports === 'function' ? mod.exports : {};
    if (typeof module_.activate !== 'function') throw new Error('The plugin does not export an activate(ctx) function');
    return module_.activate(buildContext(init));
  };
  requestHandlers['deactivate'] = function () {
    return Promise.resolve(module_ && typeof module_.deactivate === 'function' ? module_.deactivate() : undefined).then(function () {
      if (store) store.dispose();
    });
  };
  requestHandlers['command.invoke'] = function (p) {
    var fn = commandHandlers[p.id];
    if (!fn) throw new Error('Command "' + p.id + '" is not registered');
    return fn.apply(null, p.args || []);
  };
  requestHandlers['provider.call'] = function (p, token) {
    var impl = providers[p.providerId];
    if (!impl) throw new Error('Provider ' + p.providerId + ' is gone');
    var fn = impl[p.method];
    if (typeof fn !== 'function') throw new Error('Provider has no method ' + p.method);
    var args = [];
    if (p.doc) {
      var doc = docs[p.doc.uri];
      if (!doc || doc.version !== p.doc.version) throw new Error('document-out-of-sync');
      args.push(doc);
    }
    return fn.apply(impl, args.concat(p.args || [], [token]));
  };

  /* Entry point used by the host-generated wrapper: __kekenik_define(function (module, exports) { <plugin source> }) */
  global.__kekenik_define = function (f) {
    factory = f;
  };
})(self);
