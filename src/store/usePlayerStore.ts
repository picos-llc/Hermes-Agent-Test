import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ChapterItem, CourseDetail, CoursesManifest, PartItem } from '../types';

export const SPEED_OPTIONS = [0.8, 1.0, 1.15, 1.25, 1.5, 1.75, 2.0];
export const DEFAULT_SPEED = 1.15;
export type ThemeColor = 'blue' | 'green' | 'pink';

export function makePartKey(courseId: string, partId: string): string {
  return `${courseId}:${partId}`;
}

export function makeChapterKey(courseId: string, chapterNumber: number): string {
  return `${courseId}:${chapterNumber}`;
}

export interface PlayingTrack {
  course: CourseDetail;
  chapter: ChapterItem;
  part: PartItem;
}

interface PlayerState {
  manifest: CoursesManifest | null;
  selectedCategoryId: string;
  selectedCourseId: string;
  courseDetail: CourseDetail | null;
  loading: boolean;
  error: string | null;

  playingTrack: PlayingTrack | null;
  lastPartId: string;
  isPlaying: boolean;
  currentTime: number;
  duration: number;

  playbackRate: number;
  themeColor: ThemeColor;
  autoNext: boolean;
  completedIds: Record<string, boolean>;
  expandedChapters: Record<string, boolean>;
  showKeyPoints: boolean;

  init: () => Promise<void>;
  selectCategory: (categoryId: string) => Promise<void>;
  selectCourse: (courseId: string) => Promise<void>;
  selectTrack: (
    course: CourseDetail,
    chapter: ChapterItem,
    part: PartItem,
    autoPlay: boolean,
  ) => void;
  togglePlayPause: () => void;
  seekTo: (timeSec: number) => void;
  seekBy: (deltaSec: number) => void;
  playNextTrack: () => Promise<void>;
  playPrevTrack: () => void;
  setPlaybackRate: (rate: number) => void;
  setThemeColor: (theme: ThemeColor) => void;
  toggleAutoNext: () => void;
  toggleCompleted: (courseId: string, partId: string) => void;
  toggleChapter: (courseId: string, chapterNumber: number) => void;
  toggleKeyPoints: () => void;
}

const baseUrl = import.meta.env.BASE_URL;
const courseCache: Record<string, CourseDetail> = {};
let audioInstance: HTMLAudioElement | null = null;
let initialized = false;

function getAudio(): HTMLAudioElement {
  if (audioInstance) return audioInstance;
  const audio = new Audio();
  audio.preload = 'metadata';

  audio.addEventListener('loadedmetadata', () => {
    const state = usePlayerStore.getState();
    audio.playbackRate = state.playbackRate;
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      usePlayerStore.setState({ duration: audio.duration });
    }
  });

  audio.addEventListener('play', () => {
    audio.playbackRate = usePlayerStore.getState().playbackRate;
    usePlayerStore.setState({ isPlaying: true });
  });

  audio.addEventListener('pause', () => {
    usePlayerStore.setState({ isPlaying: false });
  });

  audio.addEventListener('timeupdate', () => {
    usePlayerStore.setState({ currentTime: audio.currentTime });
  });

  audio.addEventListener('ended', () => {
    const state = usePlayerStore.getState();
    usePlayerStore.setState({ isPlaying: false });
    if (state.playingTrack) {
      const key = makePartKey(state.playingTrack.course.id, state.playingTrack.part.id);
      usePlayerStore.setState((s) => ({
        completedIds: { ...s.completedIds, [key]: true },
      }));
    }
    if (state.autoNext) {
      void state.playNextTrack();
    }
  });

  audioInstance = audio;
  return audio;
}

function syncAudioSource(track: PlayingTrack, playbackRate: number, autoPlay: boolean): void {
  const audio = getAudio();
  const trackKey = makePartKey(track.course.id, track.part.id);
  const nextSrc = `${baseUrl}${track.part.audioPath}`;
  if (audio.getAttribute('data-track-key') !== trackKey) {
    audio.src = nextSrc;
    audio.setAttribute('data-track-key', trackKey);
    audio.load();
  }
  audio.playbackRate = playbackRate;
  if (autoPlay) {
    void audio.play();
  }
}

function updateMediaSession(track: PlayingTrack, state: PlayerState): void {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.part.title,
    artist: track.course.shortTitle,
    album: track.chapter.title,
  });

  const parts = track.course.chapters.flatMap((ch) => ch.parts);
  const idx = parts.findIndex((p) => p.id === track.part.id);

  navigator.mediaSession.setActionHandler('play', () => {
    const audio = getAudio();
    audio.playbackRate = usePlayerStore.getState().playbackRate;
    void audio.play();
  });
  navigator.mediaSession.setActionHandler('pause', () => {
    getAudio().pause();
  });
  navigator.mediaSession.setActionHandler('seekbackward', () => state.seekBy(-15));
  navigator.mediaSession.setActionHandler('seekforward', () => state.seekBy(15));
  navigator.mediaSession.setActionHandler('previoustrack', idx > 0 ? state.playPrevTrack : null);
  navigator.mediaSession.setActionHandler('nexttrack', () => {
    void state.playNextTrack();
  });
}

