import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  FileText,
  ListChecks,
  Menu,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipForward,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  DEFAULT_SPEED,
  makeChapterKey,
  makePartKey,
  SPEED_OPTIONS,
  type ThemeColor,
  usePlayerStore,
} from './store/usePlayerStore';
import { highlightKeywords } from './utils/highlightKeywords';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

interface ThemeStyle {
  label: string;
  swatchClass: string;
  headerBg: string;
  tabActiveText: string;
  examText: string;
  progressFill: string;
  keyPointsBorder: string;
  keyPointsTitle: string;
  activeRowBg: string;
  activeIconBg: string;
  idleIconText: string;
  nextUnitCard: string;
  autoNextOn: string;
  seekAccent: string;
  speedActive: string;
  playMainBtn: string;
  activeSentence: string;
}

const THEME_OPTIONS: ThemeColor[] = ['blue', 'green', 'pink'];

const THEME_STYLES: Record<ThemeColor, ThemeStyle> = {
  blue: {
    label: 'ブルー（標準）',
    swatchClass: 'bg-blue-600',
    headerBg: 'bg-gradient-to-br from-blue-900 to-blue-600',
    tabActiveText: 'text-blue-900',
    examText: 'text-blue-600',
    progressFill: 'bg-gradient-to-r from-blue-600 to-emerald-500',
    keyPointsBorder: 'border-blue-200',
    keyPointsTitle: 'text-blue-700',
    activeRowBg: 'bg-blue-50',
    activeIconBg: 'bg-blue-600 border-blue-600 text-white',
    idleIconText: 'text-blue-600',
    nextUnitCard: 'border-blue-200 bg-gradient-to-br from-blue-50 to-white text-blue-700',
    autoNextOn: 'bg-blue-50 text-blue-700 border-blue-300',
    seekAccent: 'accent-blue-600',
    speedActive: 'bg-blue-50 text-blue-700',
    playMainBtn: 'bg-blue-600 shadow-blue-600/35',
    activeSentence: 'bg-blue-50/95 border-l-4 border-blue-600 text-slate-950',
  },
  green: {
    label: 'グリーン',
    swatchClass: 'bg-emerald-600',
    headerBg: 'bg-gradient-to-br from-emerald-900 to-teal-600',
    tabActiveText: 'text-emerald-900',
    examText: 'text-emerald-600',
    progressFill: 'bg-gradient-to-r from-emerald-600 to-teal-400',
    keyPointsBorder: 'border-emerald-200',
    keyPointsTitle: 'text-emerald-700',
    activeRowBg: 'bg-emerald-50',
    activeIconBg: 'bg-emerald-600 border-emerald-600 text-white',
    idleIconText: 'text-emerald-600',
    nextUnitCard: 'border-emerald-200 bg-gradient-to-br from-emerald-50 to-white text-emerald-700',
    autoNextOn: 'bg-emerald-50 text-emerald-700 border-emerald-300',
    seekAccent: 'accent-emerald-600',
    speedActive: 'bg-emerald-50 text-emerald-700',
    playMainBtn: 'bg-emerald-600 shadow-emerald-600/35',
    activeSentence: 'bg-emerald-50/95 border-l-4 border-emerald-600 text-slate-950',
  },
  pink: {
    label: 'ピンク',
    swatchClass: 'bg-pink-500',
    headerBg: 'bg-gradient-to-br from-pink-700 to-rose-500',
    tabActiveText: 'text-pink-900',
    examText: 'text-pink-600',
    progressFill: 'bg-gradient-to-r from-pink-500 to-rose-400',
    keyPointsBorder: 'border-pink-200',
    keyPointsTitle: 'text-pink-700',
    activeRowBg: 'bg-pink-50',
    activeIconBg: 'bg-pink-500 border-pink-500 text-white',
    idleIconText: 'text-pink-500',
    nextUnitCard: 'border-pink-200 bg-gradient-to-br from-pink-50 to-white text-pink-700',
    autoNextOn: 'bg-pink-50 text-pink-700 border-pink-300',
    seekAccent: 'accent-pink-500',
    speedActive: 'bg-pink-50 text-pink-700',
    playMainBtn: 'bg-pink-500 shadow-pink-500/35',
    activeSentence: 'bg-pink-50/95 border-l-4 border-pink-500 text-slate-950',
  },
};

