import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { EditorView } from '@codemirror/view';
import {
  Check,
  ChevronsDownUp,
  ChevronsUpDown,
  Code2,
  Copy,
  FileCode2,
  Globe,
  Keyboard,
  Layers,
  ListTree,
  Minimize2,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Terminal,
  AlertCircle,
  ExternalLink,
  Eraser,
} from 'lucide-react';
import {
  foldAllChildren,
  unfoldEverything,
} from '@/components/codemirror-shared';
import { Empty, EmptyDescription, EmptyHeader } from '@/components/ui/empty';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { RawJsonEditor, type VimModeState } from '@/components/RawJsonEditor';
import { DecodedJsonEditor } from '@/components/DecodedJsonEditor';
import {
  RecursiveTreeInspector,
  type CodecFilter,
} from '@/components/RecursiveTreeInspector';
import {
  applyDecodedValueToAst,
  canApplyCodecOverride,
  computeStats,
  encodeAstToJson,
  encodeAstToValue,
  extractJwtMetaCache,
  flattenDecodedAst,
  formatDecodedAstForEditor,
  hasHs256Jwt,
  parseJsonToAst,
  reSignJwtNodes,
  SAMPLE_PAYLOADS,
  stringifyCsv,
  stringifyToml,
  stringifyTsv,
  stringifyYaml,
  updateJwtHeaderAlg,
  updateNodeById,
} from '@/core';
import type {
  AstNode,
  CodecType,
  CsvMeta,
  JwtMeta,
  JwtSignStrategy,
  RootFormat,
} from '@/core/types';
import {
  detectBrowserLocale,
  LOCALES,
  TRANSLATIONS,
  type Locale,
} from '@/i18n/translations';
import { cn } from '@/lib/utils';
import {
  loadTabSessionSnapshot,
  loadUiPreferences,
  sanitizeJwtMetaForPersistence,
  saveTabSessionSnapshot,
  saveUiPreferences,
  type InspectorMode,
  type ThemeMode,
} from '@/lib/persistence';

function detectInitialTheme(saved?: ThemeMode): ThemeMode {
  if (saved) return saved;
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function detectInitialLocale(saved?: Locale): Locale {
  if (saved) return saved;
  if (typeof window === 'undefined') return 'zh-TW';
  return detectBrowserLocale();
}

type ViewportPosture = 'duo-horizontal' | 'duo-vertical' | 'split' | 'mobile';

function detectViewportPosture(): ViewportPosture {
  if (typeof window === 'undefined' || !window.matchMedia) return 'split';
  if (window.matchMedia('(horizontal-viewport-segments: 2)').matches) {
    return 'duo-horizontal';
  }
  if (window.matchMedia('(vertical-viewport-segments: 2)').matches) {
    return 'duo-vertical';
  }
  // Tablets (>= 768px) and desktops get side-by-side split; phones (< 768px) get tabs
  return window.matchMedia('(min-width: 768px)').matches ? 'split' : 'mobile';
}

function useViewportPosture(): ViewportPosture {
  const [posture, setPosture] = useState<ViewportPosture>(detectViewportPosture);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const queries = [
      window.matchMedia('(horizontal-viewport-segments: 2)'),
      window.matchMedia('(vertical-viewport-segments: 2)'),
      window.matchMedia('(min-width: 768px)'),
    ];
    const update = () => setPosture(detectViewportPosture());
    update();
    for (const mq of queries) mq.addEventListener('change', update);
    return () => {
      for (const mq of queries) mq.removeEventListener('change', update);
    };
  }, []);

  return posture;
}

function collectAncestorIds(nodeId: string): string[] {
  const ids = [nodeId];
  let cursor = nodeId;
  while (cursor.includes('.')) {
    const idx = cursor.lastIndexOf('.');
    cursor = cursor.slice(0, idx);
    if (cursor && cursor !== '$') {
      ids.push(cursor);
    }
  }
  return ids;
}

