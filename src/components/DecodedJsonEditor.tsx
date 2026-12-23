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
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RotateCcw,
  Unlock,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { VimModeState } from '@/components/RawJsonEditor';
import {
  primerHighlightStyle,
  registerVimWriteHandler,
  type EditorViewHandle,
} from '@/components/codemirror-shared';
import type { CodecFilter } from '@/components/RecursiveTreeInspector';
import type {
  AstNode,
  CodecType,
  JwtSignStrategy,
  PrimitiveAstNode,
  WrapperAstNode,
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
  selectedWrapperId: string | null;
  onSelectWrapperId: (id: string | null) => void;
  highlightedCodec?: CodecFilter;
  editorViewRef?: EditorViewHandle;
  t: TranslationStrings;
}

interface WidgetStrings {
  toRawTitle: string;
  toDecodedTitle: string;
}

function formatCodecShortLabel(codec: CodecType): string {
  switch (codec) {
    case 'escaped-json':
      return 'json';
    case 'base64url':
      return 'base64url';
    case 'base64':
      return 'base64';
    case 'jwt':
      return 'jwt';
    case 'url':
      return 'url';
    case 'yaml':
      return 'yaml';
    case 'toml':
      return 'toml';
    case 'csv':
      return 'csv';
    case 'tsv':
      return 'tsv';
    default:
      return 'raw';
  }
}

class CodecBadgeWidget extends WidgetType {
  readonly annotation: DecodedLineAnnotation;
  readonly strings: WidgetStrings;

  constructor(annotation: DecodedLineAnnotation, strings: WidgetStrings) {
    super();
    this.annotation = annotation;
    this.strings = strings;
  }

  eq(other: CodecBadgeWidget): boolean {
    const a = this.annotation;
    const b = other.annotation;
    return (
      a.nodeId === b.nodeId &&
      a.codec === b.codec &&
      a.state === b.state &&
      a.depth === b.depth &&
      a.metaText === b.metaText &&
      this.strings.toRawTitle === other.strings.toRawTitle &&
      this.strings.toDecodedTitle === other.strings.toDecodedTitle
    );
  }

