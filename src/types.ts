export interface CourseSummary {
  id: string;
  title: string;
  shortTitle: string;
  badge?: string;
  description: string;
  dataPath: string;
  status: 'active' | 'coming_soon';
}

export interface CategoryGroup {
  id: string;
  slug?: string;
  title: string;
  badge?: string;
  courses: CourseSummary[];
}

export interface CoursesManifest {
  siteTitle: string;
  categories: CategoryGroup[];
}

export interface TimedSentence {
  start: number;
  end: number;
  text: string;
  paragraphBreak?: boolean;
}

export interface PartItem {
  id: string;
  type: 'lesson' | 'quiz';
  title: string;
  audioPath: string;
  durationSec: number;
  keyPoints?: string[];
  script?: string;
  timedSentences?: TimedSentence[];
}

export interface ChapterItem {
  number: number;
  title: string;
  description: string;
  comingSoon?: boolean;
  parts: PartItem[];
}

export interface CourseDetail {
  id: string;
  title: string;
  shortTitle: string;
  examInfo?: string;
  chapters: ChapterItem[];
}
