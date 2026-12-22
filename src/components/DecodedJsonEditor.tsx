import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Compartment,
  EditorState,
  RangeSetBuilder,
  StateEffect,
  StateField,
} from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  WidgetType,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { json } from '@codemirror/lang-json';
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  syntaxHighlighting,
} from '@codemirror/language';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { getCM, vim } from '@replit/codemirror-vim';
import {
  primerHighlightStyle,
  registerVimWriteHandler,
} from '@/components/codemirror-shared';
import {
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RotateCcw,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { VimModeState } from '@/components/RawJsonEditor';
import type {
  AstNode,
  CodecType,
  JwtSignStrategy,
  WrapperAstNode,
  WrapperCodecType,
} from '@/core/types';
import type { DecodedLineAnnotation } from '@/core/codec';
import type { TranslationStrings } from '@/i18n/translations';
import { cn } from '@/lib/utils';

interface DecodedJsonEditorProps {
  value: string;
  ast: AstNode;
  annotations: DecodedLineAnnotation[];
  onChange: (nextText: string) => void;
  decodedError: string | null;
  vimEnabled: boolean;
  onVimModeChange: (mode: VimModeState) => void;
  onFormatRequest: () => void;
  onJwtStrategyChange: (nodeId: string, strategy: JwtSignStrategy) => void;
  onJwtSecretChange: (nodeId: string, secret: string) => void;
  onOverrideCodec: (nodeId: string, codec: CodecType | null, rawValue?: string) => void;
  overrideCount: number;
  onResetOverrides: () => void;
  t: TranslationStrings;
}

class CodecBadgeWidget extends WidgetType {
  readonly codec: WrapperCodecType;
  readonly depth: number;
  readonly metaText: string;

  constructor(codec: WrapperCodecType, depth: number, metaText: string) {
    super();
    this.codec = codec;
    this.depth = depth;
    this.metaText = metaText;
  }

  eq(other: CodecBadgeWidget): boolean {
    return (
      other.codec === this.codec &&
      other.depth === this.depth &&
      other.metaText === this.metaText
    );
  }

  toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.className = `cm-codec-pill cm-codec-pill-${this.codec === 'escaped-json' ? 'json' : this.codec === 'jwt' ? 'jwt' : 'b64'}`;
    const label =
      this.codec === 'escaped-json'
        ? 'Escaped JSON'
        : this.codec === 'base64url'
          ? 'Base64URL'
          : this.codec === 'base64'
            ? 'Base64'
            : 'JWT';
    span.textContent = `${label} · D${this.depth} · ${this.metaText}`;
    span.setAttribute('aria-hidden', 'true');
    return span;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

const setAnnotationsEffect = StateEffect.define<DecodedLineAnnotation[]>();

function buildAnnotationDecorations(
  doc: EditorState['doc'],
  annotations: DecodedLineAnnotation[]
): DecorationSet {
  const lineDepth = new Map<number, number>();
  const lineWidget = new Map<number, DecodedLineAnnotation>();

  for (const ann of annotations) {
    const clampedDepth = Math.min(Math.max(ann.depth, 1), 3);
    for (let ln = ann.line; ln <= ann.endLine; ln++) {
      if (ln >= 1 && ln <= doc.lines) {
        const prev = lineDepth.get(ln) ?? 0;
        if (clampedDepth > prev) {
          lineDepth.set(ln, clampedDepth);
        }
      }
    }
    if (ann.line >= 1 && ann.line <= doc.lines) {
      const existing = lineWidget.get(ann.line);
      if (!existing || ann.depth > existing.depth) {
        lineWidget.set(ann.line, ann);
      }
    }
  }

  const builder = new RangeSetBuilder<Decoration>();
  for (let ln = 1; ln <= doc.lines; ln++) {
    const lineInfo = doc.line(ln);
    const depth = lineDepth.get(ln);
    if (depth) {
      builder.add(
        lineInfo.from,
        lineInfo.from,
        Decoration.line({ attributes: { class: `cm-strata-line-${depth}` } })
      );
    }
    const widgetAnn = lineWidget.get(ln);
    if (widgetAnn) {
      builder.add(
        lineInfo.to,
        lineInfo.to,
        Decoration.widget({
          widget: new CodecBadgeWidget(
            widgetAnn.codec,
            widgetAnn.depth,
            widgetAnn.metaText
          ),
          side: 1,
        })
      );
    }
  }
  return builder.finish();
}

const annotationsField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decorations, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setAnnotationsEffect)) {
        return buildAnnotationDecorations(tr.state.doc, effect.value);
      }
    }
    return decorations.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