export default function App() {
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [showScriptSheet, setShowScriptSheet] = useState(false);
  const [isUserScrolling, setIsUserScrolling] = useState(false);
  const userScrollTimerRef = useRef<number | null>(null);
  const activeSentenceRef = useRef<HTMLButtonElement | null>(null);

  const manifest = usePlayerStore((s) => s.manifest);
  const selectedCategoryId = usePlayerStore((s) => s.selectedCategoryId);
  const selectedCourseId = usePlayerStore((s) => s.selectedCourseId);
  const courseDetail = usePlayerStore((s) => s.courseDetail);
  const loading = usePlayerStore((s) => s.loading);
  const error = usePlayerStore((s) => s.error);

  const playingTrack = usePlayerStore((s) => s.playingTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const playbackRate = usePlayerStore((s) => s.playbackRate);
  const themeColor = usePlayerStore((s) => s.themeColor);
  const autoNext = usePlayerStore((s) => s.autoNext);
  const completedIds = usePlayerStore((s) => s.completedIds);
  const expandedChapters = usePlayerStore((s) => s.expandedChapters);
  const showKeyPoints = usePlayerStore((s) => s.showKeyPoints);

  const selectCategory = usePlayerStore((s) => s.selectCategory);
  const selectCourse = usePlayerStore((s) => s.selectCourse);
  const selectTrack = usePlayerStore((s) => s.selectTrack);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const seekTo = usePlayerStore((s) => s.seekTo);
  const seekBy = usePlayerStore((s) => s.seekBy);
  const playNextTrack = usePlayerStore((s) => s.playNextTrack);
  const setPlaybackRate = usePlayerStore((s) => s.setPlaybackRate);
  const setThemeColor = usePlayerStore((s) => s.setThemeColor);
  const toggleAutoNext = usePlayerStore((s) => s.toggleAutoNext);
  const toggleCompleted = usePlayerStore((s) => s.toggleCompleted);
  const toggleChapter = usePlayerStore((s) => s.toggleChapter);
  const toggleKeyPoints = usePlayerStore((s) => s.toggleKeyPoints);

  const location = useLocation();
  const navigate = useNavigate();

  const theme = THEME_STYLES[themeColor] ?? THEME_STYLES.blue;

  const activeCategory = useMemo(() => {
    if (!manifest) return null;
    return (
      manifest.categories.find((c) => c.id === selectedCategoryId) ?? manifest.categories[0] ?? null
    );
  }, [manifest, selectedCategoryId]);

  // URL ハッシュ (#/sonpo, #/awamori-meister) と現在の選択カテゴリを同期
  useEffect(() => {
    if (!manifest) return;
    const rawSlug = location.pathname.replace(/^\/+/, '').split('/')[0];
    if (!rawSlug) {
      const target = activeCategory ?? manifest.categories[0];
      if (target) {
        navigate(`/${target.slug ?? target.id}`, { replace: true });
      }
      return;
    }
    const matched = manifest.categories.find((c) => (c.slug ?? c.id) === rawSlug);
    if (matched && matched.id !== selectedCategoryId) {
      void selectCategory(matched.id);
    }
  }, [manifest, location.pathname, selectedCategoryId, activeCategory, navigate, selectCategory]);

  const activeSummary = useMemo(() => {
    if (!activeCategory) return null;
    return activeCategory.courses.find((c) => c.id === selectedCourseId) ?? null;
  }, [activeCategory, selectedCourseId]);

  const nextActiveCourse = useMemo(() => {
    if (!activeCategory || !selectedCourseId) return null;
    const activeCourses = activeCategory.courses.filter((c) => c.status === 'active');
    const idx = activeCourses.findIndex((c) => c.id === selectedCourseId);
    if (idx < 0 || idx >= activeCourses.length - 1) return null;
    return activeCourses[idx + 1];
  }, [activeCategory, selectedCourseId]);

  const firstActiveCourse = useMemo(() => {
    if (!activeCategory) return null;
    return activeCategory.courses.find((c) => c.status === 'active') ?? null;
  }, [activeCategory]);

  const viewingFlatParts = useMemo(() => {
    if (!courseDetail) return [];
    return courseDetail.chapters.flatMap((chapter) =>
      chapter.parts.map((part) => ({ chapter, part })),
    );
  }, [courseDetail]);

  const canPlayNext = useMemo(() => {
    if (!playingTrack) return false;
    const flat = playingTrack.course.chapters.flatMap((ch) => ch.parts);
    const idx = flat.findIndex((p) => p.id === playingTrack.part.id);
    if (idx >= 0 && idx < flat.length - 1) return true;
    if (!manifest) return false;
    return manifest.categories.some((cat) => {
      const active = cat.courses.filter((c) => c.status === 'active');
      const cIdx = active.findIndex((c) => c.id === playingTrack.course.id);
      return cIdx >= 0 && cIdx < active.length - 1;
    });
  }, [playingTrack, manifest]);

  const completedCount = useMemo(() => {
    if (!courseDetail) return 0;
    return viewingFlatParts.filter(
      (item) => completedIds[makePartKey(courseDetail.id, item.part.id)],
    ).length;
  }, [courseDetail, viewingFlatParts, completedIds]);

  const progressPct =
    viewingFlatParts.length > 0 ? Math.round((completedCount / viewingFlatParts.length) * 100) : 0;

  const activeSentenceIndex = useMemo(() => {
    const timed = playingTrack?.part.timedSentences;
    if (!timed || timed.length === 0) return -1;
    const idx = timed.findIndex((s) => currentTime >= s.start && currentTime < s.end);
    if (idx >= 0) return idx;
    if (currentTime >= timed[timed.length - 1].start) return timed.length - 1;
    return 0;
  }, [playingTrack, currentTime]);

  const handleUserScrollInteraction = useCallback(() => {
    setIsUserScrolling(true);
    if (userScrollTimerRef.current !== null) {
      window.clearTimeout(userScrollTimerRef.current);
    }
    userScrollTimerRef.current = window.setTimeout(() => {
      setIsUserScrolling(false);
      userScrollTimerRef.current = null;
    }, 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (userScrollTimerRef.current !== null) {
        window.clearTimeout(userScrollTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!showScriptSheet || isUserScrolling || activeSentenceIndex < 0) return;
    activeSentenceRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  }, [showScriptSheet, isUserScrolling, activeSentenceIndex]);

  return (
    <div className="min-h-screen pb-44 bg-slate-100 text-slate-900" data-theme={themeColor}>
      <header className={`${theme.headerBg} text-white px-4 pt-5 pb-5 transition-colors`}>
        <div className="max-w-2xl mx-auto">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="mb-2">
                <img
                  src={`${import.meta.env.BASE_URL}logo-banner.png`}
                  alt="聴くだけ合格！"
                  className="app-logo h-11 sm:h-12 w-auto object-contain"
                />
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight mb-3.5">
                {activeCategory
                  ? `${activeCategory.title} / ${activeSummary?.shortTitle ?? ''}`
                  : '読み込み中...'}
              </h1>
            </div>

            <div className="relative">
              <button
                type="button"
                className="menu-btn p-2 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer transition-colors"
                aria-label="メニュー"
                aria-expanded={showSettingsMenu}
                onClick={() => setShowSettingsMenu((v) => !v)}
              >
                <Menu size={22} />
              </button>

              {showSettingsMenu && (
                <div
                  className="app-menu animate-pop-in origin-top-right absolute right-0 mt-2 w-60 bg-white text-slate-900 border border-slate-200 rounded-2xl shadow-xl p-2 z-50"
                  role="menu"
                  aria-label="メニュー"
                >
                  {manifest && (
                    <div className="pb-2 mb-2 border-b border-slate-100">
                      <div className="px-2.5 py-1.5 text-xs font-bold text-slate-500">
                        対象資格の切り替え
                      </div>
                      {manifest.categories.map((cat) => {
                        const isActive = cat.id === activeCategory?.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={isActive}
                            className={`category-option w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-sm font-semibold cursor-pointer transition-colors ${
                              isActive
                                ? 'bg-slate-100 text-slate-900'
                                : 'hover:bg-slate-50 text-slate-700'
                            }`}
                            onClick={() => {
                              navigate(`/${cat.slug ?? cat.id}`);
                              void selectCategory(cat.id);
                              setShowSettingsMenu(false);
                            }}
                          >
                            <span className="truncate">{cat.title}</span>
                            {isActive && <Check size={14} className="text-slate-700 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="px-2.5 py-1.5 text-xs font-bold text-slate-500">カラーテーマ</div>
                  {THEME_OPTIONS.map((opt) => {
                    const optStyle = THEME_STYLES[opt];
                    const selected = opt === themeColor;
                    return (
                      <button
                        key={opt}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        className={`theme-option w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-sm font-semibold cursor-pointer transition-colors ${
                          selected
                            ? 'bg-slate-100 text-slate-900'
                            : 'hover:bg-slate-50 text-slate-700'
                        }`}
                        onClick={() => {
                          setThemeColor(opt);
                          setShowSettingsMenu(false);
                        }}
                      >
                        <span className="flex items-center gap-2">
                          <span className={`w-3.5 h-3.5 rounded-full ${optStyle.swatchClass}`} />
                          <span>{optStyle.label}</span>
                        </span>
                        {selected && <Check size={14} className="text-slate-700" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {manifest && activeCategory && (
            <div
              className="unit-tabs-container flex flex-wrap gap-1.5 mt-1 pt-2.5 border-t border-white/20"
              role="tablist"
              aria-label="単位・科目選択"
            >
              {activeCategory.courses.map((course) => {
                const isActive = course.id === selectedCourseId;
                const isSoon = course.status === 'coming_soon';
                return (
                  <button
                    key={course.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`unit-tab inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-sm font-semibold border cursor-pointer transition-colors ${
                      isActive
                        ? `active bg-white/95 ${theme.tabActiveText} border-white`
                        : 'bg-slate-900/20 text-white/90 border-white/25 hover:bg-slate-900/35'
                    } ${isSoon ? 'opacity-70' : ''}`}
                    onClick={() => void selectCourse(course.id)}
                  >
                    <span>{course.shortTitle}</span>
                    {isSoon && <span className="text-xs bg-white/20 px-1 rounded">準備中</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </header>

      <main
        key={`${selectedCategoryId}:${selectedCourseId}`}
        className="max-w-2xl mx-auto p-4 flex flex-col gap-3.5 animate-page-enter"
      >
        {loading && (
          <div className="status-msg text-center py-10 text-base text-slate-500">
            コンテンツを読み込んでいます...
          </div>
        )}
        {error && (
          <div className="status-msg text-center py-10 text-base text-red-600">{error}</div>
        )}

        {!loading && !error && activeSummary?.status === 'coming_soon' && (
          <section className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <h2 className="text-lg font-bold">{activeSummary.title}</h2>
            <p className="text-sm text-slate-500 mt-2">{activeSummary.description}</p>
            <div className="text-center py-5 text-base text-slate-500">
              この単位の音声コンテンツはただいま制作中です（順次公開予定）。
            </div>
          </section>
        )}

        {!loading && !error && courseDetail && (
          <>
            <section className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
              <div className="mb-2">
                <h2 className="text-lg font-bold leading-snug">{courseDetail.title}</h2>
                {courseDetail.examInfo && (
                  <div className={`text-sm ${theme.examText} font-semibold mt-0.5`}>
                    {courseDetail.examInfo}
                  </div>
                )}
              </div>
              <p className="text-sm text-slate-500 mb-3 leading-relaxed">
                {activeSummary?.description}
              </p>
              <div className="progress-row flex justify-between items-center text-sm font-semibold text-slate-500 mb-1.5">
                <span>
                  学習進捗: {completedCount} / {viewingFlatParts.length} パート完了
                </span>
                <span>{progressPct}%</span>
              </div>
              <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className={`h-full ${theme.progressFill} rounded-full transition-all duration-300`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </section>

            {courseDetail.chapters.map((chapter) => {
              const chKey = makeChapterKey(courseDetail.id, chapter.number);
              const isExpanded = expandedChapters[chKey] ?? chapter.number === 1;
              const totalSec = chapter.parts.reduce((sum, p) => sum + (p.durationSec || 0), 0);
              const doneInChapter = chapter.parts.filter(
                (p) => completedIds[makePartKey(courseDetail.id, p.id)],
              ).length;
              const isChapterDone =
                chapter.parts.length > 0 && doneInChapter === chapter.parts.length;

              return (
                <section
                  key={chKey}
                  className={`bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs ${
                    chapter.comingSoon ? 'opacity-70' : ''
                  }`}
                >
                  <button
                    type="button"
                    className="chapter-header w-full px-4 py-3.5 text-left flex justify-between items-center gap-3 cursor-pointer hover:bg-slate-50/70 transition-colors"
                    onClick={() => {
                      if (!chapter.comingSoon) toggleChapter(courseDetail.id, chapter.number);
                    }}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-lg font-bold text-slate-900">{chapter.title}</span>
                        {chapter.comingSoon ? (
                          <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-50 text-slate-500 border border-slate-200">
                            順次追加予定
                          </span>
                        ) : (
                          <span
                            className={`text-xs font-bold px-2 py-0.5 rounded-full border ${
                              isChapterDone
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-50 text-slate-500 border-slate-200'
                            }`}
                          >
                            {doneInChapter}/{chapter.parts.length} ・ 約
                            {Math.max(1, Math.round(totalSec / 60))}分
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-500 mt-1">{chapter.description}</p>
                    </div>
                    {!chapter.comingSoon &&
                      (isExpanded ? (
                        <ChevronUp size={18} className="text-slate-400 shrink-0" />
                      ) : (
                        <ChevronDown size={18} className="text-slate-400 shrink-0" />
                      ))}
                  </button>

                  {!chapter.comingSoon && isExpanded && (
                    <div className="border-t border-slate-200 divide-y divide-slate-200 animate-accordion-in">
                      {chapter.parts.map((part) => {
                        const isActiveTrack =
                          playingTrack?.course.id === courseDetail.id &&
                          playingTrack?.part.id === part.id;
                        const isChecked = Boolean(
                          completedIds[makePartKey(courseDetail.id, part.id)],
                        );

                        return (
                          <div
                            key={part.id}
                            className={`part-row flex items-center gap-2.5 px-4 py-3 transition-colors ${
                              isActiveTrack ? `active ${theme.activeRowBg}` : 'hover:bg-slate-50/60'
                            }`}
                          >
                            <button
                              type="button"
                              className="part-play-btn flex-1 min-w-0 text-left flex items-center gap-3 cursor-pointer"
                              onClick={() => {
                                if (isActiveTrack) {
                                  togglePlayPause();
                                } else {
                                  selectTrack(courseDetail, chapter, part, true);
                                }
                              }}
                            >
                              <div
                                className={`w-9 h-9 rounded-full grid place-items-center shrink-0 border ${
                                  isActiveTrack
                                    ? theme.activeIconBg
                                    : `bg-slate-50 border-slate-200 ${theme.idleIconText}`
                                }`}
                              >
                                {isActiveTrack && isPlaying ? (
                                  <Pause size={16} />
                                ) : (
                                  <Play size={16} className="ml-0.5" />
                                )}
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="text-base font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                                  <span>{part.title}</span>
                                  {part.type === 'quiz' && (
                                    <span className="text-xs font-bold px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200">
                                      音声クイズ
                                    </span>
                                  )}
                                </div>
                                <div className="text-sm text-slate-500 mt-0.5 flex items-center gap-1">
                                  {part.type === 'lesson' ? (
                                    <>
                                      <BookOpen size={13} />
                                      <span>解説</span>
                                    </>
                                  ) : (
                                    <span>確認問題</span>
                                  )}
                                  <span>・ {formatTime(part.durationSec)}</span>
                                </div>
                              </div>
                            </button>

                            <button
                              type="button"
                              className={`part-check-btn p-1.5 rounded-full grid place-items-center shrink-0 cursor-pointer transition-colors ${
                                isChecked
                                  ? 'checked text-emerald-500'
                                  : 'text-slate-300 hover:text-slate-400'
                              }`}
                              aria-label={isChecked ? '完了を解除' : '完了としてマーク'}
                              onClick={() => toggleCompleted(courseDetail.id, part.id)}
                            >
                              {isChecked ? <CheckCircle2 size={22} /> : <Circle size={22} />}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}

            {(nextActiveCourse ||
              (firstActiveCourse && firstActiveCourse.id !== selectedCourseId)) && (
              <section className="mt-1">
                {nextActiveCourse ? (
                  <button
                    type="button"
                    className={`next-unit-btn w-full border ${theme.nextUnitCard} rounded-2xl px-4 py-4 flex items-center justify-between gap-3 cursor-pointer text-left shadow-xs active:scale-[0.99] transition-transform`}
                    onClick={() => {
                      void selectCourse(nextActiveCourse.id);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className="text-xs font-bold text-slate-500">次の単元へ進む</span>
                      <span className="text-base font-extrabold">
                        {nextActiveCourse.shortTitle}
                      </span>
                    </div>
                    <ArrowRight size={20} className="shrink-0" />
                  </button>
                ) : (
                  firstActiveCourse && (
                    <button
                      type="button"
                      className="next-unit-btn w-full border border-slate-200 bg-white text-slate-800 rounded-2xl px-4 py-4 flex items-center justify-between gap-3 cursor-pointer text-left shadow-xs active:scale-[0.99] transition-transform"
                      onClick={() => {
                        void selectCourse(firstActiveCourse.id);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                    >
                      <div className="flex flex-col gap-0.5">
                        <span className="text-xs font-bold text-slate-500">
                          この資格の全単元を最後まで表示しました
                        </span>
                        <span className="text-base font-extrabold">
                          最初の単元（{firstActiveCourse.shortTitle}）へ戻る
                        </span>
                      </div>
                      <ArrowRight size={20} className="shrink-0" />
                    </button>
                  )
                )}
              </section>
            )}
          </>
        )}
      </main>

      {playingTrack && showScriptSheet && (
        <>
          <div
            className="script-backdrop fixed inset-0 bg-slate-900/45 z-40 transition-opacity"
            aria-hidden="true"
            onClick={() => setShowScriptSheet(false)}
          />
          <section
            className="script-sheet animate-slide-up fixed inset-x-0 bottom-[156px] max-w-2xl mx-auto bg-white rounded-t-3xl border border-slate-200 shadow-2xl z-50 flex flex-col max-h-[58vh]"
            role="dialog"
            aria-label="読み上げ原稿"
          >
            <div className="flex justify-center pt-2.5 pb-1 shrink-0">
              <div className="w-10 h-1 rounded-full bg-slate-300" />
            </div>
            <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className={`text-sm font-bold ${theme.keyPointsTitle} truncate`}>
                  読み上げ原稿（{playingTrack.part.title}）
                </div>
                <div className="text-xs text-slate-500 flex items-center gap-2">
                  <span>
                    {playingTrack.course.shortTitle} ・ {playingTrack.chapter.title}
                  </span>
                  {isUserScrolling && (
                    <button
                      type="button"
                      className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 cursor-pointer"
                      onClick={() => {
                        if (userScrollTimerRef.current !== null) {
                          window.clearTimeout(userScrollTimerRef.current);
                          userScrollTimerRef.current = null;
                        }
                        setIsUserScrolling(false);
                      }}
                    >
                      手動中（5秒後に自動追従 / 今すぐ戻る）
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer shrink-0"
                onClick={() => setShowScriptSheet(false)}
                aria-label="原稿を閉じる"
              >
                <X size={18} />
              </button>
            </div>
            <div
              className="script-scroll-area p-4 overflow-y-auto text-base leading-7 text-slate-700 space-y-2"
              onWheel={handleUserScrollInteraction}
              onTouchStart={handleUserScrollInteraction}
              onTouchMove={handleUserScrollInteraction}
              onPointerDown={handleUserScrollInteraction}
            >
              {playingTrack.part.timedSentences && playingTrack.part.timedSentences.length > 0 ? (
                playingTrack.part.timedSentences.map((seg, idx) => {
                  const isActive = idx === activeSentenceIndex;
                  return (
                    <button
                      key={`${seg.start}-${seg.text.slice(0, 12)}`}
                      ref={isActive ? activeSentenceRef : null}
                      type="button"
                      onClick={() => seekTo(seg.start)}
                      className={`script-sentence w-full text-left block rounded-lg px-2.5 py-1.5 transition-colors cursor-pointer ${
                        seg.paragraphBreak ? 'mt-3' : ''
                      } ${isActive ? `${theme.activeSentence} active` : 'hover:bg-slate-50'}`}
                    >
                      {highlightKeywords(seg.text)}
                    </button>
                  );
                })
              ) : (
                <div className="space-y-3">
                  {(playingTrack.part.script ?? '')
                    .split(/\n\s*\n/)
                    .filter(Boolean)
                    .map((para) => (
                      <p key={para.slice(0, 20)}>{highlightKeywords(para)}</p>
                    ))}
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {playingTrack && (
        <footer className="fixed inset-x-0 bottom-0 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_20px_rgba(15,23,42,0.12)] px-4 pt-2.5 pb-[calc(12px+env(safe-area-inset-bottom))] z-50">
          <div className="max-w-2xl mx-auto">
            {showKeyPoints &&
              playingTrack.part.keyPoints &&
              playingTrack.part.keyPoints.length > 0 && (
                <div
                  className={`keypoints-panel animate-slide-up mb-2.5 bg-slate-50 border ${theme.keyPointsBorder} rounded-xl px-3.5 py-2.5`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div
                      className={`keypoints-title flex items-center gap-1.5 text-sm font-bold ${theme.keyPointsTitle} min-w-0`}
                    >
                      <ListChecks size={17} className="shrink-0" />
                      <span className="truncate">
                        要点（{playingTrack.course.shortTitle}）：{playingTrack.part.title}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="p-1 rounded-lg text-slate-500 hover:bg-slate-200/60 cursor-pointer shrink-0"
                      onClick={toggleKeyPoints}
                      aria-label="要点を閉じる"
                    >
                      <ChevronDown size={18} />
                    </button>
                  </div>
                  <ul className="keypoints-list pl-5 list-disc text-sm text-slate-700 space-y-1 leading-relaxed max-h-40 overflow-y-auto pr-1">
                    {playingTrack.part.keyPoints.map((kp) => (
                      <li key={kp}>{kp}</li>
                    ))}
                  </ul>
                </div>
              )}

            <div className="min-w-0 mb-2">
              <div className="player-chapter-label text-xs text-slate-500 truncate">
                {playingTrack.course.shortTitle} ・ {playingTrack.chapter.title}
              </div>
              <div className="text-sm font-bold text-slate-900 truncate">
                {playingTrack.part.title}
              </div>
            </div>

            <div className="flex items-center gap-2 mb-2 flex-wrap">
              {playingTrack.part.keyPoints && playingTrack.part.keyPoints.length > 0 && (
                <button
                  type="button"
                  aria-expanded={showKeyPoints}
                  className={`keypoints-toggle-btn inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full border whitespace-nowrap cursor-pointer transition-colors ${
                    showKeyPoints
                      ? theme.autoNextOn
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                  onClick={toggleKeyPoints}
                >
                  <ListChecks size={14} className="shrink-0" />
                  <span>
                    {showKeyPoints
                      ? '要点を閉じる'
                      : `要点 (${playingTrack.part.keyPoints.length})`}
                  </span>
                </button>
              )}
              {(playingTrack.part.script || playingTrack.part.timedSentences?.length) && (
                <button
                  type="button"
                  aria-expanded={showScriptSheet}
                  className={`script-toggle-btn inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full border whitespace-nowrap cursor-pointer transition-colors ${
                    showScriptSheet
                      ? theme.autoNextOn
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                  onClick={() => setShowScriptSheet((v) => !v)}
                >
                  <FileText size={14} className="shrink-0" />
                  <span>{showScriptSheet ? '原稿を閉じる' : '原稿'}</span>
                </button>
              )}
              <button
                type="button"
                className={`autonext-btn text-xs font-bold px-2.5 py-1 rounded-full border whitespace-nowrap cursor-pointer transition-colors ${
                  autoNext ? theme.autoNextOn : 'bg-slate-50 text-slate-500 border-slate-200'
                }`}
                onClick={toggleAutoNext}
              >
                連続再生: {autoNext ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs tabular-nums text-slate-500 min-w-[40px]">
                {formatTime(currentTime)}
              </span>
              <input
                type="range"
                className={`flex-1 h-1.5 ${theme.seekAccent} cursor-pointer`}
                min={0}
                max={duration || playingTrack.part.durationSec || 100}
                value={Math.min(currentTime, duration || playingTrack.part.durationSec || 100)}
                onChange={(e) => seekTo(Number(e.target.value))}
                aria-label="再生位置"
              />
              <span className="text-xs tabular-nums text-slate-500 min-w-[40px] text-right">
                {formatTime(duration || playingTrack.part.durationSec)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="relative">
                {showSpeedMenu && (
                  <div
                    className="animate-pop-in origin-bottom-left absolute bottom-[calc(100%+8px)] left-0 bg-white border border-slate-200 rounded-xl shadow-xl p-1.5 flex flex-col gap-0.5 z-60"
                    role="menu"
                  >
                    {SPEED_OPTIONS.map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        role="menuitem"
                        className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold text-left whitespace-nowrap cursor-pointer ${
                          spd === playbackRate
                            ? theme.speedActive
                            : 'text-slate-800 hover:bg-slate-50'
                        }`}
                        onClick={() => {
                          setPlaybackRate(spd);
                          setShowSpeedMenu(false);
                        }}
                      >
                        {spd}x {spd === DEFAULT_SPEED ? '(標準)' : ''}
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  className="speed-btn border border-slate-200 bg-slate-50 text-slate-900 text-sm font-bold px-3 py-1.5 rounded-xl cursor-pointer min-w-[64px]"
                  onClick={() => setShowSpeedMenu((v) => !v)}
                >
                  {playbackRate}x
                </button>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  className="p-2 rounded-full text-slate-800 hover:bg-slate-100 cursor-pointer"
                  aria-label="15秒戻す"
                  onClick={() => seekBy(-15)}
                >
                  <RotateCcw size={20} />
                </button>

                <button
                  type="button"
                  className={`w-12 h-12 rounded-full ${theme.playMainBtn} text-white grid place-items-center cursor-pointer shadow-md active:scale-95 transition-transform`}
                  aria-label={isPlaying ? '一時停止' : '再生'}
                  onClick={togglePlayPause}
                >
                  {isPlaying ? <Pause size={22} /> : <Play size={22} className="ml-0.5" />}
                </button>

                <button
                  type="button"
                  className="p-2 rounded-full text-slate-800 hover:bg-slate-100 cursor-pointer"
                  aria-label="15秒進める"
                  onClick={() => seekBy(15)}
                >
                  <RotateCw size={20} />
                </button>
              </div>

              <button
                type="button"
                className="p-2 rounded-full text-slate-800 hover:bg-slate-100 disabled:opacity-35 disabled:cursor-default cursor-pointer"
                aria-label="次のパートへ"
                disabled={!canPlayNext}
                onClick={() => void playNextTrack()}
              >
                <SkipForward size={20} />
              </button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