async function fetchCourseDetail(dataPath: string, courseId: string): Promise<CourseDetail> {
  if (courseCache[courseId]) return courseCache[courseId];
  const res = await fetch(`${baseUrl}${dataPath}`);
  if (!res.ok) throw new Error('コース詳細の読み込みに失敗しました');
  const detail = (await res.json()) as CourseDetail;
  courseCache[courseId] = detail;
  return detail;
}

export const usePlayerStore = create<PlayerState>()(
  persist(
    (set, get) => ({
      manifest: null,
      selectedCategoryId: '',
      selectedCourseId: '',
      courseDetail: null,
      loading: true,
      error: null,

      playingTrack: null,
      lastPartId: '',
      isPlaying: false,
      currentTime: 0,
      duration: 0,

      playbackRate: DEFAULT_SPEED,
      themeColor: 'blue',
      autoNext: true,
      completedIds: {},
      expandedChapters: {},
      showKeyPoints: false,

      init: async () => {
        if (initialized) return;
        initialized = true;
        getAudio();

        try {
          const res = await fetch(`${baseUrl}data/courses.json`);
          if (!res.ok) throw new Error('コース一覧の読み込みに失敗しました');
          const data = (await res.json()) as CoursesManifest;

          const { selectedCategoryId, selectedCourseId } = get();
          const allCourses = data.categories.flatMap((cat) =>
            cat.courses.map((course) => ({ catId: cat.id, course })),
          );

          const matched = allCourses.find((x) => x.course.id === selectedCourseId);
          const resolvedCatId = matched
            ? matched.catId
            : ((data.categories.find((c) => c.id === selectedCategoryId) ?? data.categories[0])
                ?.id ?? '');
          const resolvedCat = data.categories.find((c) => c.id === resolvedCatId);
          const resolvedCourseId = matched
            ? matched.course.id
            : ((resolvedCat?.courses.find((c) => c.status === 'active') ?? resolvedCat?.courses[0])
                ?.id ?? '');

          set({
            manifest: data,
            selectedCategoryId: resolvedCatId,
            selectedCourseId: resolvedCourseId,
          });

          if (resolvedCourseId) {
            await get().selectCourse(resolvedCourseId);
          } else {
            set({ loading: false });
          }
        } catch (err) {
          set({
            error: err instanceof Error ? err.message : '読み込みエラー',
            loading: false,
          });
        }
      },

      selectCategory: async (categoryId: string) => {
        const { manifest, selectedCategoryId } = get();
        if (!manifest) return;
        const cat = manifest.categories.find((c) => c.id === categoryId);
        if (!cat) return;
        const first = cat.courses.find((c) => c.status === 'active') ?? cat.courses[0];
        if (categoryId !== selectedCategoryId) {
          getAudio().pause();
          set({
            selectedCategoryId: categoryId,
            playingTrack: null,
            isPlaying: false,
            currentTime: 0,
            duration: 0,
            lastPartId: '',
          });
        } else {
          set({ selectedCategoryId: categoryId });
        }
        if (first) {
          await get().selectCourse(first.id);
        }
      },

      selectCourse: async (courseId: string) => {
        const { manifest, selectedCategoryId } = get();
        if (!manifest) return;
        const cat =
          manifest.categories.find((c) => c.id === selectedCategoryId) ?? manifest.categories[0];
        const summary = cat?.courses.find((c) => c.id === courseId);
        if (!summary) return;

        set({ selectedCourseId: courseId, error: null });

        if (summary.status === 'coming_soon') {
          set({ courseDetail: null, loading: false });
          return;
        }

        const ensureDefaultTrack = (detail: CourseDetail) => {
          if (!get().playingTrack) {
            const all = detail.chapters.flatMap((chapter) =>
              chapter.parts.map((part) => ({ chapter, part })),
            );
            const savedPartId = get().lastPartId;
            const matched = all.find((x) => x.part.id === savedPartId) ?? all[0];
            if (matched) {
              const track: PlayingTrack = {
                course: detail,
                chapter: matched.chapter,
                part: matched.part,
              };
              set({
                playingTrack: track,
                duration: matched.part.durationSec || 0,
              });
              syncAudioSource(track, get().playbackRate, false);
              updateMediaSession(track, get());
            }
          }
        };

        if (courseCache[summary.id]) {
          const cached = courseCache[summary.id];
          set({ courseDetail: cached, loading: false });
          ensureDefaultTrack(cached);
          return;
        }

        set({ loading: true });
        try {
          const detail = await fetchCourseDetail(summary.dataPath, summary.id);
          set({ courseDetail: detail, loading: false });
          ensureDefaultTrack(detail);
        } catch (err) {
          set({
            error: err instanceof Error ? err.message : '読み込みエラー',
            loading: false,
          });
        }
      },

      selectTrack: (course, chapter, part, autoPlay) => {
        const track: PlayingTrack = { course, chapter, part };
        const chKey = makeChapterKey(course.id, chapter.number);
        set((s) => ({
          playingTrack: track,
          lastPartId: part.id,
          currentTime: 0,
          duration: part.durationSec || 0,
          expandedChapters: { ...s.expandedChapters, [chKey]: true },
        }));
        syncAudioSource(track, get().playbackRate, autoPlay);
        updateMediaSession(track, get());
      },

      togglePlayPause: () => {
        const { playingTrack, playbackRate } = get();
        if (!playingTrack) return;
        const audio = getAudio();
        if (audio.paused) {
          audio.playbackRate = playbackRate;
          void audio.play();
        } else {
          audio.pause();
        }
      },

      seekTo: (timeSec) => {
        const audio = getAudio();
        audio.currentTime = timeSec;
        set({ currentTime: timeSec });
      },

      seekBy: (deltaSec) => {
        const audio = getAudio();
        const target = Math.min(
          Math.max(0, audio.currentTime + deltaSec),
          audio.duration || Infinity,
        );
        audio.currentTime = target;
        set({ currentTime: target });
      },

      playNextTrack: async () => {
        const { playingTrack, manifest } = get();
        if (!playingTrack) return;

        const flat = playingTrack.course.chapters.flatMap((chapter) =>
          chapter.parts.map((part) => ({ chapter, part })),
        );
        const idx = flat.findIndex((item) => item.part.id === playingTrack.part.id);
        if (idx >= 0 && idx < flat.length - 1) {
          const next = flat[idx + 1];
          get().selectTrack(playingTrack.course, next.chapter, next.part, true);
          return;
        }

        if (!manifest) return;
        for (const cat of manifest.categories) {
          const activeCourses = cat.courses.filter((c) => c.status === 'active');
          const cIdx = activeCourses.findIndex((c) => c.id === playingTrack.course.id);
          if (cIdx >= 0 && cIdx < activeCourses.length - 1) {
            const nextSummary = activeCourses[cIdx + 1];
            try {
              const nextDetail = await fetchCourseDetail(nextSummary.dataPath, nextSummary.id);
              const firstChapter = nextDetail.chapters[0];
              const firstPart = firstChapter?.parts[0];
              if (firstChapter && firstPart) {
                set({
                  selectedCategoryId: cat.id,
                  selectedCourseId: nextSummary.id,
                  courseDetail: nextDetail,
                });
                get().selectTrack(nextDetail, firstChapter, firstPart, true);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            } catch {
              // ignore fetch failure on auto-advance
            }
            return;
          }
        }
      },

      playPrevTrack: () => {
        const { playingTrack } = get();
        if (!playingTrack) return;
        const flat = playingTrack.course.chapters.flatMap((chapter) =>
          chapter.parts.map((part) => ({ chapter, part })),
        );
        const idx = flat.findIndex((item) => item.part.id === playingTrack.part.id);
        if (idx > 0) {
          const prev = flat[idx - 1];
          get().selectTrack(playingTrack.course, prev.chapter, prev.part, true);
        }
      },

      setPlaybackRate: (rate) => {
        set({ playbackRate: rate });
        getAudio().playbackRate = rate;
      },

      setThemeColor: (themeColor) => set({ themeColor }),

      toggleAutoNext: () => set((s) => ({ autoNext: !s.autoNext })),

      toggleCompleted: (courseId, partId) => {
        const key = makePartKey(courseId, partId);
        set((s) => ({
          completedIds: { ...s.completedIds, [key]: !s.completedIds[key] },
        }));
      },

      toggleChapter: (courseId, chapterNumber) => {
        const chKey = makeChapterKey(courseId, chapterNumber);
        set((s) => ({
          expandedChapters: {
            ...s.expandedChapters,
            [chKey]: !(s.expandedChapters[chKey] ?? chapterNumber === 1),
          },
        }));
      },

      toggleKeyPoints: () => set((s) => ({ showKeyPoints: !s.showKeyPoints })),
    }),
    {
      name: 'listening-pass-storage',
      partialize: (state) => ({
        selectedCategoryId: state.selectedCategoryId,
        selectedCourseId: state.selectedCourseId,
        lastPartId: state.lastPartId,
        playbackRate: state.playbackRate,
        themeColor: state.themeColor,
        autoNext: state.autoNext,
        completedIds: state.completedIds,
      }),
    },
  ),
);