  toDOM(): HTMLElement {
    const ann = this.annotation;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.rejsonToggleId = ann.nodeId;
    btn.dataset.rejsonToggleState = ann.state;

    const tone =
      ann.state === 'raw'
        ? 'raw'
        : ann.codec === 'escaped-json' ||
            ann.codec === 'yaml' ||
            ann.codec === 'toml' ||
            ann.codec === 'csv' ||
            ann.codec === 'tsv'
          ? 'json'
          : ann.codec === 'jwt'
            ? 'jwt'
            : ann.codec === 'url'
              ? 'url'
              : 'b64';
    btn.className = `cm-codec-pill cm-codec-pill-${tone}`;

    const codecLabel = formatCodecShortLabel(ann.codec);
    btn.textContent = codecLabel;
    if (ann.state === 'raw') {
      btn.title = `${codecLabel} · ${this.strings.toDecodedTitle}`;
      btn.setAttribute('aria-label', `${ann.path}: ${this.strings.toDecodedTitle}`);
      btn.setAttribute('aria-pressed', 'false');
    } else {
      btn.title = `${codecLabel} (${ann.metaText}) · ${this.strings.toRawTitle}`;
      btn.setAttribute('aria-label', `${ann.path}: ${this.strings.toRawTitle}`);
      btn.setAttribute('aria-pressed', 'true');
    }

    return btn;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

interface AnnotationPayload {
  annotations: DecodedLineAnnotation[];
  strings: WidgetStrings;
  highlightedCodec: CodecFilter;
}

const setAnnotationsEffect = StateEffect.define<AnnotationPayload>();

function annotationMatchesCodecFilter(
  ann: DecodedLineAnnotation,
  filter: CodecFilter
): boolean {
  if (filter === 'all') return false;
  if (filter === 'base64') {
    return ann.codec === 'base64' || ann.codec === 'base64url';
  }
  if (filter === 'escaped-json') {
    return (
      ann.codec === 'escaped-json' ||
      ann.codec === 'yaml' ||
      ann.codec === 'toml' ||
      ann.codec === 'csv' ||
      ann.codec === 'tsv'
    );
  }
  return ann.codec === filter;
}

function buildAnnotationDecorations(
  doc: EditorState['doc'],
  payload: AnnotationPayload
): DecorationSet {
  const lineDepth = new Map<number, number>();
  const lineFocusTone = new Map<number, 'json' | 'b64' | 'jwt' | 'url'>();
  const lineWidget = new Map<number, DecodedLineAnnotation>();

  for (const ann of payload.annotations) {
    const isHighlighted = annotationMatchesCodecFilter(ann, payload.highlightedCodec);
    const focusTone: 'json' | 'b64' | 'jwt' | 'url' =
      ann.codec === 'escaped-json' ||
      ann.codec === 'yaml' ||
      ann.codec === 'toml' ||
      ann.codec === 'csv' ||
      ann.codec === 'tsv'
        ? 'json'
        : ann.codec === 'jwt'
          ? 'jwt'
          : ann.codec === 'url'
            ? 'url'
            : 'b64';

    if (ann.state === 'decoded' || isHighlighted) {
      const clampedDepth = Math.min(Math.max(ann.depth, 1), 3);
      for (let ln = ann.line; ln <= ann.endLine; ln++) {
        if (ln >= 1 && ln <= doc.lines) {
          if (ann.state === 'decoded') {
            const prev = lineDepth.get(ln) ?? 0;
            if (clampedDepth > prev) {
              lineDepth.set(ln, clampedDepth);
            }
          }
          if (isHighlighted) {
            lineFocusTone.set(ln, focusTone);
          }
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
    const classes: string[] = [];
    const depth = lineDepth.get(ln);
    if (depth) classes.push(`cm-strata-line-${depth}`);
    const focusTone = lineFocusTone.get(ln);
    if (focusTone) classes.push(`cm-codec-focus-${focusTone}`);
    if (classes.length > 0) {
      builder.add(
        lineInfo.from,
        lineInfo.from,
        Decoration.line({ attributes: { class: classes.join(' ') } })
      );
    }
    const widgetAnn = lineWidget.get(ln);
    if (widgetAnn) {
      // Place pill right after "key":  (stable x-position across raw <-> decoded toggles)
      const pos = Math.min(
        Math.max(lineInfo.from + widgetAnn.insertCol, lineInfo.from),
        lineInfo.to
      );
      builder.add(
        pos,
        pos,
        Decoration.widget({
          widget: new CodecBadgeWidget(widgetAnn, payload.strings),
          side: -1,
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

type BarChipNode =
  | { kind: 'wrapper'; node: WrapperAstNode }
  | { kind: 'locked-raw'; node: PrimitiveAstNode };

function collectBarChipNodes(node: AstNode, out: BarChipNode[] = []): BarChipNode[] {
  if (node.kind === 'object') {
    for (const e of node.entries) collectBarChipNodes(e.node, out);
  } else if (node.kind === 'array') {
    for (const item of node.items) collectBarChipNodes(item, out);
  } else if (node.kind === 'wrapper') {
    out.push({ kind: 'wrapper', node });
    if (node.child) collectBarChipNodes(node.child, out);
    if (node.jwtHeader) collectBarChipNodes(node.jwtHeader, out);
    if (node.jwtPayload) collectBarChipNodes(node.jwtPayload, out);
  } else if (node.kind === 'primitive' && node.lockedRaw) {
    out.push({ kind: 'locked-raw', node });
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
  selectedWrapperId,
  onSelectWrapperId,
  highlightedCodec = 'all',
  editorViewRef,
  t,
}: DecodedJsonEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const vimCompartmentRef = useRef(new Compartment());
  const ariaCompartmentRef = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onVimModeChangeRef = useRef(onVimModeChange);
  const onFormatRef = useRef(onFormatRequest);
  const onOverrideCodecRef = useRef(onOverrideCodec);
  const annotationsMapRef = useRef<Map<string, DecodedLineAnnotation>>(new Map());
  const isExternalSyncRef = useRef(false);

  const [revealSecret, setRevealSecret] = useState<boolean>(false);

  onChangeRef.current = onChange;
  onVimModeChangeRef.current = onVimModeChange;
  onFormatRef.current = onFormatRequest;
  onOverrideCodecRef.current = onOverrideCodec;

  const chipNodes = useMemo(() => collectBarChipNodes(ast), [ast]);
  const annotationById = useMemo(
    () => new Map(annotations.map((a) => [a.nodeId, a])),
    [annotations]
  );
  annotationsMapRef.current = annotationById;

  const widgetStrings = useMemo<WidgetStrings>(
    () => ({
      toRawTitle: t.clickToSwitchRaw,
      toDecodedTitle: t.clickToSwitchDecoded,
    }),
    [t.clickToSwitchRaw, t.clickToSwitchDecoded]
  );

  const activeChip = useMemo(() => {
    if (selectedWrapperId) {
      const found = chipNodes.find((c) => c.node.id === selectedWrapperId);
      if (found) return found;
    }
    return (
      chipNodes.find((c) => c.kind === 'wrapper' && c.node.codec === 'jwt') ??
      chipNodes[0] ??
      null
    );
  }, [chipNodes, selectedWrapperId]);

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
    if (editorViewRef) editorViewRef.current = view;
    const unregisterWrite = registerVimWriteHandler(view, () =>
      onFormatRef.current()
    );
    view.dispatch({
      effects: setAnnotationsEffect.of({
        annotations,
        strings: widgetStrings,
        highlightedCodec,
      }),
    });

    return () => {
      unregisterWrite();
      view.destroy();
      viewRef.current = null;
      if (editorViewRef) editorViewRef.current = null;
    };
    // Initialize CodeMirror once; dynamic props sync via dedicated effects below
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
    const payload: AnnotationPayload = {
      annotations,
      strings: widgetStrings,
      highlightedCodec,
    };
    if (current !== value) {
      isExternalSyncRef.current = true;
      const head = Math.min(view.state.selection.main.head, value.length);
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
        selection: { anchor: head },
        effects: setAnnotationsEffect.of(payload),
      });
      isExternalSyncRef.current = false;
    } else {
      view.dispatch({ effects: setAnnotationsEffect.of(payload) });
    }
  }, [value, annotations, widgetStrings, highlightedCodec]);

  useEffect(() => {
    if (highlightedCodec === 'all') return;
    const view = viewRef.current;
    if (!view) return;
    const firstMatch = annotations.find((a) =>
      annotationMatchesCodecFilter(a, highlightedCodec)
    );
    if (!firstMatch) return;
    const lineNumber = Math.min(Math.max(firstMatch.line, 1), view.state.doc.lines);
    const lineInfo = view.state.doc.line(lineNumber);
    view.dispatch({
      effects: EditorView.scrollIntoView(lineInfo.from, { y: 'center' }),
    });
  }, [highlightedCodec, annotations]);

  const jumpToNode = (nodeId: string) => {
    onSelectWrapperId(nodeId);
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

  const handleToggleChipMode = (chip: BarChipNode) => {
    if (chip.kind === 'locked-raw') {
      onOverrideCodec(chip.node.id, null);
    } else {
      onOverrideCodec(chip.node.id, 'raw', chip.node.rawValue);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      {/* Compact Wrapper Jump, Raw/Decoded Toggle & JWT Strategy Bar */}
      {(chipNodes.length > 0 || overrideCount > 0) && (
        <div className="flex shrink-0 flex-col gap-1.5 border-b border-border bg-muted/60 px-3 py-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1">
              {chipNodes.map((chip) => {
                const isSelected = activeChip?.node.id === chip.node.id;
                const isRaw = chip.kind === 'locked-raw';
                const badgeTone = isRaw
                  ? 'border-border border-dashed bg-muted text-muted-foreground'
                  : chip.node.codec === 'escaped-json' ||
                      chip.node.codec === 'yaml' ||
                      chip.node.codec === 'toml' ||
                      chip.node.codec === 'csv' ||
                      chip.node.codec === 'tsv'
                    ? 'border-codec-json-border bg-codec-json-bg text-codec-json'
                    : chip.node.codec === 'jwt'
                      ? 'border-codec-jwt-border bg-codec-jwt-bg text-codec-jwt'
                      : chip.node.codec === 'url'
                        ? 'border-codec-url-border bg-codec-url-bg text-codec-url'
                        : 'border-codec-b64-border bg-codec-b64-bg text-codec-b64';
                const shortName =
                  chip.node.path === '$'
                    ? formatCodecShortLabel(
                        chip.kind === 'locked-raw'
                          ? chip.node.detectedCodec ?? 'raw'
                          : chip.node.codec
                      )
                    : chip.node.path.replace(/^\$\./, '');
                return (
                  <button
                    key={chip.node.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      if (isSelected) {
                        handleToggleChipMode(chip);
                      } else {
                        jumpToNode(chip.node.id);
                      }
                    }}
                    title={
                      isSelected
                        ? isRaw
                          ? t.clickToSwitchDecoded
                          : t.clickToSwitchRaw
                        : `${t.jumpToWrapper}: ${chip.node.path}`
                    }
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
                      {shortName}
                    </Badge>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1">
              {activeChip && (
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => handleToggleChipMode(activeChip)}
                  aria-label={
                    activeChip.kind === 'locked-raw'
                      ? `${t.unlockAuto} (${activeChip.node.path})`
                      : `${t.lockAsRaw} (${activeChip.node.path})`
                  }
                  title={
                    activeChip.kind === 'locked-raw' ? t.unlockAuto : t.lockAsRaw
                  }
                >
                  {activeChip.kind === 'locked-raw' ? (
                    <Unlock data-icon="inline-start" />
                  ) : (
                    <Lock data-icon="inline-start" />
                  )}
                  <span className="hidden sm:inline">
                    {activeChip.kind === 'locked-raw' ? t.unlockAuto : t.lockAsRaw}
                  </span>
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

          {activeChip?.kind === 'wrapper' &&
            activeChip.node.codec === 'jwt' &&
            activeChip.node.jwtMeta && (
              <div className="flex flex-wrap items-center gap-2 border-t border-border/80 pt-1.5">
                <span className="flex items-center gap-1 font-mono text-[11px] font-semibold text-foreground">
                  <KeyRound className="size-3 text-codec-jwt" />
                  {activeChip.node.path.replace(/^\$\./, '')}
                </span>

                <ToggleGroup
                  variant="outline"
                  size="sm"
                  spacing={0}
                  value={[activeChip.node.jwtMeta.signatureMode]}
                  onValueChange={(vals) => {
                    const next = vals[0] as JwtSignStrategy | undefined;
                    if (next) onJwtStrategyChange(activeChip.node.id, next);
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

                {activeChip.node.jwtMeta.signatureMode === 'hs256' && (
                  <div className="flex min-w-44 flex-1 items-center gap-1">
                    <Input
                      type={revealSecret ? 'text' : 'password'}
                      value={activeChip.node.jwtMeta.secret}
                      onChange={(e) =>
                        onJwtSecretChange(activeChip.node.id, e.target.value)
                      }
                      placeholder={t.jwtSecretPlaceholder}
                      aria-label={`${t.jwtSecretPlaceholder} (${activeChip.node.path})`}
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
        onMouseDown={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest('[data-rejson-toggle-id]')) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        onClick={(e) => {
          const target = e.target as HTMLElement | null;
          const btn = target?.closest<HTMLButtonElement>('[data-rejson-toggle-id]');
          if (!btn) return;
          e.preventDefault();
          e.stopPropagation();
          const nodeId = btn.dataset.rejsonToggleId;
          const currentState = btn.dataset.rejsonToggleState;
          if (!nodeId) return;
          const ann = annotationsMapRef.current.get(nodeId);
          if (currentState === 'raw') {
            onOverrideCodecRef.current(nodeId, null);
          } else {
            onOverrideCodecRef.current(nodeId, 'raw', ann?.rawValue);
          }
        }}
        className="rejson-cm-host min-h-0 flex-1 overflow-hidden focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring"
      />
    </div>
  );
}
