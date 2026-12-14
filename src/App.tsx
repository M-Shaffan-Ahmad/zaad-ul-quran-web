import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Header, type ActiveTab } from './components/Header';
import { HomeView } from './components/HomeView';
import { ReadModeView } from './components/ReadModeView';
import { TajweedGlideView } from './components/TajweedGlideView';
import { SettingsDialog } from './components/SettingsDialog';
import { WordInspectorDialog } from './components/WordInspectorDialog';
import { GlossaryDialog } from './components/GlossaryDialog';
import { ShareCardDialog } from './components/ShareCardDialog';
import { TafsirDialog } from './components/TafsirDialog';
import { SurahInfoDialog } from './components/SurahInfoDialog';
import { useProgress } from './hooks/useProgress';
import { useQuranId } from './hooks/useQuranId';
import { useSettings } from './hooks/useSettings';
import { useQuranAudio } from './hooks/useQuranAudio';
import { useReciterAudioData } from './hooks/useReciterAudioData';
import { useTranslationPack } from './hooks/useTranslationPack';
import { findGlossaryEntry, type GlossaryEntry } from './data/romanGlossary';
import { getReciterById, type ReciterId } from './data/reciters';
import type { AyahData, SurahData, SurahMeta, WordData } from './types/quran';
import { buildBackupJson, parseBackupJson } from './utils/localDb';
import { precacheFonts } from './utils/offlineCache';
import type { ReflectionCardPayload } from './utils/reflectionCard';
import { sanitizeArabicDisplay } from './utils/tajweedTiming';
import {
  buildAbsoluteUrl,
  buildRoutePath,
  parsePathname,
  pushRoute,
  replaceRoute,
  updateDocumentMeta,
} from './utils/router';

const DATA_VERSION = 'v15';

