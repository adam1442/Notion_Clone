'use strict';
// Runs in a sandboxed worker: no DOM, no network, no file system. Everything goes through `ctx`.
exports.activate = function activate(ctx) {
  ctx.subscriptions.push(
    ctx.commands.register('__ID__.hello', function () {
      ctx.log.info('hello command executed');
      return ctx.window.showInformation('Hello from __NAME__!');
    }),
  );
};

exports.deactivate = function deactivate() {};
