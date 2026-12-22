import { HighlightStyle } from '@codemirror/language';
import type { EditorView } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { Vim } from '@replit/codemirror-vim';

export const primerHighlightStyle = HighlightStyle.define([
  { tag: tags.propertyName, color: 'var(--primary-text)', fontWeight: '500' },
  { tag: tags.string, color: 'var(--codec-json)' },
  { tag: tags.number, color: 'var(--codec-b64)' },
  { tag: tags.bool, color: 'var(--codec-dirty)', fontWeight: '600' },
  { tag: tags.null, color: 'var(--codec-jwt)', fontWeight: '600' },
  { tag: tags.punctuation, color: 'var(--muted-foreground)' },
]);

const writeHandlers = new WeakMap<EditorView, () => void>();
let exRegistered = false;

export function registerVimWriteHandler(
  view: EditorView,
  handler: () => void
): () => void {
  writeHandlers.set(view, handler);
  if (!exRegistered) {
    exRegistered = true;
    Vim.defineEx('write', 'w', (cm: { cm6?: EditorView }) => {
      const targetView = cm?.cm6;
      if (targetView) {
        writeHandlers.get(targetView)?.();
      }
    });
  }
  return () => {
    writeHandlers.delete(view);
  };
}