export function App() {
  const initialRoute = useMemo(
    () =>
      typeof window !== 'undefined'
        ? parsePathname(window.location.pathname)
        : { kind: 'home' as const },
    []
  );

  const [surahs, setSurahs] = useState<SurahMeta[]>([]);
  const [indexError, setIndexError] = useState<string | null>(null);

  const [selectedSurahId, setSelectedSurahId] = useState<number | null>(
    initialRoute.kind === 'surah' ? initialRoute.surahId : null
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>(
    initialRoute.kind === 'surah' ? initialRoute.mode : 'read'
  );
  const [initialPortionIndex, setInitialPortionIndex] = useState(
    initialRoute.kind === 'surah' && initialRoute.portionNumber
      ? Math.max(0, initialRoute.portionNumber - 1)
      : 0
  );
  const [focusAyahNumber, setFocusAyahNumber] = useState<number | null>(
    initialRoute.kind === 'surah' ? initialRoute.ayahNumber ?? null : null
  );
  const pendingAyahRouteRef = useRef<number | null>(
    initialRoute.kind === 'surah' ? initialRoute.ayahNumber ?? null : null
  );

  const [surahData, setSurahData] = useState<SurahData | null>(null);
  const [loadingSurah, setLoadingSurah] = useState(false);
  const [surahError, setSurahError] = useState<string | null>(null);
  const surahCacheRef = useRef<Map<string, SurahData>>(new Map());

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [wordBankOpen, setWordBankOpen] = useState(false);
  const [inspectedWord, setInspectedWord] = useState<{
    word: WordData;
    ayahNumber: number;
  } | null>(null);
  const [glossarySelection, setGlossarySelection] = useState<{
    entry: GlossaryEntry;
    matchedWord: string;
  } | null>(null);
  const [shareCardPayload, setShareCardPayload] =
    useState<ReflectionCardPayload | null>(null);
  const [tafsirAyah, setTafsirAyah] = useState<AyahData | null>(null);
  const [surahInfoOpen, setSurahInfoOpen] = useState(false);

  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  const {
    progress,
    anonProfile,
    shouldPromptBackup,
    markPortionComplete,
    recordReadPosition,
    recordTajweedPractice,
    toggleSavedWord,
    toggleBookmarkedAyah,
    mergeRemoteBookmarks,
    importProgress,
    resetProgress,
  } = useProgress();

  const quranId = useQuranId({
    onMergeRemoteBookmarks: mergeRemoteBookmarks,
  });

  const {
    settings,
    setTheme,
    setScript,
    setPrimaryTranslation,
    toggleBothTranslations,
    setFontScale,
    toggleTajweedColors,
    toggleSpotlightReveal,
    toggleTajweedMotionEffects,
    setTajweedColor,
    applyTajweedPreset,
    resetTajweedColors,
    toggleWbwInline,
    toggleUrduScript,
    setReciterId,
    setPaceMultiplier,
    toggleHaptics,
    dismissCalibration,
    importSettings,
  } = useSettings();

  const { enMap, urMap, loadingEn, loadEnglishForSurah } = useTranslationPack({
    surahId: selectedSurahId,
    needEnglish:
      settings.primaryTranslation === 'english' || settings.showBothTranslations,
    needUrdu: settings.showUrduScript,
    dataVersion: DATA_VERSION,
  });

  const {
    playingKey,
    isPlayingPortion,
    activeWordKey,
    isLoading: isLoadingAudio,
    audioError,
    playWord,
    playAyah,
    playPortion,
    stop: stopAudio,
    subscribeAudioFrame,
  } = useQuranAudio(settings.paceMultiplier);

  const activeReciter = useMemo(
    () => getReciterById(settings.reciterId),
    [settings.reciterId]
  );

  const {
    resolvedSurah,
    isLoadingReciter,
    reciterError,
  } = useReciterAudioData({
    surah: surahData,
    reciterId: settings.reciterId,
  });

  const activeSurahData = resolvedSurah ?? surahData;

  const { prev: inspectedPrevWord, next: inspectedNextWord } = useMemo(() => {
    if (!inspectedWord || !activeSurahData) {
      return { prev: undefined, next: undefined };
    }
    const ayah = activeSurahData.ayahs.find((a) => a.n === inspectedWord.ayahNumber);
    if (!ayah) return { prev: undefined, next: undefined };
    const idx = ayah.w.findIndex((w) => w.i === inspectedWord.word.i);
    return {
      prev: idx > 0 ? ayah.w[idx - 1] : undefined,
      next: idx >= 0 && idx < ayah.w.length - 1 ? ayah.w[idx + 1] : undefined,
    };
  }, [activeSurahData, inspectedWord]);

  const featuredSurahIds = useMemo(
    () => surahs.filter((s) => s.featured).map((s) => s.id),
    [surahs]
  );

  const handleReciterChange = useCallback(
    (nextId: ReciterId) => {
      stopAudio();
      setReciterId(nextId);
    },
    [setReciterId, stopAudio]
  );

  // Track online/offline state & precache Quran fonts
  useEffect(() => {
    void precacheFonts();
    const goOnline = () => setIsOffline(false);
    const goOffline = () => setIsOffline(true);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Load 114-Surah index on mount
  useEffect(() => {
    let cancelled = false;
    fetch(`/data/surahs.json?${DATA_VERSION}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<SurahMeta[]>;
      })
      .then((data) => {
        if (!cancelled) setSurahs(data);
      })
      .catch(() => {
        if (!cancelled) setIndexError('Surah index load nahi ho saka.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync browser Back / Forward navigation (popstate)
  useEffect(() => {
    const onPopState = () => {
      stopAudio();
      const parsed = parsePathname(window.location.pathname);
      if (parsed.kind === 'home') {
        pendingAyahRouteRef.current = null;
        setSelectedSurahId(null);
        setFocusAyahNumber(null);
        setInitialPortionIndex(0);
      } else {
        pendingAyahRouteRef.current = parsed.ayahNumber ?? null;
        setSelectedSurahId(parsed.surahId);
        setActiveTab(parsed.mode);
        setInitialPortionIndex(
          parsed.portionNumber ? Math.max(0, parsed.portionNumber - 1) : 0
        );
        setFocusAyahNumber(parsed.ayahNumber ?? null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [stopAudio]);

  // Load selected Surah JSON when selectedSurahId changes
  useEffect(() => {
    setTafsirAyah(null);
    setSurahInfoOpen(false);
    if (selectedSurahId === null) {
      setSurahData(null);
      return;
    }

    const cacheKey = `${DATA_VERSION}:${selectedSurahId}`;
    const cached = surahCacheRef.current.get(cacheKey);
    if (cached) {
      setSurahData(cached);
      setSurahError(null);
      return;
    }

    let cancelled = false;
    setLoadingSurah(true);
    setSurahError(null);

    fetch(`/data/surahs/${selectedSurahId}.json?${DATA_VERSION}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<SurahData>;
      })
      .then((data) => {
        if (cancelled) return;
        surahCacheRef.current.set(cacheKey, data);
        setSurahData(data);
        setLoadingSurah(false);
      })
      .catch(() => {
        if (!cancelled) {
          setSurahError('Surah data load nahi ho saka.');
          setLoadingSurah(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSurahId]);

  const currentSurahMeta = useMemo(() => {
    if (selectedSurahId === null) return null;
    return surahs.find((s) => s.id === selectedSurahId) ?? null;
  }, [selectedSurahId, surahs]);

  const nextSurahMeta = useMemo(() => {
    if (selectedSurahId === null || selectedSurahId >= 114) return null;
    return surahs.find((s) => s.id === selectedSurahId + 1) ?? null;
  }, [selectedSurahId, surahs]);

  // When deep-linked to /surah/:id/ayah-:n, jump to the portion containing that ayah
  useEffect(() => {
    if (!activeSurahData || pendingAyahRouteRef.current === null) return;
    const targetAyah = pendingAyahRouteRef.current;
    if (activeSurahData.id !== selectedSurahId) return;
    pendingAyahRouteRef.current = null;
    const idx = activeSurahData.portions.findIndex(
      (p) => targetAyah >= p.startAyah && targetAyah <= p.endAyah
    );
    if (idx >= 0) {
      setInitialPortionIndex(idx);
    }
    setFocusAyahNumber(targetAyah);
  }, [activeSurahData, selectedSurahId]);

  // Canonicalize slug & update document title + OG tags on route/surah changes
  useEffect(() => {
    if (selectedSurahId === null) {
      updateDocumentMeta({
        title: 'Zaad ul Quran (زاد القرآن) — Understand the Quran',
        description:
          'Zaad ul Quran (زاد القرآن) — Read, understand in clean Roman Urdu, track your Ramadan Quran journey, and practice silent Finger-Glide Tajweed.',
        url: buildAbsoluteUrl({ kind: 'home' }),
      });
      return;
    }

    const parsed = parsePathname(window.location.pathname);
    const canonicalRoute = {
      kind: 'surah' as const,
      surahId: selectedSurahId,
      mode: activeTab,
      portionNumber:
        parsed.kind === 'surah' && parsed.ayahNumber ? undefined : initialPortionIndex + 1,
      ayahNumber: focusAyahNumber ?? undefined,
    };

    if (currentSurahMeta) {
      const canonicalPath = buildRoutePath(canonicalRoute, currentSurahMeta);
      if (window.location.pathname !== canonicalPath) {
        replaceRoute(canonicalPath);
      }
    }

    const surahName = currentSurahMeta?.nameSimple ?? `Surah ${selectedSurahId}`;
    const modeLabel = activeTab === 'tajweed' ? 'Tajweed Glide' : 'Roman Urdu';
    const partLabel = focusAyahNumber
      ? `Ayah ${focusAyahNumber}`
      : `Part ${initialPortionIndex + 1}`;
    const url = buildAbsoluteUrl(canonicalRoute, currentSurahMeta);

    updateDocumentMeta({
      title: `${surahName} (${partLabel}) — ${modeLabel} | Zaad ul Quran`,
      description: `Read and practice Surah ${surahName} (${partLabel}) with clean Roman Urdu translation and silent Finger-Glide Tajweed on Zaad ul Quran.`,
      url,
    });
  }, [activeTab, currentSurahMeta, focusAyahNumber, initialPortionIndex, selectedSurahId]);

  const handleOpenSurah = useCallback(
    (
      surahId: number,
      mode: ActiveTab = 'read',
      portionIndex = 0,
      ayahNumber?: number
    ) => {
      stopAudio();
      pendingAyahRouteRef.current = null;
      setWordBankOpen(false);
      setSelectedSurahId(surahId);
      setActiveTab(mode);
      setInitialPortionIndex(portionIndex);
      setFocusAyahNumber(ayahNumber ?? null);
      const meta = surahs.find((s) => s.id === surahId) ?? null;
      pushRoute(
        buildRoutePath(
          {
            kind: 'surah',
            surahId,
            mode,
            portionNumber: ayahNumber ? undefined : portionIndex + 1,
            ayahNumber,
          },
          meta
        )
      );
      if (!ayahNumber) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [stopAudio, surahs]
  );

  const handleActiveAyahChange = useCallback(
    (ayahNumber: number) => {
      if (selectedSurahId === null || activeTab !== 'read') return;
      replaceRoute(
        buildRoutePath(
          {
            kind: 'surah',
            surahId: selectedSurahId,
            mode: 'read',
            ayahNumber,
          },
          currentSurahMeta
        )
      );
    },
    [activeTab, currentSurahMeta, selectedSurahId]
  );

  const handleBackHome = useCallback(() => {
    stopAudio();
    pendingAyahRouteRef.current = null;
    setWordBankOpen(false);
    setSelectedSurahId(null);
    setFocusAyahNumber(null);
    setInitialPortionIndex(0);
    pushRoute('/');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [stopAudio]);

  const handleHomeSectionNavigation = useCallback((sectionId: string) => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(sectionId)?.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  }, []);

  const handleJumpToTajweed = useCallback(
    (portionIndex: number, ayahNumber?: number) => {
      stopAudio();
      pendingAyahRouteRef.current = null;
      setInitialPortionIndex(portionIndex);
      setFocusAyahNumber(ayahNumber ?? null);
      setActiveTab('tajweed');
      if (selectedSurahId !== null) {
        pushRoute(
          buildRoutePath(
            {
              kind: 'surah',
              surahId: selectedSurahId,
              mode: 'tajweed',
              portionNumber: ayahNumber ? undefined : portionIndex + 1,
              ayahNumber,
            },
            currentSurahMeta
          )
        );
      }
    },
    [currentSurahMeta, selectedSurahId, stopAudio]
  );

  const handlePortionChange = useCallback(
    (portionIndex: number) => {
      setInitialPortionIndex(portionIndex);
      setFocusAyahNumber(null);
      if (selectedSurahId !== null) {
        pushRoute(
          buildRoutePath(
            {
              kind: 'surah',
              surahId: selectedSurahId,
              mode: activeTab,
              portionNumber: portionIndex + 1,
            },
            currentSurahMeta
          )
        );
      }
    },
    [activeTab, currentSurahMeta, selectedSurahId]
  );

  const handleTabChange = useCallback(
    (tab: ActiveTab) => {
      stopAudio();
      setActiveTab(tab);
      if (selectedSurahId !== null) {
        pushRoute(
          buildRoutePath(
            {
              kind: 'surah',
              surahId: selectedSurahId,
              mode: tab,
              portionNumber: focusAyahNumber ? undefined : initialPortionIndex + 1,
              ayahNumber: focusAyahNumber ?? undefined,
            },
            currentSurahMeta
          )
        );
      }
    },
    [currentSurahMeta, focusAyahNumber, initialPortionIndex, selectedSurahId, stopAudio]
  );

  const handleExportBackup = useCallback(() => {
    const json = buildBackupJson(progress, settings, anonProfile);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `zaad-ul-quran-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [anonProfile, progress, settings]);

  const handleImportBackup = useCallback(
    (rawJson: string): { ok: boolean; message: string } => {
      try {
        const parsed = parseBackupJson(rawJson);
        if (parsed.progress) {
          importProgress(parsed.progress);
        }
        if (parsed.settings) {
          importSettings(parsed.settings);
        }
        return {
          ok: true,
          message: 'Backup restored. Your progress, Word Bank, and settings were merged.',
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error ? err.message : 'Invalid backup JSON file.',
        };
      }
    },
    [importProgress, importSettings]
  );

  const handleShareAyah = useCallback(
    (ayah: AyahData) => {
      if (!activeSurahData) return;
      const isIndopak = settings.script === 'indopak';
      const arabicText = ayah.w
        .map((w) => sanitizeArabicDisplay(isIndopak ? w.ti || w.t : w.t).trim())
        .join(' ');
      const deepLinkUrl = buildAbsoluteUrl(
        {
          kind: 'surah',
          surahId: activeSurahData.id,
          mode: 'read',
          ayahNumber: ayah.n,
        },
        activeSurahData
      );
      setShareCardPayload({
        kind: 'ayah',
        surahId: activeSurahData.id,
        surahName: activeSurahData.nameSimple,
        surahArabic: activeSurahData.nameArabic,
        ayahNumber: ayah.n,
        arabicText,
        romanText: ayah.ro,
        urduText: urMap?.[String(ayah.n)] ?? ayah.ur,
        englishText:
          settings.primaryTranslation === 'english' || settings.showBothTranslations
            ? enMap?.[String(ayah.n)]
            : undefined,
        script: settings.script,
        deepLinkUrl,
      });
    },
    [
      activeSurahData,
      enMap,
      settings.primaryTranslation,
      settings.script,
      settings.showBothTranslations,
      urMap,
    ]
  );

  const handleShareGlossaryWord = useCallback(
    (payload: {
      roman: string;
      urdu: string;
      english: string;
      simpleRo: string;
      nuance: string;
    }) => {
      const deepLinkUrl =
        selectedSurahId !== null
          ? buildAbsoluteUrl(
              {
                kind: 'surah',
                surahId: selectedSurahId,
                mode: activeTab,
                portionNumber: initialPortionIndex + 1,
              },
              currentSurahMeta
            )
          : buildAbsoluteUrl({ kind: 'home' });

      setShareCardPayload({
        kind: 'word',
        roman: payload.roman,
        urdu: payload.urdu,
        english: payload.english,
        simpleRo: payload.simpleRo,
        nuance: payload.nuance,
        contextLabel: currentSurahMeta ? `Surah ${currentSurahMeta.nameSimple}` : undefined,
        script: settings.script,
        deepLinkUrl,
      });
    },
    [activeTab, currentSurahMeta, initialPortionIndex, selectedSurahId, settings.script]
  );

  const handleShareInspectedWord = useCallback(() => {
    if (!inspectedWord) return;
    const surahId = activeSurahData?.id ?? selectedSurahId ?? 1;
    const isIndopak = settings.script === 'indopak';
    const arabic = sanitizeArabicDisplay(
      isIndopak ? inspectedWord.word.ti || inspectedWord.word.t : inspectedWord.word.t
    ).trim();
    const deepLinkUrl = buildAbsoluteUrl(
      {
        kind: 'surah',
        surahId,
        mode: activeTab,
        ayahNumber: inspectedWord.ayahNumber,
      },
      currentSurahMeta
    );
    setShareCardPayload({
      kind: 'word',
      roman: inspectedWord.word.ro || 'Quranic Word',
      arabic,
      english: inspectedWord.word.en,
      simpleRo:
        inspectedWord.word.ro && inspectedWord.word.en
          ? `${inspectedWord.word.ro} — ${inspectedWord.word.en}`
          : inspectedWord.word.en || inspectedWord.word.ro || '',
      contextLabel: `Surah ${currentSurahMeta?.nameSimple ?? surahId} (${surahId}:${inspectedWord.ayahNumber})`,
      script: settings.script,
      deepLinkUrl,
    });
  }, [activeSurahData?.id, activeTab, currentSurahMeta, inspectedWord, selectedSurahId, settings.script]);

  const handleRecordReadPosition = useCallback(
    (surahId: number, portionIndex: number, ayahNumber: number) => {
      recordReadPosition(surahId, portionIndex, ayahNumber);
      quranId.syncReadingSessionToQf(surahId, ayahNumber);
    },
    [quranId, recordReadPosition]
  );

  const handleMarkPortionComplete = useCallback(
    (surahId: number, rukuNo: number, totalPortions: number) => {
      markPortionComplete(surahId, rukuNo, totalPortions);
      const portion = activeSurahData?.portions.find((p) => p.rukuNo === rukuNo);
      void quranId.syncActivityDayToQf(surahId, portion?.endAyah ?? 1);
    },
    [activeSurahData?.portions, markPortionComplete, quranId]
  );

  const handleToggleBookmarkAyah = useCallback(
    (surahId: number, ayahNumber: number) => {
      const nextBookmarked = toggleBookmarkedAyah(surahId, ayahNumber);
      void quranId.syncBookmarkToQf(surahId, ayahNumber, nextBookmarked);
    },
    [quranId, toggleBookmarkedAyah]
  );

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <Header
        currentSurah={currentSurahMeta}
        activeTab={activeTab}
        script={settings.script}
        onScriptChange={setScript}
        onBackHome={handleBackHome}
        onTabChange={handleTabChange}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenSurahInfo={activeSurahData ? () => setSurahInfoOpen(true) : undefined}
        onBrowseSurahs={() => handleHomeSectionNavigation('surah-library')}
        onPreviewGlide={() => handleHomeSectionNavigation('silent-glide-preview')}
        onOpenWordBank={() => setWordBankOpen(true)}
        savedWordsCount={Object.keys(progress.savedWords).length}
        quranIdUser={quranId.isSignedIn ? quranId.session?.user ?? { sub: 'quran-id' } : null}
      />

      {indexError ? (
        <div className="mx-auto mt-8 max-w-md rounded-2xl border border-[var(--accent-rose)] bg-[var(--accent-rose-soft)] p-5 text-center text-sm text-[var(--accent-rose)]">
          {indexError}
        </div>
      ) : selectedSurahId === null ? (
        <HomeView
          surahs={surahs}
          progress={progress}
          shouldPromptBackup={shouldPromptBackup}
          isOffline={isOffline}
          script={settings.script}
          onOpenSurah={handleOpenSurah}
          onToggleSaveWord={toggleSavedWord}
          wordBankOpen={wordBankOpen}
          onWordBankOpenChange={setWordBankOpen}
          onOpenBackupSettings={() => setSettingsOpen(true)}
        />
      ) : loadingSurah || !activeSurahData ? (
        <div className="mx-auto max-w-4xl px-4 py-12">
          {surahError ? (
            <div className="rounded-2xl border border-[var(--accent-rose)] bg-[var(--accent-rose-soft)] p-5 text-center text-sm text-[var(--accent-rose)]">
              {surahError}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="h-28 animate-pulse rounded-3xl bg-[var(--bg-surface-muted)]" />
              <div className="h-44 animate-pulse rounded-3xl bg-[var(--bg-surface-muted)]" />
              <div className="h-44 animate-pulse rounded-3xl bg-[var(--bg-surface-muted)]" />
            </div>
          )}
        </div>
      ) : activeTab === 'read' ? (
        <ReadModeView
          surah={activeSurahData}
          initialPortionIndex={initialPortionIndex}
          focusAyahNumber={focusAyahNumber}
          settings={settings}
          activeReciter={activeReciter}
          progress={progress}
          enMap={enMap}
          urMap={urMap}
          loadingEn={loadingEn}
          playingKey={playingKey}
          isPlayingPortion={isPlayingPortion}
          activeWordKey={activeWordKey}
          isLoadingAudio={isLoadingAudio}
          audioError={audioError ?? reciterError}
          autoAdvance={autoAdvance}
          onRequestEnglish={() => {
            if (selectedSurahId !== null) {
              void loadEnglishForSurah(selectedSurahId);
            }
          }}
          onMarkPortionComplete={handleMarkPortionComplete}
          onRecordReadPosition={handleRecordReadPosition}
          onPlayAyah={playAyah}
          onPlayPortion={playPortion}
          onStopAudio={stopAudio}
          subscribeAudioFrame={subscribeAudioFrame}
          onInspectWord={(word, ayahNumber) => setInspectedWord({ word, ayahNumber })}
          onSelectGlossary={(entry, matchedWord) =>
            setGlossarySelection({ entry, matchedWord })
          }
          onJumpToTajweed={handleJumpToTajweed}
          onPortionChange={handlePortionChange}
          onShareAyah={handleShareAyah}
          onOpenTafsir={(ayah) => setTafsirAyah(ayah)}
          bookmarkedAyahs={progress.bookmarkedAyahs}
          onToggleBookmarkAyah={handleToggleBookmarkAyah}
          nextSurah={nextSurahMeta}
          onOpenNextSurah={() => {
            if (nextSurahMeta) {
              handleOpenSurah(nextSurahMeta.id, 'read', 0);
            }
          }}
          onActiveAyahChange={handleActiveAyahChange}
        />
      ) : (
        <TajweedGlideView
          surah={activeSurahData}
          initialPortionIndex={initialPortionIndex}
          focusAyahNumber={focusAyahNumber}
          settings={settings}
          activeReciter={activeReciter}
          isLoadingReciter={isLoadingReciter}
          reciterError={reciterError}
          playingKey={playingKey}
          activeWordKey={activeWordKey}
          isLoadingAudio={isLoadingAudio}
          audioError={audioError}
          onReciterChange={handleReciterChange}
          onPaceChange={setPaceMultiplier}
          onDismissCalibration={dismissCalibration}
          onToggleSpotlightReveal={toggleSpotlightReveal}
          onAyahPracticed={recordTajweedPractice}
          onPlayWord={playWord}
          onPlayAyah={playAyah}
          onStopAudio={stopAudio}
          subscribeAudioFrame={subscribeAudioFrame}
          onInspectWord={(word, ayahNumber) => setInspectedWord({ word, ayahNumber })}
          onPortionChange={handlePortionChange}
        />
      )}

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onThemeChange={setTheme}
        onScriptChange={setScript}
        onPrimaryTranslationChange={setPrimaryTranslation}
        onToggleBothTranslations={toggleBothTranslations}
        onFontScaleChange={setFontScale}
        onToggleTajweedColors={toggleTajweedColors}
        onToggleSpotlightReveal={toggleSpotlightReveal}
        onToggleTajweedMotionEffects={toggleTajweedMotionEffects}
        onSetTajweedColor={setTajweedColor}
        onApplyTajweedPreset={applyTajweedPreset}
        onResetTajweedColors={resetTajweedColors}
        onToggleWbwInline={toggleWbwInline}
        onToggleUrduScript={toggleUrduScript}
        onReciterChange={handleReciterChange}
        onToggleHaptics={toggleHaptics}
        autoAdvance={autoAdvance}
        onToggleAutoAdvance={() => setAutoAdvance((value) => !value)}
        featuredSurahIds={featuredSurahIds}
        dataVersion={DATA_VERSION}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        onResetProgress={() => {
          resetProgress();
          setSettingsOpen(false);
        }}
        quranId={{
          isSignedIn: quranId.isSignedIn,
          isAuthLoading: quranId.isAuthLoading,
          authError: quranId.authError,
          configured: quranId.quranIdConfigured,
          user: quranId.session?.user ?? null,
          syncStatus: quranId.syncStatus,
          lastSyncedAt: quranId.lastSyncedAt,
          remoteStreakDays: quranId.remoteStreakDays,
          onSignIn: () => void quranId.signInWithQuranId(),
          onSignOut: quranId.signOutQuranId,
          onSyncNow: () => void quranId.syncNow(progress),
        }}
      />

      <WordInspectorDialog
        open={Boolean(inspectedWord)}
        onClose={() => setInspectedWord(null)}
        word={inspectedWord?.word ?? null}
        prevWord={inspectedPrevWord}
        nextWord={inspectedNextWord}
        script={settings.script}
        surahId={activeSurahData?.id ?? selectedSurahId ?? 1}
        ayahNumber={inspectedWord?.ayahNumber ?? 1}
        audioUrl={activeSurahData?.audioUrl ?? ''}
        reciter={activeReciter}
        paceMultiplier={settings.paceMultiplier}
        showTajweedColors={settings.showTajweedColors}
        tajweedMotionEffects={settings.tajweedMotionEffects}
        playingKey={playingKey}
        isLoadingAudio={isLoadingAudio}
        onPlayWord={playWord}
        onShareWord={handleShareInspectedWord}
      />

      <GlossaryDialog
        open={Boolean(glossarySelection)}
        onClose={() => setGlossarySelection(null)}
        entry={glossarySelection?.entry ?? null}
        matchedWord={glossarySelection?.matchedWord}
        savedWords={progress.savedWords}
        onToggleSave={toggleSavedWord}
        onSelectVariant={(variantWord) => {
          const nextEntry = findGlossaryEntry(variantWord) ?? glossarySelection?.entry;
          if (nextEntry) {
            setGlossarySelection({ entry: nextEntry, matchedWord: variantWord });
          }
        }}
        onShareWord={handleShareGlossaryWord}
      />

      <ShareCardDialog
        payload={shareCardPayload}
        onClose={() => setShareCardPayload(null)}
      />

      {activeSurahData ? (
        <>
          <TafsirDialog
            open={Boolean(tafsirAyah)}
            onClose={() => setTafsirAyah(null)}
            surahId={activeSurahData.id}
            surahName={activeSurahData.nameSimple}
            ayah={tafsirAyah}
            script={settings.script}
          />
          <SurahInfoDialog
            open={surahInfoOpen}
            onClose={() => setSurahInfoOpen(false)}
            surah={activeSurahData}
          />
        </>
      ) : null}
    </div>
  );
}

export default App;
