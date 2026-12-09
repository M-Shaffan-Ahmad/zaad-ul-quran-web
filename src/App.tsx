import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Header, type ActiveTab } from './components/Header';
import { HomeView } from './components/HomeView';
import { ReadModeView } from './components/ReadModeView';
import { TajweedGlideView } from './components/TajweedGlideView';
import { SettingsDialog } from './components/SettingsDialog';
import { WordInspectorDialog } from './components/WordInspectorDialog';
import { GlossaryDialog } from './components/GlossaryDialog';
import { useProgress } from './hooks/useProgress';
import { useSettings } from './hooks/useSettings';
import { useQuranAudio } from './hooks/useQuranAudio';
import { useReciterAudioData } from './hooks/useReciterAudioData';
import { useTranslationPack } from './hooks/useTranslationPack';
import { findGlossaryEntry, type GlossaryEntry } from './data/romanGlossary';
import { getReciterById, type ReciterId } from './data/reciters';
import type { SurahData, SurahMeta, WordData } from './types/quran';

const DATA_VERSION = 'v10';

export function App() {
  const [surahs, setSurahs] = useState<SurahMeta[]>([]);
  const [indexError, setIndexError] = useState<string | null>(null);

  const [selectedSurahId, setSelectedSurahId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('read');
  const [initialPortionIndex, setInitialPortionIndex] = useState(0);
  const [focusAyahNumber, setFocusAyahNumber] = useState<number | null>(null);

  const [surahData, setSurahData] = useState<SurahData | null>(null);
  const [loadingSurah, setLoadingSurah] = useState(false);
  const [surahError, setSurahError] = useState<string | null>(null);
  const surahCacheRef = useRef<Map<string, SurahData>>(new Map());

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [inspectedWord, setInspectedWord] = useState<{
    word: WordData;
    ayahNumber: number;
  } | null>(null);
  const [glossarySelection, setGlossarySelection] = useState<{
    entry: GlossaryEntry;
    matchedWord: string;
  } | null>(null);

  const {
    progress,
    togglePortionComplete,
    recordReadPosition,
    recordTajweedPractice,
    toggleSavedWord,
    resetProgress,
  } = useProgress();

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

  const handleReciterChange = useCallback(
    (nextId: ReciterId) => {
      stopAudio();
      setReciterId(nextId);
    },
    [setReciterId, stopAudio]
  );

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

  // Load selected Surah JSON when selectedSurahId changes
  useEffect(() => {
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
  }, [selectedSurahId, DATA_VERSION]);

  const currentSurahMeta = useMemo(() => {
    if (selectedSurahId === null) return null;
    return surahs.find((s) => s.id === selectedSurahId) ?? null;
  }, [selectedSurahId, surahs]);

  const handleOpenSurah = useCallback(
    (surahId: number, mode: ActiveTab = 'read', portionIndex = 0) => {
      stopAudio();
      setSelectedSurahId(surahId);
      setActiveTab(mode);
      setInitialPortionIndex(portionIndex);
      setFocusAyahNumber(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [stopAudio]
  );

  const handleBackHome = useCallback(() => {
    stopAudio();
    setSelectedSurahId(null);
    setFocusAyahNumber(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [stopAudio]);

  const handleJumpToTajweed = useCallback(
    (portionIndex: number, ayahNumber?: number) => {
      stopAudio();
      setInitialPortionIndex(portionIndex);
      setFocusAyahNumber(ayahNumber ?? null);
      setActiveTab('tajweed');
    },
    [stopAudio]
  );

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <Header
        currentSurah={currentSurahMeta}
        activeTab={activeTab}
        onBackHome={handleBackHome}
        onTabChange={(tab) => {
          stopAudio();
          setActiveTab(tab);
        }}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {indexError ? (
        <div className="mx-auto mt-8 max-w-md rounded-2xl border border-[var(--accent-rose)] bg-[var(--accent-rose-soft)] p-5 text-center text-sm text-[var(--accent-rose)]">
          {indexError}
        </div>
      ) : selectedSurahId === null ? (
        <HomeView
          surahs={surahs}
          progress={progress}
          onOpenSurah={handleOpenSurah}
          onToggleSaveWord={toggleSavedWord}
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
          onScriptChange={setScript}
          onRequestEnglish={() => {
            if (selectedSurahId !== null) {
              void loadEnglishForSurah(selectedSurahId);
            }
          }}
          onTogglePortionComplete={togglePortionComplete}
          onRecordReadPosition={recordReadPosition}
          onPlayAyah={playAyah}
          onPlayPortion={playPortion}
          onStopAudio={stopAudio}
          subscribeAudioFrame={subscribeAudioFrame}
          onInspectWord={(word, ayahNumber) => setInspectedWord({ word, ayahNumber })}
          onSelectGlossary={(entry, matchedWord) =>
            setGlossarySelection({ entry, matchedWord })
          }
          onJumpToTajweed={handleJumpToTajweed}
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
          onToggleSpotlightReveal={toggleSpotlightReveal}
          onAyahPracticed={recordTajweedPractice}
          onPlayWord={playWord}
          onPlayAyah={playAyah}
          onStopAudio={stopAudio}
          subscribeAudioFrame={subscribeAudioFrame}
          onInspectWord={(word, ayahNumber) => setInspectedWord({ word, ayahNumber })}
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
        onResetProgress={() => {
          resetProgress();
          setSettingsOpen(false);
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
      />
    </div>
  );
}

export default App;