function collectWrapperNodes(node: AstNode, out: WrapperAstNode[] = []): WrapperAstNode[] {
  if (node.kind === 'object') {
    for (const e of node.entries) collectWrapperNodes(e.node, out);
  } else if (node.kind === 'array') {
    for (const item of node.items) collectWrapperNodes(item, out);
  } else if (node.kind === 'wrapper') {
    out.push(node);
    if (node.child) collectWrapperNodes(node.child, out);
    if (node.jwtHeader) collectWrapperNodes(node.jwtHeader, out);
    if (node.jwtPayload) collectWrapperNodes(node.jwtPayload, out);
  }
  return out;
}

export function DecodedJsonEditor({
  value,
  ast,
  annotations,
  onChange,
  decodedError,
  vimEnabled,
  onVimModeChange,
  onFormatRequest,
  onJwtStrategyChange,
  onJwtSecretChange,
  onOverrideCodec,
  overrideCount,
  onResetOverrides,
  t,
}: DecodedJsonEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const vimCompartmentRef = useRef(new Compartment());
  const ariaCompartmentRef = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onVimModeChangeRef = useRef(onVimModeChange);
  const onFormatRef = useRef(onFormatRequest);
  const isExternalSyncRef = useRef(false);

  const [selectedWrapperId, setSelectedWrapperId] = useState<string | null>(null);
  const [revealSecret, setRevealSecret] = useState<boolean>(false);

  onChangeRef.current = onChange;
  onVimModeChangeRef.current = onVimModeChange;
  onFormatRef.current = onFormatRequest;

  const wrappers = useMemo(() => collectWrapperNodes(ast), [ast]);
  const annotationById = useMemo(
    () => new Map(annotations.map((a) => [a.nodeId, a])),
    [annotations]
  );

  const activeWrapper = useMemo(() => {
    if (selectedWrapperId) {
      const found = wrappers.find((w) => w.id === selectedWrapperId);
      if (found) return found;
    }
    return wrappers.find((w) => w.codec === 'jwt') ?? wrappers[0] ?? null;
  }, [wrappers, selectedWrapperId]);

  useEffect(() => {
    if (!containerRef.current) return;

    const state = EditorState.create({
      doc: value,
      extensions: [
        vimCompartmentRef.current.of([]),
        ariaCompartmentRef.current.of(
          EditorView.contentAttributes.of({ 'aria-label': t.decodedEditorTitle })
        ),
        annotationsField,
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
    const unregisterWrite = registerVimWriteHandler(view, () =>
      onFormatRef.current()
    );
    view.dispatch({ effects: setAnnotationsEffect.of(annotations) });

    return () => {
      unregisterWrite();
      view.destroy();
      viewRef.current = null;
    };
    // Initialize CodeMirror once; value, annotations, vimEnabled, and ariaLabel sync below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: ariaCompartmentRef.current.reconfigure(
        EditorView.contentAttributes.of({ 'aria-label': t.decodedEditorTitle })
      ),
    });
  }, [t.decodedEditorTitle]);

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
    if (current !== value) {
      isExternalSyncRef.current = true;
      const head = Math.min(view.state.selection.main.head, value.length);
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
        selection: { anchor: head },
        effects: setAnnotationsEffect.of(annotations),
      });
      isExternalSyncRef.current = false;
    } else {
      view.dispatch({ effects: setAnnotationsEffect.of(annotations) });
    }
  }, [value, annotations]);

  const jumpToWrapper = (nodeId: string) => {
    setSelectedWrapperId(nodeId);
    const ann = annotationById.get(nodeId);
    const view = viewRef.current;
    if (!ann || !view) return;
    const lineNumber = Math.min(Math.max(ann.line, 1), view.state.doc.lines);
    const lineInfo = view.state.doc.line(lineNumber);
    view.dispatch({
      selection: { anchor: lineInfo.from },
      effects: EditorView.scrollIntoView(lineInfo.from, { y: 'center' }),
    });
    view.focus();
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      {/* Compact Wrapper Jump & JWT Strategy Bar */}
      {(wrappers.length > 0 || overrideCount > 0) && (
        <div className="flex shrink-0 flex-col gap-1.5 border-b border-border bg-muted/60 px-3 py-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1">
              {wrappers.map((w) => {
                const isSelected = activeWrapper?.id === w.id;
                const badgeTone =
                  w.codec === 'escaped-json'
                    ? 'border-codec-json-border bg-codec-json-bg text-codec-json'
                    : w.codec === 'jwt'
                      ? 'border-codec-jwt-border bg-codec-jwt-bg text-codec-jwt'
                      : 'border-codec-b64-border bg-codec-b64-bg text-codec-b64';
                const shortName = w.path.replace(/^\$\./, '');
                return (
                  <button
                    key={w.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => jumpToWrapper(w.id)}
                    title={`${t.jumpToWrapper}: ${w.path}`}
                    className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <Badge
                      variant="outline"
                      className={cn(
                        'cursor-pointer font-mono text-[10px] tabular-nums',
                        badgeTone,
                        isSelected && 'ring-2 ring-ring/50 font-semibold'
                      )}
                    >
                      {shortName} · D{w.depth + 1}
                    </Badge>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1">
              {activeWrapper && (
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() =>
                    onOverrideCodec(activeWrapper.id, 'raw', activeWrapper.rawValue)
                  }
                  aria-label={`${t.lockAsRaw} (${activeWrapper.path})`}
                  title={t.lockAsRaw}
                >
                  <Lock data-icon="inline-start" />
                  <span className="hidden sm:inline">{t.lockAsRaw}</span>
                </Button>
              )}

              {overrideCount > 0 && (
                <Button
                  variant="outline"
                  size="xs"
                  onClick={onResetOverrides}
                  title={t.resetOverrides}
                  aria-label={`${t.resetOverrides} (${overrideCount})`}
                >
                  <RotateCcw data-icon="inline-start" />
                  <span className="tabular-nums">{overrideCount}</span>
                </Button>
              )}
            </div>
          </div>

          {activeWrapper?.codec === 'jwt' && activeWrapper.jwtMeta && (
            <div className="flex flex-wrap items-center gap-2 border-t border-border/80 pt-1.5">
              <span className="flex items-center gap-1 font-mono text-[11px] font-semibold text-foreground">
                <KeyRound className="size-3 text-codec-jwt" />
                {activeWrapper.path.replace(/^\$\./, '')}
              </span>

              <ToggleGroup
                variant="outline"
                size="sm"
                spacing={0}
                value={[activeWrapper.jwtMeta.signatureMode]}
                onValueChange={(vals) => {
                  const next = vals[0] as JwtSignStrategy | undefined;
                  if (next) onJwtStrategyChange(activeWrapper.id, next);
                }}
              >
                <ToggleGroupItem value="keep" className="h-6 px-2 text-[11px]">
                  {t.jwtKeepSig}
                </ToggleGroupItem>
                <ToggleGroupItem value="none" className="h-6 px-2 text-[11px]">
                  {t.jwtClearNone}
                </ToggleGroupItem>
                <ToggleGroupItem value="hs256" className="h-6 px-2 text-[11px]">
                  {t.jwtResignHs256}
                </ToggleGroupItem>
              </ToggleGroup>

              {activeWrapper.jwtMeta.signatureMode === 'hs256' && (
                <div className="flex min-w-44 flex-1 items-center gap-1">
                  <Input
                    type={revealSecret ? 'text' : 'password'}
                    value={activeWrapper.jwtMeta.secret}
                    onChange={(e) =>
                      onJwtSecretChange(activeWrapper.id, e.target.value)
                    }
                    placeholder={t.jwtSecretPlaceholder}
                    aria-label={`${t.jwtSecretPlaceholder} (${activeWrapper.path})`}
                    className="h-6 flex-1 bg-background font-mono text-[11px]"
                  />
                  <Button
                    variant="outline"
                    size="icon-xs"
                    onClick={() => setRevealSecret((v) => !v)}
                    aria-label={revealSecret ? t.hideSecret : t.showSecret}
                    title={revealSecret ? t.hideSecret : t.showSecret}
                  >
                    {revealSecret ? <EyeOff /> : <Eye />}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {decodedError && (
        <div className="shrink-0 border-b border-border p-2">
          <Alert variant="destructive" className="py-1.5">
            <AlertCircle className="size-4" />
            <AlertDescription className="font-mono text-xs">
              {t.decodedInvalidBanner} ({decodedError})
            </AlertDescription>
          </Alert>
        </div>
      )}

      <div
        ref={containerRef}
        className="rejson-cm-host min-h-0 flex-1 overflow-hidden focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring"
      />
    </div>
  );
}
