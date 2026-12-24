'use strict';
const KEYWORDS = { say: 'Prints a message.', let: 'Declares a variable.', if: 'Conditional.', end: 'Closes a block.' };

exports.activate = function activate(ctx) {
  ctx.subscriptions.push(
    ctx.languages.registerCompletionItemProvider('__LANG__', {
      provideCompletionItems() {
        return Object.keys(KEYWORDS).map(function (word) {
          return { label: word, kind: 'keyword', detail: 'keyword', documentation: KEYWORDS[word] };
        });
      },
    }),
    ctx.languages.registerHoverProvider('__LANG__', {
      provideHover(doc, position) {
        const line = doc.getText().split('\n')[position.line - 1] || '';
        const before = line.slice(0, position.column - 1).match(/[A-Za-z_]*$/);
        const after = line.slice(position.column - 1).match(/^[A-Za-z_]*/);
        const word = (before ? before[0] : '') + (after ? after[0] : '');
        return KEYWORDS[word] ? { contents: ['**' + word + '** — ' + KEYWORDS[word]] } : undefined;
      },
    }),
  );
};