export default function App() {
  const initialPrefs = useMemo(() => loadUiPreferences(), []);
  const initialSession = useMemo(() => loadTabSessionSnapshot(), []);

  const initialSampleId =
    initialSession.sampleId &&
    SAMPLE_PAYLOADS.some((s) => s.id === initialSession.sampleId)
      ? initialSession.sampleId
      : '';
  const initialRawJson = initialSession.rawJson ?? '';
  const initialMinB64 = initialPrefs.minBase64Length ?? 16;
  const initialOverrides = initialSession.overrides ?? {};

  const posture = useViewportPosture();
  const [locale, setLocale] = useState<Locale>(() =>
    detectInitialLocale(initialPrefs.locale)
  );
  const [theme, setTheme] = useState<ThemeMode>(() =>
    detectInitialTheme(initialPrefs.theme)
  );
  const [vimEnabled, setVimEnabled] = useState<boolean>(
    initialPrefs.vimEnabled ?? false
  );
  const [vimMode, setVimMode] = useState<VimModeState>('normal');
  const [sampleId, setSampleId] = useState<string>(initialSampleId);
  const [rawJson, setRawJson] = useState<string>(initialRawJson);
  const [minBase64Length, setMinBase64Length] = useState<number>(initialMinB64);
  const [overrides, setOverrides] =
    useState<Record<string, CodecType>>(initialOverrides);
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(() => new Set());
  const [codecFilter, setCodecFilter] = useState<CodecFilter>(
    initialSession.codecFilter ?? 'all'
  );
  const [inspectorMode, setInspectorMode] = useState<InspectorMode>(
    initialPrefs.inspectorMode ?? 'editor'
  );
  const [selectedWrapperId, setSelectedWrapperId] = useState<string | null>(
    initialSession.selectedWrapperId ?? null
  );
  const [decodedDraft, setDecodedDraft] = useState<string>(() => {
    try {
      const initial = parseJsonToAst(initialRawJson, {
        minBase64Length: initialMinB64,
        overrides: initialOverrides,
        jwtMetaCache: initialSession.jwtMetaPublic,
      });
      return formatDecodedAstForEditor(initial.ast).text;
    } catch {
      return '';
    }
  });
  const [decodedError, setDecodedError] = useState<string | null>(null);
  const [splitPercent, setSplitPercent] = useState<number>(
    initialPrefs.splitPercent ?? 45
  );
  const [isDraggingSplit, setIsDraggingSplit] = useState<boolean>(false);
  const [liveStatus, setLiveStatus] = useState<string>('');
  const [copiedAction, setCopiedAction] = useState<'raw' | 'decoded' | null>(null);
  const [syncMs, setSyncMs] = useState<number>(0.2);

  const jwtMetaCacheRef = useRef<Record<string, Partial<JwtMeta>>>(
    initialSession.jwtMetaPublic ? { ...initialSession.jwtMetaPublic } : {}
  );
  const isCustomRawRef = useRef<boolean>(initialSession.isCustomRaw ?? false);
  const isDecodedEditSourceRef = useRef<boolean>(false);
  const commitSeqRef = useRef<number>(0);
  const isDraggingRef = useRef<boolean>(false);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const rawEditorViewRef = useRef<EditorView | null>(null);
  const decodedEditorViewRef = useRef<EditorView | null>(null);

  const t = TRANSLATIONS[locale];
  const currentSample = SAMPLE_PAYLOADS.find((s) => s.id === sampleId);
  const currentLocaleObj =
    LOCALES.find((l) => l.code === locale) ?? LOCALES[0];

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = locale === 'zh-TW' ? 'zh-Hant' : locale;
  }, [locale]);

  useEffect(() => {
    saveUiPreferences({
      theme,
      locale,
      vimEnabled,
      inspectorMode,
      splitPercent,
      minBase64Length,
    });
  }, [theme, locale, vimEnabled, inspectorMode, splitPercent, minBase64Length]);

  useEffect(() => {
    saveTabSessionSnapshot({
      sampleId,
      rawJson,
      isCustomRaw: isCustomRawRef.current,
      overrides,
      codecFilter,
      selectedWrapperId,
      jwtMetaPublic: sanitizeJwtMetaForPersistence(jwtMetaCacheRef.current),
    });
  }, [sampleId, rawJson, overrides, codecFilter, selectedWrapperId]);

  const isRawEmpty = rawJson.trim() === '';

  const parsedResult = useMemo(() => {
    if (rawJson.trim() === '') {
      return { ok: false as const, doc: null, elapsed: 0, error: null };
    }
    const start = performance.now();
    try {
      const doc = parseJsonToAst(rawJson, {
        minBase64Length,
        overrides,
        jwtMetaCache: jwtMetaCacheRef.current,
      });
      const elapsed = Math.max(0.1, Number((performance.now() - start).toFixed(1)));
      return { ok: true as const, doc, elapsed, error: null };
    } catch (err) {
      return {
        ok: false as const,
        doc: null,
        elapsed: 0,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }, [rawJson, minBase64Length, overrides]);

  const [lastValidAst, setLastValidAst] = useState<AstNode | null>(() => {
    try {
      return parseJsonToAst(initialRawJson, {
        minBase64Length: initialMinB64,
        overrides: initialOverrides,
        jwtMetaCache: initialSession.jwtMetaPublic,
      }).ast;
    } catch {
      return null;
    }
  });
  const [lastValidIndent, setLastValidIndent] = useState<string | number | null>(2);
  const [lastValidRootFormat, setLastValidRootFormat] = useState<RootFormat>(() => {
    try {
      return parseJsonToAst(initialRawJson, {
        minBase64Length: initialMinB64,
        overrides: initialOverrides,
        jwtMetaCache: initialSession.jwtMetaPublic,
      }).rootFormat;
    } catch {
      return 'json';
    }
  });
  const [lastValidCsvMeta, setLastValidCsvMeta] = useState<CsvMeta | undefined>(() => {
    try {
      return parseJsonToAst(initialRawJson, {
        minBase64Length: initialMinB64,
        overrides: initialOverrides,
        jwtMetaCache: initialSession.jwtMetaPublic,
      }).rootCsvMeta;
    } catch {
      return undefined;
    }
  });

  useEffect(() => {
    if (parsedResult.ok) {
      setLastValidAst(parsedResult.doc.ast);
      setLastValidIndent(parsedResult.doc.rootIndent);
      setLastValidRootFormat(parsedResult.doc.rootFormat);
      setLastValidCsvMeta(parsedResult.doc.rootCsvMeta);
      setSyncMs(parsedResult.elapsed);
      jwtMetaCacheRef.current = extractJwtMetaCache(
        parsedResult.doc.ast,
        jwtMetaCacheRef.current
      );
    }
  }, [parsedResult]);

  const activeAst = parsedResult.ok
    ? parsedResult.doc.ast
    : isRawEmpty
      ? null
      : lastValidAst;
  const activeRootFormat: RootFormat = parsedResult.ok
    ? parsedResult.doc.rootFormat
    : lastValidRootFormat;
  const activeCsvMeta: CsvMeta | undefined = parsedResult.ok
    ? parsedResult.doc.rootCsvMeta
    : lastValidCsvMeta;
  const activeStats = useMemo(
    () => (activeAst ? computeStats(activeAst) : null),
    [activeAst]
  );

  const formattedDecoded = useMemo(
    () =>
      activeAst
        ? formatDecodedAstForEditor(activeAst)
        : { text: '', annotations: [] },
    [activeAst]
  );

  useEffect(() => {
    if (isDecodedEditSourceRef.current) {
      isDecodedEditSourceRef.current = false;
      return;
    }
    setDecodedDraft(formattedDecoded.text);
    setDecodedError(null);
  }, [formattedDecoded.text]);

  const announce = useCallback((msg: string) => {
    setLiveStatus(msg);
  }, []);

  const handleRawEditorChange = useCallback((next: string) => {
    isCustomRawRef.current = true;
    isDecodedEditSourceRef.current = false;
    jwtMetaCacheRef.current = {};
    setRawJson(next);
  }, []);

  const commitAstUpdate = useCallback(
    async (
      nextAst: AstNode,
      editedNodeId?: string,
      preserveDecodedDraft = false
    ) => {
      const seq = ++commitSeqRef.current;
      const start = performance.now();
      try {
        const finalAst = hasHs256Jwt(nextAst)
          ? await reSignJwtNodes(nextAst)
          : nextAst;
        if (seq !== commitSeqRef.current) return;

        jwtMetaCacheRef.current = extractJwtMetaCache(
          finalAst,
          jwtMetaCacheRef.current
        );
        const nextRaw = encodeAstToJson(
          finalAst,
          lastValidIndent,
          activeRootFormat,
          activeCsvMeta
        );
        isDecodedEditSourceRef.current = preserveDecodedDraft;
        setLastValidAst(finalAst);
        setRawJson(nextRaw);
        if (editedNodeId) {
          setDirtyIds((prev) => {
            const next = new Set(prev);
            for (const id of collectAncestorIds(editedNodeId)) {
              next.add(id);
            }
            return next;
          });
        }
        setSyncMs(Math.max(0.1, Number((performance.now() - start).toFixed(1))));
      } catch (err) {
        if (seq !== commitSeqRef.current) return;
        announce(err instanceof Error ? err.message : String(err));
      }
    },
    [lastValidIndent, activeRootFormat, activeCsvMeta, announce]
  );

  const handleDecodedEditorChange = useCallback(
    (nextText: string) => {
      setDecodedDraft(nextText);
      if (!activeAst) return;
      try {
        const parsed: unknown = JSON.parse(nextText);
        setDecodedError(null);
        const { ast: mergedAst, changedIds } = applyDecodedValueToAst(
          activeAst,
          parsed
        );
        if (changedIds.size > 0) {
          setDirtyIds((prev) => {
            const next = new Set(prev);
            for (const id of changedIds) {
              for (const anc of collectAncestorIds(id)) next.add(anc);
            }
            return next;
          });
        }
        void commitAstUpdate(mergedAst, undefined, true);
      } catch (err) {
        setDecodedError(err instanceof Error ? err.message : String(err));
      }
    },
    [activeAst, commitAstUpdate]
  );

  const handleFormatDecoded = useCallback(() => {
    try {
      const formatted = JSON.stringify(JSON.parse(decodedDraft), null, 2);
      setDecodedDraft(formatted);
      setDecodedError(null);
      announce(t.formatJson);
    } catch {
      announce(t.invalidJson);
    }
  }, [decodedDraft, announce, t.formatJson, t.invalidJson]);

  const handleEditPrimitive = useCallback(
    (nodeId: string, nextValue: string | number | boolean | null) => {
      if (!activeAst) return;
      const updated = updateNodeById(activeAst, nodeId, (node) => {
        if (node.kind !== 'primitive') return node;
        return { ...node, value: nextValue, dirty: true };
      });
      void commitAstUpdate(updated, nodeId);
    },
    [activeAst, commitAstUpdate]
  );

  const handleOverrideCodec = useCallback(
    (nodeId: string, codec: CodecType | null, rawValue?: string) => {
      if (codec !== null && rawValue !== undefined && !canApplyCodecOverride(rawValue, codec)) {
        return;
      }
      setOverrides((prev) => {
        const next = { ...prev };
        if (codec === null) {
          delete next[nodeId];
        } else {
          next[nodeId] = codec;
        }
        return next;
      });
    },
    []
  );

  const handleJwtStrategyChange = useCallback(
    (nodeId: string, strategy: JwtSignStrategy) => {
      if (!activeAst) return;
      const updated = updateNodeById(activeAst, nodeId, (node) => {
        if (node.kind !== 'wrapper' || node.codec !== 'jwt' || !node.jwtMeta) {
          return node;
        }
        const nextHeader =
          node.jwtHeader && strategy === 'none'
            ? updateJwtHeaderAlg(node.jwtHeader, 'none')
            : node.jwtHeader && strategy === 'hs256'
              ? updateJwtHeaderAlg(node.jwtHeader, 'HS256')
              : node.jwtHeader && strategy === 'keep'
                ? updateJwtHeaderAlg(node.jwtHeader, node.jwtMeta.originalAlg || 'HS256')
                : node.jwtHeader;

        const nextSecret =
          strategy === 'hs256' && !node.jwtMeta.secret && !isCustomRawRef.current
            ? currentSample?.demoSecret ?? ''
            : node.jwtMeta.secret;

        return {
          ...node,
          dirty: true,
          jwtHeader: nextHeader,
          jwtMeta: {
            ...node.jwtMeta,
            signatureMode: strategy,
            secret: nextSecret,
          },
        };
      });
      void commitAstUpdate(updated, nodeId);
    },
    [activeAst, commitAstUpdate, currentSample?.demoSecret]
  );

  const handleJwtSecretChange = useCallback(
    (nodeId: string, secret: string) => {
      if (!activeAst) return;
      const updated = updateNodeById(activeAst, nodeId, (node) => {
        if (node.kind !== 'wrapper' || node.codec !== 'jwt' || !node.jwtMeta) {
          return node;
        }
        return {
          ...node,
          dirty: true,
          jwtMeta: {
            ...node.jwtMeta,
            secret,
          },
        };
      });
      void commitAstUpdate(updated, nodeId);
    },
    [activeAst, commitAstUpdate]
  );

  const handleLoadSample = (nextId: string) => {
    const found = SAMPLE_PAYLOADS.find((s) => s.id === nextId);
    if (!found) return;
    commitSeqRef.current++;
    isCustomRawRef.current = false;
    setSampleId(found.id);
    jwtMetaCacheRef.current = {};
    setOverrides({});
    setDirtyIds(new Set());
    setCodecFilter('all');
    setSelectedWrapperId(null);
    setRawJson(found.raw);
  };

  const handleClearRaw = () => {
    commitSeqRef.current++;
    isCustomRawRef.current = false;
    setSampleId('');
    jwtMetaCacheRef.current = {};
    setOverrides({});
    setDirtyIds(new Set());
    setCodecFilter('all');
    setSelectedWrapperId(null);
    setRawJson('');
  };

  const handleFormatRaw = useCallback(() => {
    try {
      if (activeRootFormat === 'yaml' && activeAst) {
        setRawJson(stringifyYaml(encodeAstToValue(activeAst)));
        announce(t.formatJson);
        return;
      }
      if (activeRootFormat === 'toml' && activeAst) {
        setRawJson(stringifyToml(encodeAstToValue(activeAst)));
        announce(t.formatJson);
        return;
      }
      if (activeRootFormat === 'csv' && activeAst) {
        setRawJson(stringifyCsv(encodeAstToValue(activeAst), activeCsvMeta));
        announce(t.formatJson);
        return;
      }
      if (activeRootFormat === 'tsv' && activeAst) {
        setRawJson(stringifyTsv(encodeAstToValue(activeAst), activeCsvMeta));
        announce(t.formatJson);
        return;
      }
      const formatted = JSON.stringify(JSON.parse(rawJson), null, 2);
      setRawJson(formatted);
      setLastValidIndent(2);
      announce(t.formatJson);
    } catch {
      announce(t.invalidJson);
    }
  }, [rawJson, activeRootFormat, activeAst, activeCsvMeta, announce, t.formatJson, t.invalidJson]);

  const handleMinifyRaw = () => {
    try {
      const minified = JSON.stringify(JSON.parse(rawJson));
      setRawJson(minified);
      setLastValidIndent(null);
      announce(t.minifyJson);
    } catch {
      announce(t.invalidJson);
    }
  };

  const handleCopyRaw = async () => {
    try {
      await navigator.clipboard.writeText(rawJson);
      setCopiedAction('raw');
      announce(t.copiedRaw);
      setTimeout(() => setCopiedAction((c) => (c === 'raw' ? null : c)), 1500);
    } catch {
      announce(t.copyFailed);
    }
  };

  const handleCopyDecoded = async () => {
    if (!activeAst) return;
    try {
      const decodedStr = JSON.stringify(flattenDecodedAst(activeAst), null, 2);
      await navigator.clipboard.writeText(decodedStr);
      setCopiedAction('decoded');
      announce(t.copiedDecoded);
      setTimeout(() => setCopiedAction((c) => (c === 'decoded' ? null : c)), 1500);
    } catch {
      announce(t.copyFailed);
    }
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!isDraggingRef.current || !splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSplitPercent(Math.min(72, Math.max(28, pct)));
    };
    const endDrag = () => {
      if (!isDraggingRef.current) return;
      isDraggingRef.current = false;
      setIsDraggingSplit(false);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, []);

  const byteSize = useMemo(() => {
    const bytes = new TextEncoder().encode(rawJson).length;
    return bytes >= 1024 ? `${(bytes / 1024).toFixed(2)} KB` : `${bytes} B`;
  }, [rawJson]);

  const escapedCount = activeStats
    ? activeStats.counts['escaped-json'] +
      activeStats.counts.yaml +
      activeStats.counts.toml +
      activeStats.counts.csv +
      activeStats.counts.tsv
    : 0;
  const base64Count = activeStats
    ? activeStats.counts.base64 + activeStats.counts.base64url
    : 0;
  const jwtCount = activeStats?.counts.jwt ?? 0;
  const urlCount = activeStats?.counts.url ?? 0;

  useEffect(() => {
    if (
      (codecFilter === 'escaped-json' && escapedCount === 0) ||
      (codecFilter === 'base64' && base64Count === 0) ||
      (codecFilter === 'jwt' && jwtCount === 0) ||
      (codecFilter === 'url' && urlCount === 0)
    ) {
      setCodecFilter('all');
    }
  }, [codecFilter, escapedCount, base64Count, jwtCount, urlCount]);

  const detectedRootBadge = useMemo(() => {
    if (isRawEmpty || !parsedResult.ok) return null;
    if (
      activeRootFormat === 'yaml' ||
      activeRootFormat === 'toml' ||
      activeRootFormat === 'csv' ||
      activeRootFormat === 'tsv'
    ) {
      return activeRootFormat;
    }
    if (activeRootFormat === 'standalone' && activeAst?.kind === 'wrapper') {
      return activeAst.codec;
    }
    if (
      activeRootFormat === 'standalone' &&
      activeAst?.kind === 'primitive' &&
      activeAst.detectedCodec
    ) {
      return activeAst.detectedCodec;
    }
    return null;
  }, [isRawEmpty, parsedResult.ok, activeRootFormat, activeAst]);

  const rawPane = (
    <section className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex min-h-9 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-muted px-3 py-1">
        <div className="flex items-center gap-2">
          <FileCode2 className="size-3.5 text-muted-foreground" />
          <h2 className="font-mono text-xs font-semibold text-foreground">
            {t.rawPaneTitle}
          </h2>
          {detectedRootBadge && (
            <Badge
              variant="outline"
              className="border-border bg-background text-muted-foreground font-mono text-[10px]"
            >
              {detectedRootBadge}
            </Badge>
          )}
          {!isRawEmpty && (
            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
              {byteSize}
            </span>
          )}
        </div>

        {!isRawEmpty && (
          <div className="flex items-center gap-1">
            {activeRootFormat !== 'standalone' && (
              <Button
                variant="outline"
                size="xs"
                onClick={handleFormatRaw}
                aria-label={t.formatJson}
                title={t.formatJson}
              >
                <Sparkles data-icon="inline-start" />
                <span className="hidden xl:inline">{t.formatJson}</span>
              </Button>
            )}

            {activeRootFormat === 'json' && (
              <Button
                variant="outline"
                size="xs"
                onClick={handleMinifyRaw}
                aria-label={t.minifyJson}
                title={t.minifyJson}
              >
                <Minimize2 data-icon="inline-start" />
                <span className="hidden xl:inline">{t.minifyJson}</span>
              </Button>
            )}

            <Button
              variant="outline"
              size="icon-xs"
              onClick={() => {
                if (rawEditorViewRef.current) {
                  unfoldEverything(rawEditorViewRef.current);
                }
              }}
              aria-label={t.expandAll}
              title={t.expandAll}
            >
              <ChevronsUpDown />
            </Button>

            <Button
              variant="outline"
              size="icon-xs"
              onClick={() => {
                if (rawEditorViewRef.current) {
                  foldAllChildren(rawEditorViewRef.current);
                }
              }}
              aria-label={t.collapseAll}
              title={t.collapseAll}
            >
              <ChevronsDownUp />
            </Button>

            <Button
              variant="outline"
              size="xs"
              onClick={() => void handleCopyRaw()}
              aria-label={t.copyRaw}
              title={t.copyRaw}
            >
              {copiedAction === 'raw' ? (
                <Check data-icon="inline-start" />
              ) : (
                <Copy data-icon="inline-start" />
              )}
              <span className="hidden sm:inline">
                {copiedAction === 'raw' ? t.copiedRaw : t.copyRaw}
              </span>
            </Button>

            <Button
              variant="ghost"
              size="icon-xs"
              onClick={handleClearRaw}
              aria-label={t.clearRaw}
              title={t.clearRaw}
            >
              <Eraser />
            </Button>
          </div>
        )}
      </div>

      {!parsedResult.ok && !isRawEmpty && (
        <div className="border-b border-border p-2">
          <Alert variant="destructive" className="py-2">
            <AlertCircle className="size-4" />
            <AlertDescription className="font-mono text-xs">
              {t.invalidJsonBanner} ({parsedResult.error})
            </AlertDescription>
          </Alert>
        </div>
      )}

      <div className="relative min-h-0 flex-1">
        <RawJsonEditor
          value={rawJson}
          onChange={handleRawEditorChange}
          vimEnabled={vimEnabled}
          onVimModeChange={setVimMode}
          onFormatRequest={handleFormatRaw}
          ariaLabel={t.rawPaneTitle}
          editorViewRef={rawEditorViewRef}
        />
        {isRawEmpty && (
          <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col gap-2 py-3 pr-4 pl-14">
            <p className="font-mono text-xs text-muted-foreground">{t.emptyRawHint}</p>
            <div
              role="group"
              aria-label={t.sampleLabel}
              className="pointer-events-auto flex flex-wrap gap-1.5"
            >
              {SAMPLE_PAYLOADS.map((s) => (
                <Button
                  key={s.id}
                  variant="outline"
                  size="xs"
                  onClick={() => handleLoadSample(s.id)}
                  className="font-mono"
                >
                  {t[s.labelKey]}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );

  const treePane = (
    <section className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex min-h-9 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-muted px-3 py-1">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2">
            <Layers className="size-3.5 text-muted-foreground" />
            <h2 className="font-mono text-xs font-semibold text-foreground">
              {inspectorMode === 'editor' ? t.decodedEditorTitle : t.treePaneTitle}
            </h2>
          </div>

          {activeAst && (
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                disabled={escapedCount === 0}
                aria-pressed={escapedCount > 0 && codecFilter === 'escaped-json'}
                onClick={() =>
                  setCodecFilter((cur) =>
                    cur === 'escaped-json' ? 'all' : 'escaped-json'
                  )
                }
                className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-45"
              >
                <Badge
                  variant="outline"
                  className={cn(
                    'border-codec-json-border bg-codec-json-bg text-codec-json font-mono text-[10px] tabular-nums',
                    escapedCount > 0 && 'cursor-pointer',
                    escapedCount > 0 &&
                      codecFilter === 'escaped-json' &&
                      'ring-2 ring-codec-json/50 font-semibold'
                  )}
                >
                  {t.codecEscapedJson} {escapedCount}x
                </Badge>
              </button>

              <button
                type="button"
                disabled={base64Count === 0}
                aria-pressed={base64Count > 0 && codecFilter === 'base64'}
                onClick={() =>
                  setCodecFilter((cur) => (cur === 'base64' ? 'all' : 'base64'))
                }
                className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-45"
              >
                <Badge
                  variant="outline"
                  className={cn(
                    'border-codec-b64-border bg-codec-b64-bg text-codec-b64 font-mono text-[10px] tabular-nums',
                    base64Count > 0 && 'cursor-pointer',
                    base64Count > 0 &&
                      codecFilter === 'base64' &&
                      'ring-2 ring-codec-b64/50 font-semibold'
                  )}
                >
                  {t.codecBase64} {base64Count}x
                </Badge>
              </button>

              <button
                type="button"
                disabled={jwtCount === 0}
                aria-pressed={jwtCount > 0 && codecFilter === 'jwt'}
                onClick={() => setCodecFilter((cur) => (cur === 'jwt' ? 'all' : 'jwt'))}
                className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-45"
              >
                <Badge
                  variant="outline"
                  className={cn(
                    'border-codec-jwt-border bg-codec-jwt-bg text-codec-jwt font-mono text-[10px] tabular-nums',
                    jwtCount > 0 && 'cursor-pointer',
                    jwtCount > 0 &&
                      codecFilter === 'jwt' &&
                      'ring-2 ring-codec-jwt/50 font-semibold'
                  )}
                >
                  {t.codecJwt} {jwtCount}x
                </Badge>
              </button>

              <button
                type="button"
                disabled={urlCount === 0}
                aria-pressed={urlCount > 0 && codecFilter === 'url'}
                onClick={() => setCodecFilter((cur) => (cur === 'url' ? 'all' : 'url'))}
                className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-45"
              >
                <Badge
                  variant="outline"
                  className={cn(
                    'border-codec-url-border bg-codec-url-bg text-codec-url font-mono text-[10px] tabular-nums',
                    urlCount > 0 && 'cursor-pointer',
                    urlCount > 0 &&
                      codecFilter === 'url' &&
                      'ring-2 ring-codec-url/50 font-semibold'
                  )}
                >
                  {t.codecUrl} {urlCount}x
                </Badge>
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {activeAst && inspectorMode === 'editor' && (
            <>
              <Button
                variant="outline"
                size="icon-xs"
                onClick={() => {
                  if (decodedEditorViewRef.current) {
                    unfoldEverything(decodedEditorViewRef.current);
                  }
                }}
                aria-label={t.expandAll}
                title={t.expandAll}
              >
                <ChevronsUpDown />
              </Button>
              <Button
                variant="outline"
                size="icon-xs"
                onClick={() => {
                  if (decodedEditorViewRef.current) {
                    foldAllChildren(decodedEditorViewRef.current);
                  }
                }}
                aria-label={t.collapseAll}
                title={t.collapseAll}
              >
                <ChevronsDownUp />
              </Button>
            </>
          )}

          {activeAst && (
            <Button
              variant="outline"
              size="xs"
              onClick={() => void handleCopyDecoded()}
              aria-label={t.copyDecoded}
              title={t.copyDecoded}
            >
              {copiedAction === 'decoded' ? (
                <Check data-icon="inline-start" />
              ) : (
                <Copy data-icon="inline-start" />
              )}
              <span className="hidden sm:inline">
                {copiedAction === 'decoded' ? t.copiedDecoded : t.copyDecoded}
              </span>
            </Button>
          )}

          <ToggleGroup
            variant="outline"
            size="sm"
            spacing={0}
            value={[inspectorMode]}
            onValueChange={(vals) => {
              const next = vals[0] as 'editor' | 'tree' | undefined;
              if (next) setInspectorMode(next);
            }}
          >
            <ToggleGroupItem value="editor" className="h-6 gap-1 px-2 text-[11px]">
              <Code2 className="size-3" />
              <span>{t.viewEditor}</span>
            </ToggleGroupItem>
            <ToggleGroupItem value="tree" className="h-6 gap-1 px-2 text-[11px]">
              <ListTree className="size-3" />
              <span>{t.viewTree}</span>
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      {!activeAst && (
        <div className="flex min-h-0 flex-1 p-3">
          <Empty className="flex-1 border border-dashed border-border">
            <EmptyHeader>
              <EmptyDescription className="font-mono text-xs">
                {t.emptyDecodedHint}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      )}

      {activeAst &&
        (inspectorMode === 'editor' ? (
          <DecodedJsonEditor
            value={decodedDraft}
            ast={activeAst}
            annotations={formattedDecoded.annotations}
            onChange={handleDecodedEditorChange}
            decodedError={decodedError}
            vimEnabled={vimEnabled}
            onVimModeChange={setVimMode}
            onFormatRequest={handleFormatDecoded}
            onJwtStrategyChange={handleJwtStrategyChange}
            onJwtSecretChange={handleJwtSecretChange}
            onOverrideCodec={handleOverrideCodec}
            overrideCount={Object.keys(overrides).length}
            onResetOverrides={() => setOverrides({})}
            selectedWrapperId={selectedWrapperId}
            onSelectWrapperId={setSelectedWrapperId}
            highlightedCodec={codecFilter}
            editorViewRef={decodedEditorViewRef}
            t={t}
          />
        ) : (
          <RecursiveTreeInspector
            ast={activeAst}
            dirtyIds={dirtyIds}
            t={t}
            codecFilter={codecFilter}
            onCodecFilterChange={setCodecFilter}
            minBase64Length={minBase64Length}
            onMinBase64LengthChange={setMinBase64Length}
            overrideCount={Object.keys(overrides).length}
            onResetOverrides={() => setOverrides({})}
            vimEnabled={vimEnabled}
            onEditPrimitive={handleEditPrimitive}
            onOverrideCodec={handleOverrideCodec}
            onJwtStrategyChange={handleJwtStrategyChange}
            onJwtSecretChange={handleJwtSecretChange}
            onAnnounce={announce}
          />
        ))}
    </section>
  );

  return (
    <div
      className={cn(
        'flex h-dvh flex-col overflow-hidden bg-background text-foreground',
        isDraggingSplit && 'select-none'
      )}
    >
      {/* Primer Top Navigation & Action Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-muted px-3 py-2">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0 text-primary-text"
            >
              <rect
                x="2"
                y="2"
                width="20"
                height="20"
                rx="4"
                stroke="currentColor"
                strokeWidth="1.75"
              />
              <path
                d="M9 7.5C7.8 7.5 7.5 8.1 7.5 9.2V10.6C7.5 11.4 7 12 6.2 12C7 12 7.5 12.6 7.5 13.4V14.8C7.5 15.9 7.8 16.5 9 16.5"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
              <path
                d="M15 7.5C16.2 7.5 16.5 8.1 16.5 9.2V10.6C16.5 11.4 17 12 17.8 12C17 12 16.5 12.6 16.5 13.4V14.8C16.5 15.9 16.2 16.5 15 16.5"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
              <circle cx="12" cy="12" r="1.5" fill="currentColor" />
            </svg>
            <h1 className="font-mono text-base font-bold tracking-tight text-foreground">
              rejson
            </h1>
          </div>

          <Badge
            variant="outline"
            className="hidden border-codec-json-border bg-codec-json-bg text-codec-json font-mono text-[11px] md:inline-flex"
          >
            <ShieldCheck className="size-3" />
            {t.localOnlyBadge}
          </Badge>

          <span className="hidden font-mono text-[11px] text-muted-foreground xl:inline">
            {t.appTagline}
          </span>
        </div>

        <div
          role="toolbar"
          aria-label={t.workbenchActions}
          className="flex flex-wrap items-center gap-1.5"
        >
          {/* Vim Mode Toggle + Keymap Help Popover */}
          <div className="flex items-center gap-1">
            <Button
              variant={vimEnabled ? 'default' : 'outline'}
              size="xs"
              aria-pressed={vimEnabled}
              onClick={() => setVimEnabled((v) => !v)}
            >
              <Terminal data-icon="inline-start" />
              <span>VIM</span>
            </Button>
            <Popover>
              <PopoverTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={t.vimHelpTitle}
                    title={t.vimHelpTitle}
                  />
                }
              >
                <Keyboard />
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80">
                <PopoverHeader>
                  <PopoverTitle>{t.vimHelpTitle}</PopoverTitle>
                </PopoverHeader>
                <div className="flex flex-col gap-1.5 font-mono text-xs text-muted-foreground">
                  <p>{t.vimHelpRaw}</p>
                  <p>{t.vimHelpTree}</p>
                </div>
              </PopoverContent>
            </Popover>
          </div>

          {/* 4-Language Switcher (zh-TW / en / ja / ko) */}
          <Select
            value={locale}
            onValueChange={(val) => {
              if (val === 'zh-TW' || val === 'en' || val === 'ja' || val === 'ko') {
                setLocale(val);
              }
            }}
          >
            <SelectTrigger
              size="sm"
              className="h-7 bg-background text-xs"
              aria-label={t.languageLabel}
            >
              <Globe className="size-3.5 text-muted-foreground" />
              <SelectValue>{currentLocaleObj.nativeName}</SelectValue>
            </SelectTrigger>
            <SelectContent align="end">
              <SelectGroup>
                {LOCALES.map((loc) => (
                  <SelectItem key={loc.code} value={loc.code} className="text-xs">
                    {loc.nativeName}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          {/* Light / Dark Theme Toggle */}
          <Button
            variant="outline"
            size="icon-xs"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? t.themeLight : t.themeDark}
            title={theme === 'dark' ? t.themeLight : t.themeDark}
          >
            {theme === 'dark' ? <Sun /> : <Moon />}
          </Button>
        </div>
      </header>

      {/* Main Split Workbench (Surface Duo Dual-Screen, Tablet/Desktop Split, or Mobile Tabs) */}
      <main className="min-h-0 flex-1 overflow-hidden">
        {posture === 'duo-horizontal' ? (
          <div className="rejson-duo-horizontal">
            <div className="h-full min-h-0 min-w-0 overflow-hidden border-r border-border">
              {rawPane}
            </div>
            <div aria-hidden="true" className="bg-muted" />
            <div className="h-full min-h-0 min-w-0 overflow-hidden border-l border-border">
              {treePane}
            </div>
          </div>
        ) : posture === 'duo-vertical' ? (
          <div className="rejson-duo-vertical">
            <div className="h-full min-h-0 min-w-0 overflow-hidden border-b border-border">
              {rawPane}
            </div>
            <div aria-hidden="true" className="bg-muted" />
            <div className="h-full min-h-0 min-w-0 overflow-hidden border-t border-border">
              {treePane}
            </div>
          </div>
        ) : posture === 'split' ? (
          <div ref={splitContainerRef} className="flex h-full min-h-0">
            <div
              style={{ width: `${splitPercent}%` }}
              className="h-full min-h-0 shrink-0 overflow-hidden"
            >
              {rawPane}
            </div>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label={t.resizePanes}
              aria-valuenow={Math.round(splitPercent)}
              aria-valuemin={28}
              aria-valuemax={72}
              tabIndex={0}
              onPointerDown={(e) => {
                e.preventDefault();
                isDraggingRef.current = true;
                setIsDraggingSplit(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  setSplitPercent((p) => Math.max(28, p - 3));
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  setSplitPercent((p) => Math.min(72, p + 3));
                }
              }}
              className="w-1.5 shrink-0 cursor-col-resize border-x border-border bg-muted transition-colors hover:bg-primary/25 focus-visible:bg-primary/35 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            />
            <div className="h-full min-h-0 min-w-0 flex-1 overflow-hidden">
              {treePane}
            </div>
          </div>
        ) : (
          <div className="flex h-full min-h-0 flex-col">
            <Tabs defaultValue="raw" className="flex h-full min-h-0 flex-col gap-0">
              <div className="border-b border-border bg-muted px-3 py-1.5">
                <TabsList className="h-9 w-full">
                  <TabsTrigger value="raw" className="flex-1 text-xs">
                    {t.rawPaneTitle}
                  </TabsTrigger>
                  <TabsTrigger value="tree" className="flex-1 text-xs">
                    {inspectorMode === 'editor' ? t.decodedEditorTitle : t.treePaneTitle}
                  </TabsTrigger>
                </TabsList>
              </div>
              <TabsContent value="raw" className="mt-0 min-h-0 flex-1 overflow-hidden">
                {rawPane}
              </TabsContent>
              <TabsContent value="tree" className="mt-0 min-h-0 flex-1 overflow-hidden">
                {treePane}
              </TabsContent>
            </Tabs>
          </div>
        )}
      </main>

      {/* Bottom Primer Status Bar */}
      <footer className="rejson-safe-bottom flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-muted px-3 py-1 font-mono text-[11px] text-muted-foreground">
        <div className="flex items-center gap-2.5 tabular-nums">
          <span>
            {t.syncStatus} · {syncMs}ms
          </span>
          {vimEnabled && (
            <>
              <Badge
                variant="outline"
                className="border-primary/40 bg-background text-primary-text font-mono text-[10px] font-semibold"
              >
                -- {vimMode.toUpperCase()} --
              </Badge>
              <span className="hidden xl:inline">{t.vimHint}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden md:inline">{t.privacyNote}</span>
          <a
            href="mcp.html"
            className="inline-flex items-center gap-1 text-foreground underline-offset-4 hover:text-primary-text hover:underline"
          >
            <span>{t.mcpPagesLink}</span>
            <ExternalLink className="size-3" />
          </a>
          <a
            href="covpages/"
            className="inline-flex items-center gap-1 text-foreground underline-offset-4 hover:text-primary-text hover:underline"
          >
            <span>{t.covpagesLink}</span>
            <ExternalLink className="size-3" />
          </a>
        </div>
      </footer>

      <p role="status" className="sr-only">
        {liveStatus}
      </p>
    </div>
  );
}
