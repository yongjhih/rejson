import {
  HighlightStyle,
  ensureSyntaxTree,
  foldEffect,
  foldable,
  unfoldAll,
} from '@codemirror/language';
import type { StateEffect } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { Vim } from '@replit/codemirror-vim';

export type EditorViewHandle = { current: EditorView | null };

/** Fold every top-level child range so the root keys stay visible. */
export function foldAllChildren(view: EditorView): void {
  const { state } = view;
  ensureSyntaxTree(state, state.doc.length, 500);
  const effects: StateEffect<unknown>[] = [];
  let skipUntil = -1;
  for (let i = 2; i <= state.doc.lines; i++) {
    const line = state.doc.line(i);
    if (line.from < skipUntil) continue;
    const range = foldable(state, line.from, line.to);
    if (range) {
      effects.push(foldEffect.of(range));
      skipUntil = range.to;
    }
  }
  if (effects.length > 0) view.dispatch({ effects });
}

export function unfoldEverything(view: EditorView): void {
  unfoldAll(view);
}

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
