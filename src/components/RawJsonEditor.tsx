import { useEffect, useRef } from 'react';
import { EditorState, Compartment } from '@codemirror/state';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  rectangularSelection,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { json } from '@codemirror/lang-json';
import {
  bracketMatching,
  syntaxHighlighting,
  foldGutter,
  foldKeymap,
} from '@codemirror/language';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { vim, getCM } from '@replit/codemirror-vim';
import {
  primerHighlightStyle,
  registerVimWriteHandler,
  type EditorViewHandle,
} from '@/components/codemirror-shared';

export type VimModeState = 'normal' | 'insert' | 'visual' | 'replace';

interface RawJsonEditorProps {
  value: string;
  onChange: (next: string) => void;
  vimEnabled: boolean;
  onVimModeChange: (mode: VimModeState) => void;
  onFormatRequest: () => void;
  ariaLabel: string;
  editorViewRef?: EditorViewHandle;
}

export function RawJsonEditor({
  value,
  onChange,
  vimEnabled,
  onVimModeChange,
  onFormatRequest,
  ariaLabel,
  editorViewRef,
}: RawJsonEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const vimCompartmentRef = useRef(new Compartment());
  const ariaCompartmentRef = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onVimModeChangeRef = useRef(onVimModeChange);
  const onFormatRef = useRef(onFormatRequest);
  const isExternalSyncRef = useRef(false);

  onChangeRef.current = onChange;
  onVimModeChangeRef.current = onVimModeChange;
  onFormatRef.current = onFormatRequest;

  useEffect(() => {
    if (!containerRef.current) return;

    const state = EditorState.create({
      doc: value,
      extensions: [
        vimCompartmentRef.current.of([]),
        ariaCompartmentRef.current.of(
          EditorView.contentAttributes.of({ 'aria-label': ariaLabel })
        ),
        lineNumbers(),
        foldGutter(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        drawSelection(),
        rectangularSelection(),
        bracketMatching(),
        highlightSelectionMatches(),
        json(),
        syntaxHighlighting(primerHighlightStyle),
        EditorView.lineWrapping,
        keymap.of([
          ...defaultKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...searchKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !isExternalSyncRef.current) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: containerRef.current,
    });
    viewRef.current = view;
    if (editorViewRef) editorViewRef.current = view;
    const unregisterWrite = registerVimWriteHandler(view, () =>
      onFormatRef.current()
    );

    return () => {
      unregisterWrite();
      view.destroy();
      viewRef.current = null;
      if (editorViewRef) editorViewRef.current = null;
    };
    // Initialize CodeMirror once; value, vimEnabled, and ariaLabel sync via dedicated effects
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: ariaCompartmentRef.current.reconfigure(
        EditorView.contentAttributes.of({ 'aria-label': ariaLabel })
      ),
    });
  }, [ariaLabel]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: vimCompartmentRef.current.reconfigure(
        vimEnabled ? vim({ status: true }) : []
      ),
    });
    if (!vimEnabled) return;

    onVimModeChangeRef.current('normal');
    const cm = getCM(view);
    if (!cm) return;

    const handleModeChange = (evt: { mode?: string }) => {
      const m = evt?.mode;
      if (m === 'insert') onVimModeChangeRef.current('insert');
      else if (m === 'visual') onVimModeChangeRef.current('visual');
      else if (m === 'replace') onVimModeChangeRef.current('replace');
      else onVimModeChangeRef.current('normal');
    };
    cm.on('vim-mode-change', handleModeChange);
    return () => {
      cm.off('vim-mode-change', handleModeChange);
    };
  }, [vimEnabled]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current === value) return;
    isExternalSyncRef.current = true;
    view.dispatch({
      changes: { from: 0, to: current.length, insert: value },
    });
    isExternalSyncRef.current = false;
  }, [value]);

  return (
    <div
      ref={containerRef}
      className="rejson-cm-host h-full w-full overflow-hidden focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring"
    />
  );
}
