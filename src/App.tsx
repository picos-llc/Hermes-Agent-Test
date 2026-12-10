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

        // Initialize playingTrack only once on first load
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

  // Apply playbackRate reliably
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

  // Sync audio src when playingTrack changes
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

  // Media Session API for lock-screen & headphone controls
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
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <div className="brand-row">
            <Headphones size={16} />
            <span>聴いてるだけで受かる！音声学習</span>
          </div>
          <h1 className="app-title">
            {activeCategory
              ? `${activeCategory.title} / ${activeSummary?.shortTitle ?? ''}`
              : '読み込み中...'}
          </h1>
          {manifest && (
            <>
              <div className="course-tabs" role="tablist" aria-label="資格カテゴリ選択">
                {manifest.categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={cat.id === activeCategory?.id}
                    className={`course-tab ${cat.id === activeCategory?.id ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedCategoryId(cat.id);
                      const first =
                        cat.courses.find((c) => c.status === 'active') ?? cat.courses[0];
                      if (first) setSelectedCourseId(first.id);
                    }}
                  >
                    <span>{cat.title}</span>
                    {cat.badge && <span className="course-badge">{cat.badge}</span>}
                  </button>
                ))}
              </div>

              {activeCategory && (
                <div className="unit-tabs" role="tablist" aria-label="単位・科目選択">
                  {activeCategory.courses.map((course) => (
                    <button
                      key={course.id}
                      type="button"
                      role="tab"
                      aria-selected={course.id === selectedCourseId}
                      className={`unit-tab ${course.id === selectedCourseId ? 'active' : ''} ${course.status === 'coming_soon' ? 'soon' : ''}`}
                      onClick={() => setSelectedCourseId(course.id)}
                    >
                      <span>{course.shortTitle}</span>
                      {course.status === 'coming_soon' && (
                        <span className="unit-soon-tag">準備中</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </header>

      <main className="main-content">
        {loading && <div className="status-msg">コンテンツを読み込んでいます...</div>}
        {error && <div className="status-msg">{error}</div>}

        {!loading && !error && activeSummary?.status === 'coming_soon' && (
          <section className="overview-card">
            <h2 className="overview-title">{activeSummary.title}</h2>
            <p className="overview-desc" style={{ marginTop: 8 }}>
              {activeSummary.description}
            </p>
            <div className="status-msg" style={{ padding: '20px 0 8px' }}>
              この単位の音声コンテンツはただいま制作中です（順次公開予定）。
            </div>
          </section>
        )}

        {!loading && !error && courseDetail && (
          <>
            <section className="overview-card">
              <div className="overview-top">
                <div>
                  <h2 className="overview-title">{courseDetail.title}</h2>
                  {courseDetail.examInfo && (
                    <div className="overview-exam">{courseDetail.examInfo}</div>
                  )}
                </div>
              </div>
              <p className="overview-desc">{activeSummary?.description}</p>
              <div className="progress-row">
                <span>
                  学習進捗: {completedCount} / {viewingFlatParts.length} パート完了
                </span>
                <span>{progressPct}%</span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${progressPct}%` }} />
              </div>
            </section>

            {playingTrack &&
              playingTrack.part.keyPoints &&
              playingTrack.part.keyPoints.length > 0 && (
                <section className="keypoints-card">
                  <div
                    className="keypoints-header"
                    role="button"
                    tabIndex={0}
                    onClick={() => setShowKeyPoints((v) => !v)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setShowKeyPoints((v) => !v);
                    }}
                  >
                    <div className="keypoints-title">
                      <ListChecks size={16} />
                      <span>
                        再生中の要点（{playingTrack.course.shortTitle}）：{playingTrack.part.title}
                      </span>
                    </div>
                    {showKeyPoints ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </div>
                  {showKeyPoints && (
                    <ul className="keypoints-list">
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
                  className={`chapter-card ${chapter.comingSoon ? 'coming-soon' : ''}`}
                >
                  <button
                    type="button"
                    className="chapter-header"
                    onClick={() => {
                      if (chapter.comingSoon) return;
                      setExpandedChapters((prev) => ({
                        ...prev,
                        [chKey]: !(prev[chKey] ?? chapter.number === 1),
                      }));
                    }}
                  >
                    <div className="chapter-meta">
                      <div className="chapter-title-row">
                        <span className="chapter-title">{chapter.title}</span>
                        {chapter.comingSoon ? (
                          <span className="chapter-pill">順次追加予定</span>
                        ) : (
                          <span className={`chapter-pill ${isChapterDone ? 'done' : ''}`}>
                            {doneInChapter}/{chapter.parts.length} ・ 約
                            {Math.max(1, Math.round(totalSec / 60))}分
                          </span>
                        )}
                      </div>
                      <p className="chapter-desc">{chapter.description}</p>
                    </div>
                    {!chapter.comingSoon &&
                      (isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />)}
                  </button>

                  {!chapter.comingSoon && isExpanded && (
                    <div className="part-list">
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
                            className={`part-row ${isActiveTrack ? 'active' : ''}`}
                          >
                            <button
                              type="button"
                              className="part-play-btn"
                              onClick={() => {
                                if (isActiveTrack) {
                                  togglePlayPause();
                                } else {
                                  selectTrack(courseDetail, chapter, part, true);
                                }
                              }}
                            >
                              <div className="part-icon">
                                {isActiveTrack && isPlaying ? (
                                  <Pause size={16} />
                                ) : (
                                  <Play size={16} style={{ marginLeft: 2 }} />
                                )}
                              </div>
                              <div className="part-info">
                                <div className="part-title">
                                  <span>{part.title}</span>
                                  {part.type === 'quiz' && (
                                    <span className="type-badge">音声クイズ</span>
                                  )}
                                </div>
                                <div className="part-duration">
                                  {part.type === 'lesson' ? (
                                    <>
                                      <BookOpen
                                        size={11}
                                        style={{ verticalAlign: '-1px', marginRight: 4 }}
                                      />
                                      解説
                                    </>
                                  ) : (
                                    '確認問題'
                                  )}{' '}
                                  ・ {formatTime(part.durationSec)}
                                </div>
                              </div>
                            </button>

                            <button
                              type="button"
                              className={`part-check-btn ${isChecked ? 'checked' : ''}`}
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
              <section className="next-unit-card">
                {nextActiveCourse ? (
                  <button
                    type="button"
                    className="next-unit-btn"
                    onClick={() => {
                      setSelectedCourseId(nextActiveCourse.id);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    <div className="next-unit-text">
                      <span className="next-unit-label">次の単元へ進む</span>
                      <span className="next-unit-title">{nextActiveCourse.shortTitle}</span>
                    </div>
                    <ArrowRight size={20} />
                  </button>
                ) : (
                  firstActiveCourse && (
                    <button
                      type="button"
                      className="next-unit-btn secondary"
                      onClick={() => {
                        setSelectedCourseId(firstActiveCourse.id);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                    >
                      <div className="next-unit-text">
                        <span className="next-unit-label">この資格の全単元を最後まで表示しました</span>
                        <span className="next-unit-title">
                          最初の単元（{firstActiveCourse.shortTitle}）へ戻る
                        </span>
                      </div>
                      <ArrowRight size={20} />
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
        <footer className="player-dock">
          <div className="player-inner">
            <div className="player-top">
              <div className="player-now">
                <div className="player-chapter-label">
                  {playingTrack.course.shortTitle} ・ {playingTrack.chapter.title}
                </div>
                <div className="player-part-label">{playingTrack.part.title}</div>
              </div>
              <button
                type="button"
                className={`autonext-btn ${autoNext ? 'on' : ''}`}
                onClick={() => setAutoNext((v) => !v)}
              >
                連続再生: {autoNext ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="seek-row">
              <span className="time-text">{formatTime(currentTime)}</span>
              <input
                type="range"
                className="seek-slider"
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
              <span className="time-text right">
                {formatTime(duration || playingTrack.part.durationSec)}
              </span>
            </div>

            <div className="controls-row">
              <div className="speed-wrap">
                {showSpeedMenu && (
                  <div className="speed-menu" role="menu">
                    {SPEED_OPTIONS.map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        role="menuitem"
                        className={`speed-option ${spd === playbackRate ? 'active' : ''}`}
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
                  className="speed-btn"
                  onClick={() => setShowSpeedMenu((v) => !v)}
                >
                  {playbackRate}x
                </button>
              </div>

              <div className="transport-group">
                <button
                  type="button"
                  className="ctrl-btn"
                  aria-label="15秒戻す"
                  onClick={() => seekBy(-15)}
                >
                  <RotateCcw size={20} />
                </button>

                <button
                  type="button"
                  className="play-main-btn"
                  aria-label={isPlaying ? '一時停止' : '再生'}
                  onClick={togglePlayPause}
                >
                  {isPlaying ? (
                    <Pause size={22} />
                  ) : (
                    <Play size={22} style={{ marginLeft: 2 }} />
                  )}
                </button>

                <button
                  type="button"
                  className="ctrl-btn"
                  aria-label="15秒進める"
                  onClick={() => seekBy(15)}
                >
                  <RotateCw size={20} />
                </button>
              </div>

              <button
                type="button"
                className="ctrl-btn"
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
