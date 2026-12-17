import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { LspWidget } from './widgets';

// Caret / EOL / encoding / indent / language / read-only / Persian widgets are registered by features/editor/register.ts.
statusBarWidgets.register({ id: 'lsp', title: 'Language Server', align: 'right', priority: 10, component: LspWidget });
