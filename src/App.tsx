import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Headphones,
  ListChecks,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipForward,
} from 'lucide-react';
import type { ChapterItem, CourseDetail, CoursesManifest, PartItem } from './types';

const SPEED_OPTIONS = [0.8, 1.0, 1.15, 1.25, 1.5, 1.75, 2.0];
const DEFAULT_SPEED = 1.15;

const STORAGE_KEYS = {
  speed: 'lp_playback_speed',
  autoNext: 'lp_auto_next',
  completed: 'lp_completed_parts',
  lastCategory: 'lp_last_category_id',
  lastCourse: 'lp_last_course_id',
  lastPart: 'lp_last_part_id',
};

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function makePartKey(courseId: string, partId: string): string {
  return `${courseId}:${partId}`;
}

function makeChapterKey(courseId: string, chapterNumber: number): string {
  return `${courseId}:${chapterNumber}`;
}

interface FlatPart {
  chapter: ChapterItem;
  part: PartItem;
}

interface PlayingTrack {
  course: CourseDetail;
  chapter: ChapterItem;
  part: PartItem;
}

export default function App() {
  const baseUrl = import.meta.env.BASE_URL;

  const [manifest, setManifest] = useState<CoursesManifest | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEYS.lastCategory) || '';
  });
  const [selectedCourseId, setSelectedCourseId] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEYS.lastCourse) || '';
  });
  const [courseDetail, setCourseDetail] = useState<CourseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [playingTrack, setPlayingTrack] = useState<PlayingTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const [playbackRate, setPlaybackRate] = useState<number>(() => {
    const saved = Number(localStorage.getItem(STORAGE_KEYS.speed));
    return SPEED_OPTIONS.includes(saved) ? saved : DEFAULT_SPEED;
  });
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [autoNext, setAutoNext] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.autoNext);
    return saved === null ? true : saved === 'true';
  });

  const [completedIds, setCompletedIds] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.completed);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, boolean>;
      const migrated: Record<string, boolean> = {};
      for (const [key, val] of Object.entries(parsed)) {
        if (!val) continue;
        if (key.includes(':')) {
          migrated[key] = true;
        } else {
          migrated[makePartKey('sonpo-kiso', key)] = true;
        }
      }
      return migrated;
    } catch {
      return {};
    }
  });

  const [expandedChapters, setExpandedChapters] = useState<Record<string, boolean>>({});
  const [showKeyPoints, setShowKeyPoints] = useState(true);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const shouldAutoPlayRef = useRef(false);
  const courseCacheRef = useRef<Record<string, CourseDetail>>({});

  // Load courses manifest
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${baseUrl}data/courses.json`);
        if (!res.ok) throw new Error('コース一覧の読み込みに失敗しました');
        const data = (await res.json()) as CoursesManifest;
        if (cancelled) return;
        setManifest(data);

        const allCourses = data.categories.flatMap((cat) =>
          cat.courses.map((course) => ({ catId: cat.id, course })),
        );
        const savedCat = localStorage.getItem(STORAGE_KEYS.lastCategory) || '';
        const savedCourse = localStorage.getItem(STORAGE_KEYS.lastCourse) || '';

        const matchedCourse = allCourses.find((x) => x.course.id === savedCourse);
        if (matchedCourse) {
          setSelectedCategoryId(matchedCourse.catId);
          setSelectedCourseId(matchedCourse.course.id);
        } else {
          const cat =
            data.categories.find((c) => c.id === savedCat) ?? data.categories[0] ?? null;
          setSelectedCategoryId(cat?.id ?? '');
          setSelectedCourseId(cat?.courses[0]?.id ?? '');
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '読み込みエラー');
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [baseUrl]);

  const activeCategory = useMemo(() => {
    if (!manifest) return null;
    return manifest.categories.find((c) => c.id === selectedCategoryId) ?? manifest.categories[0] ?? null;
  }, [manifest, selectedCategoryId]);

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

  // Load selected (viewing) course detail — NEVER clobber currently playingTrack
  useEffect(() => {
    if (!activeCategory || !selectedCourseId) return;
    const summary = activeCategory.courses.find((c) => c.id === selectedCourseId);
    if (!summary) return;

    localStorage.setItem(STORAGE_KEYS.lastCategory, activeCategory.id);
    localStorage.setItem(STORAGE_KEYS.lastCourse, selectedCourseId);

    if (summary.status === 'coming_soon') {
      setCourseDetail(null);
      setError(null);
      setLoading(false);
      return;
    }

    const cached = courseCacheRef.current[summary.id];
    if (cached) {
      setCourseDetail(cached);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    (async () => {
      try {
        const res = await fetch(`${baseUrl}${summary.dataPath}`);
        if (!res.ok) throw new Error('コース詳細の読み込みに失敗しました');
        const detail = (await res.json()) as CourseDetail;
        if (cancelled) return;
        courseCacheRef.current[summary.id] = detail;
        setCourseDetail(detail);

        setPlayingTrack((prevTrack) => {
          if (prevTrack) return prevTrack;
          const all = detail.chapters.flatMap((chapter) =>
            chapter.parts.map((part) => ({ chapter, part })),
          );
          const savedPartId = localStorage.getItem(STORAGE_KEYS.lastPart) || '';
          const matched = all.find((x) => x.part.id === savedPartId) ?? all[0];
          if (!matched) return null;
          setDuration(matched.part.durationSec || 0);
          return { course: detail, chapter: matched.chapter, part: matched.part };
        });

        setLoading(false);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '読み込みエラー');
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeCategory, selectedCourseId, baseUrl]);

  const viewingFlatParts: FlatPart[] = useMemo(() => {
    if (!courseDetail) return [];
    return courseDetail.chapters.flatMap((chapter) =>
      chapter.parts.map((part) => ({ chapter, part })),
    );
  }, [courseDetail]);

  const playingFlatParts: FlatPart[] = useMemo(() => {
    if (!playingTrack) return [];
    return playingTrack.course.chapters.flatMap((chapter) =>
      chapter.parts.map((part) => ({ chapter, part })),
    );
  }, [playingTrack]);

  const playingIndex = useMemo(() => {
    if (!playingTrack) return -1;
    return playingFlatParts.findIndex((item) => item.part.id === playingTrack.part.id);
  }, [playingFlatParts, playingTrack]);

  const hasNextInPlayingCourse = playingIndex >= 0 && playingIndex < playingFlatParts.length - 1;

  const nextCourseForPlaying = useMemo(() => {
    if (!manifest || !playingTrack) return null;
    for (const cat of manifest.categories) {
      const activeCourses = cat.courses.filter((c) => c.status === 'active');
      const idx = activeCourses.findIndex((c) => c.id === playingTrack.course.id);
      if (idx >= 0 && idx < activeCourses.length - 1) {
        return { categoryId: cat.id, summary: activeCourses[idx + 1] };
      }
    }
    return null;
  }, [manifest, playingTrack]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.speed, String(playbackRate));
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.autoNext, String(autoNext));
  }, [autoNext]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.completed, JSON.stringify(completedIds));
  }, [completedIds]);

  const selectTrack = useCallback(
    (course: CourseDetail, chapter: ChapterItem, part: PartItem, autoPlay: boolean) => {
      shouldAutoPlayRef.current = autoPlay;
      setPlayingTrack({ course, chapter, part });
      localStorage.setItem(STORAGE_KEYS.lastPart, part.id);
      setExpandedChapters((prev) => ({
        ...prev,
        [makeChapterKey(course.id, chapter.number)]: true,
      }));
      setCurrentTime(0);
      setDuration(part.durationSec || 0);
    },
    [],
  );

  const togglePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !playingTrack) return;
    if (audio.paused) {
      audio.playbackRate = playbackRate;
      void audio.play();
    } else {
      audio.pause();
    }
  }, [playingTrack, playbackRate]);

  const seekBy = useCallback((deltaSec: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const target = Math.min(Math.max(0, audio.currentTime + deltaSec), audio.duration || Infinity);
    audio.currentTime = target;
    setCurrentTime(target);
  }, []);

  const playNextTrack = useCallback(async () => {
    if (!playingTrack) return;
    if (playingIndex >= 0 && playingIndex < playingFlatParts.length - 1) {
      const next = playingFlatParts[playingIndex + 1];
      selectTrack(playingTrack.course, next.chapter, next.part, true);
      return;
    }
    if (nextCourseForPlaying) {
      try {
        let nextDetail = courseCacheRef.current[nextCourseForPlaying.summary.id];
        if (!nextDetail) {
          const res = await fetch(`${baseUrl}${nextCourseForPlaying.summary.dataPath}`);
          if (!res.ok) return;
          nextDetail = (await res.json()) as CourseDetail;
          courseCacheRef.current[nextCourseForPlaying.summary.id] = nextDetail;
        }
        const firstChapter = nextDetail.chapters[0];
        const firstPart = firstChapter?.parts[0];
        if (firstChapter && firstPart) {
          setSelectedCategoryId(nextCourseForPlaying.categoryId);
          setSelectedCourseId(nextCourseForPlaying.summary.id);
          setCourseDetail(nextDetail);
          selectTrack(nextDetail, firstChapter, firstPart, true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      } catch {
        // ignore network error on auto-advance
      }
    }
  }, [playingTrack, playingIndex, playingFlatParts, nextCourseForPlaying, baseUrl, selectTrack]);

  const playPrevTrack = useCallback(() => {
    if (!playingTrack || playingIndex <= 0) return;
    const prev = playingFlatParts[playingIndex - 1];
    selectTrack(playingTrack.course, prev.chapter, prev.part, true);
  }, [playingTrack, playingIndex, playingFlatParts, selectTrack]);

  const toggleCompleted = useCallback((courseId: string, partId: string) => {
    const key = makePartKey(courseId, partId);
    setCompletedIds((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !playingTrack) return;
    const trackKey = makePartKey(playingTrack.course.id, playingTrack.part.id);
    const nextSrc = `${baseUrl}${playingTrack.part.audioPath}`;
    if (audio.getAttribute('data-track-key') !== trackKey) {
      audio.src = nextSrc;
      audio.setAttribute('data-track-key', trackKey);
      audio.load();
      audio.playbackRate = playbackRate;
      if (shouldAutoPlayRef.current) {
        shouldAutoPlayRef.current = false;
        void audio.play();
      }
    }
  }, [playingTrack, baseUrl, playbackRate]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !playingTrack) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: playingTrack.part.title,
      artist: playingTrack.course.shortTitle,
      album: playingTrack.chapter.title,
    });

    navigator.mediaSession.setActionHandler('play', () => {
      if (audioRef.current) {
        audioRef.current.playbackRate = playbackRate;
        void audioRef.current.play();
      }
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      audioRef.current?.pause();
    });
    navigator.mediaSession.setActionHandler('seekbackward', () => seekBy(-15));
    navigator.mediaSession.setActionHandler('seekforward', () => seekBy(15));
    navigator.mediaSession.setActionHandler(
      'previoustrack',
      playingIndex > 0 ? playPrevTrack : null,
    );
    navigator.mediaSession.setActionHandler(
      'nexttrack',
      hasNextInPlayingCourse || nextCourseForPlaying ? () => void playNextTrack() : null,
    );
  }, [
    playingTrack,
    playbackRate,
    seekBy,
    playingIndex,
    hasNextInPlayingCourse,
    nextCourseForPlaying,
    playPrevTrack,
    playNextTrack,
  ]);

  const completedCount = useMemo(() => {
    if (!courseDetail) return 0;
    return viewingFlatParts.filter((item) =>
      completedIds[makePartKey(courseDetail.id, item.part.id)],
    ).length;
  }, [courseDetail, viewingFlatParts, completedIds]);

  const progressPct =
    viewingFlatParts.length > 0 ? Math.round((completedCount / viewingFlatParts.length) * 100) : 0;

  return (
    <div className="min-h-screen pb-44 bg-slate-100 text-slate-900">
      <header className="bg-gradient-to-br from-blue-900 to-blue-600 text-white px-4 pt-5 pb-5">
        <div className="max-w-2xl mx-auto">
          <div className="flex items-center gap-2 text-xs font-semibold opacity-90 mb-1.5">
            <Headphones size={16} />
            <span>聴いてるだけで受かる！音声学習</span>
          </div>
          <h1 className="text-xl font-extrabold tracking-tight mb-3.5">
            {activeCategory
              ? `${activeCategory.title} / ${activeSummary?.shortTitle ?? ''}`
              : '読み込み中...'}
          </h1>
          {manifest && (
            <>
              <div
                className="flex gap-2 overflow-x-auto pb-1 no-scrollbar"
                role="tablist"
                aria-label="資格カテゴリ選択"
              >
                {manifest.categories.map((cat) => {
                  const isActive = cat.id === activeCategory?.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      className={`course-tab shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold border cursor-pointer transition-colors ${
                        isActive
                          ? 'active bg-white text-blue-900 border-white'
                          : 'bg-white/15 text-white border-white/35 hover:bg-white/25'
                      }`}
                      onClick={() => {
                        setSelectedCategoryId(cat.id);
                        const first =
                          cat.courses.find((c) => c.status === 'active') ?? cat.courses[0];
                        if (first) setSelectedCourseId(first.id);
                      }}
                    >
                      <span>{cat.title}</span>
                      {cat.badge && (
                        <span className="bg-yellow-400 text-slate-900 text-[11px] font-bold px-1.5 py-0.5 rounded-full leading-none">
                          {cat.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {activeCategory && (
                <div
                  className="flex gap-1.5 overflow-x-auto mt-2.5 pt-2.5 border-t border-white/20 no-scrollbar"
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
                        className={`unit-tab shrink-0 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold border cursor-pointer transition-colors ${
                          isActive
                            ? 'active bg-white/95 text-blue-900 border-white'
                            : 'bg-slate-900/20 text-white/90 border-white/25 hover:bg-slate-900/35'
                        } ${isSoon ? 'opacity-70' : ''}`}
                        onClick={() => setSelectedCourseId(course.id)}
                      >
                        <span>{course.shortTitle}</span>
                        {isSoon && (
                          <span className="text-[10px] bg-white/20 px-1 rounded">準備中</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </header>

      <main className="max-w-2xl mx-auto p-4 flex flex-col gap-3.5">
        {loading && (
          <div className="status-msg text-center py-10 text-sm text-slate-500">
            コンテンツを読み込んでいます...
          </div>
        )}
        {error && (
          <div className="status-msg text-center py-10 text-sm text-red-600">{error}</div>
        )}

        {!loading && !error && activeSummary?.status === 'coming_soon' && (
          <section className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <h2 className="text-base font-bold">{activeSummary.title}</h2>
            <p className="text-xs text-slate-500 mt-2">{activeSummary.description}</p>
            <div className="text-center py-5 text-sm text-slate-500">
              この単位の音声コンテンツはただいま制作中です（順次公開予定）。
            </div>
          </section>
        )}

        {!loading && !error && courseDetail && (
          <>
            <section className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
              <div className="mb-2">
                <h2 className="text-base font-bold leading-snug">{courseDetail.title}</h2>
                {courseDetail.examInfo && (
                  <div className="text-xs text-blue-600 font-semibold mt-0.5">
                    {courseDetail.examInfo}
                  </div>
                )}
              </div>
              <p className="text-xs text-slate-500 mb-3 leading-relaxed">
                {activeSummary?.description}
              </p>
              <div className="progress-row flex justify-between items-center text-xs font-semibold text-slate-500 mb-1.5">
                <span>
                  学習進捗: {completedCount} / {viewingFlatParts.length} パート完了
                </span>
                <span>{progressPct}%</span>
              </div>
              <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-600 to-emerald-500 rounded-full transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </section>

            {playingTrack &&
              playingTrack.part.keyPoints &&
              playingTrack.part.keyPoints.length > 0 && (
                <section className="bg-white border border-blue-200 rounded-2xl px-4 py-3.5 shadow-xs">
                  <div
                    className="flex justify-between items-center gap-2 cursor-pointer select-none"
                    role="button"
                    tabIndex={0}
                    onClick={() => setShowKeyPoints((v) => !v)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setShowKeyPoints((v) => !v);
                    }}
                  >
                    <div className="keypoints-title flex items-center gap-1.5 text-xs font-bold text-blue-700">
                      <ListChecks size={16} className="shrink-0" />
                      <span>
                        再生中の要点（{playingTrack.course.shortTitle}）：{playingTrack.part.title}
                      </span>
                    </div>
                    {showKeyPoints ? (
                      <ChevronUp size={18} className="text-slate-500 shrink-0" />
                    ) : (
                      <ChevronDown size={18} className="text-slate-500 shrink-0" />
                    )}
                  </div>
                  {showKeyPoints && (
                    <ul className="keypoints-list mt-2.5 pl-4 list-disc text-xs text-slate-700 space-y-1.5 leading-relaxed">
                      {playingTrack.part.keyPoints.map((kp, idx) => (
                        <li key={idx}>{kp}</li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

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
                      if (chapter.comingSoon) return;
                      setExpandedChapters((prev) => ({
                        ...prev,
                        [chKey]: !(prev[chKey] ?? chapter.number === 1),
                      }));
                    }}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[15px] font-bold text-slate-900">
                          {chapter.title}
                        </span>
                        {chapter.comingSoon ? (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-50 text-slate-500 border border-slate-200">
                            順次追加予定
                          </span>
                        ) : (
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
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
                      <p className="text-xs text-slate-500 mt-1">{chapter.description}</p>
                    </div>
                    {!chapter.comingSoon &&
                      (isExpanded ? (
                        <ChevronUp size={18} className="text-slate-400 shrink-0" />
                      ) : (
                        <ChevronDown size={18} className="text-slate-400 shrink-0" />
                      ))}
                  </button>

                  {!chapter.comingSoon && isExpanded && (
                    <div className="border-t border-slate-200 divide-y divide-slate-200">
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
                              isActiveTrack ? 'active bg-blue-50' : 'hover:bg-slate-50/60'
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
                                    ? 'bg-blue-600 border-blue-600 text-white'
                                    : 'bg-slate-50 border-slate-200 text-blue-600'
                                }`}
                              >
                                {isActiveTrack && isPlaying ? (
                                  <Pause size={16} />
                                ) : (
                                  <Play size={16} className="ml-0.5" />
                                )}
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="text-sm font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                                  <span>{part.title}</span>
                                  {part.type === 'quiz' && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200">
                                      音声クイズ
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
                                  {part.type === 'lesson' ? (
                                    <>
                                      <BookOpen size={11} />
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
                    className="next-unit-btn w-full border border-blue-200 bg-gradient-to-br from-blue-50 to-white text-blue-700 rounded-2xl px-4 py-4 flex items-center justify-between gap-3 cursor-pointer text-left shadow-xs active:scale-[0.99] transition-transform"
                    onClick={() => {
                      setSelectedCourseId(nextActiveCourse.id);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[11px] font-bold text-slate-500">次の単元へ進む</span>
                      <span className="text-[15px] font-extrabold">{nextActiveCourse.shortTitle}</span>
                    </div>
                    <ArrowRight size={20} className="shrink-0" />
                  </button>
                ) : (
                  firstActiveCourse && (
                    <button
                      type="button"
                      className="next-unit-btn w-full border border-slate-200 bg-white text-slate-800 rounded-2xl px-4 py-4 flex items-center justify-between gap-3 cursor-pointer text-left shadow-xs active:scale-[0.99] transition-transform"
                      onClick={() => {
                        setSelectedCourseId(firstActiveCourse.id);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                    >
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[11px] font-bold text-slate-500">
                          この資格の全単元を最後まで表示しました
                        </span>
                        <span className="text-[15px] font-extrabold">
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

      <audio
        ref={audioRef}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          el.playbackRate = playbackRate;
          if (Number.isFinite(el.duration) && el.duration > 0) {
            setDuration(el.duration);
          }
        }}
        onPlay={(e) => {
          e.currentTarget.playbackRate = playbackRate;
          setIsPlaying(true);
        }}
        onPause={() => setIsPlaying(false)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => {
          setIsPlaying(false);
          if (playingTrack) {
            const key = makePartKey(playingTrack.course.id, playingTrack.part.id);
            setCompletedIds((prev) => ({ ...prev, [key]: true }));
          }
          if (autoNext && (hasNextInPlayingCourse || nextCourseForPlaying)) {
            void playNextTrack();
          }
        }}
      />

      {playingTrack && (
        <footer className="fixed inset-x-0 bottom-0 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_20px_rgba(15,23,42,0.12)] px-4 pt-2.5 pb-[calc(12px+env(safe-area-inset-bottom))] z-50">
          <div className="max-w-2xl mx-auto">
            <div className="flex justify-between items-center gap-2.5 mb-1.5">
              <div className="min-w-0 flex-1">
                <div className="player-chapter-label text-[11px] text-slate-500 truncate">
                  {playingTrack.course.shortTitle} ・ {playingTrack.chapter.title}
                </div>
                <div className="text-[13px] font-bold text-slate-900 truncate">
                  {playingTrack.part.title}
                </div>
              </div>
              <button
                type="button"
                className={`autonext-btn text-[11px] font-bold px-2.5 py-1 rounded-full border whitespace-nowrap cursor-pointer transition-colors ${
                  autoNext
                    ? 'bg-blue-50 text-blue-700 border-blue-300'
                    : 'bg-slate-50 text-slate-500 border-slate-200'
                }`}
                onClick={() => setAutoNext((v) => !v)}
              >
                連続再生: {autoNext ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex items-center gap-2 mb-2">
              <span className="text-[11px] tabular-nums text-slate-500 min-w-[36px]">
                {formatTime(currentTime)}
              </span>
              <input
                type="range"
                className="flex-1 h-1.5 accent-blue-600 cursor-pointer"
                min={0}
                max={duration || playingTrack.part.durationSec || 100}
                value={Math.min(currentTime, duration || playingTrack.part.durationSec || 100)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setCurrentTime(val);
                  if (audioRef.current) {
                    audioRef.current.currentTime = val;
                  }
                }}
                aria-label="再生位置"
              />
              <span className="text-[11px] tabular-nums text-slate-500 min-w-[36px] text-right">
                {formatTime(duration || playingTrack.part.durationSec)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="relative">
                {showSpeedMenu && (
                  <div
                    className="absolute bottom-[calc(100%+8px)] left-0 bg-white border border-slate-200 rounded-xl shadow-xl p-1.5 flex flex-col gap-0.5 z-60"
                    role="menu"
                  >
                    {SPEED_OPTIONS.map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        role="menuitem"
                        className={`px-3.5 py-1.5 rounded-lg text-[13px] font-semibold text-left whitespace-nowrap cursor-pointer ${
                          spd === playbackRate
                            ? 'bg-blue-50 text-blue-700'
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
                  className="speed-btn border border-slate-200 bg-slate-50 text-slate-900 text-xs font-bold px-3 py-1.5 rounded-xl cursor-pointer min-w-[58px]"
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
                  className="w-12 h-12 rounded-full bg-blue-600 text-white grid place-items-center cursor-pointer shadow-md shadow-blue-600/35 active:scale-95 transition-transform"
                  aria-label={isPlaying ? '一時停止' : '再生'}
                  onClick={togglePlayPause}
                >
                  {isPlaying ? (
                    <Pause size={22} />
                  ) : (
                    <Play size={22} className="ml-0.5" />
                  )}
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
                disabled={!hasNextInPlayingCourse && !nextCourseForPlaying}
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
