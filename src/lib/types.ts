// Shapes of the data in the Realtime Database (see database.rules.json, `walls/<code>/…`).

export type CourseId = 'GE5071' | 'GE5072';
/** One folder each on the teacher page, in this order; `current` = open, the others are closed. */
export const COURSES: {id: CourseId; semester: string; current: boolean; sections: string[]}[] = [
  {id: 'GE5071', semester: '2/2026', current: true, sections: ['BS11', 'TS57', 'BS15', 'TS61']},
  {id: 'GE5072', semester: '1/2026', current: false, sections: ['AC21', 'BS11', 'CA48', 'CA50', 'EC30', 'TS66']},
];

/**
 * BS11 is a section in both courses, so a wall's `pub.section` says which course it belongs to: "GE5071 BS11" for
 * GE5071, the bare code ("BS11") for GE5072, as before. The database rules allow no other field for it. The boards
 * archiver (ge5072-ladpet-boards tools/archive.py) reads it too: GE5071 walls go to their own ge5071-<title>/ folders.
 */
export function sectionValue(course: CourseId, code: string): string {
  return course === 'GE5072' ? code : `${course} ${code}`;
}
export function parseSection(value: string): {course: CourseId; code: string} {
  const m = value.match(/^(GE5071) (.+)$/);
  return m ? {course: m[1] as CourseId, code: m[2]} : {course: 'GE5072', code: value};
}
/** "GE5071 · BS11" beside the app name. */
export function sectionLabel(value: string): string {
  const {course, code} = parseSection(value);
  return `${course} · ${code}`;
}

export type PresetId = 'ge5071-hello' | 'wk12-company' | 'wk13-spot9' | 'wk13-profile' | 'wk14-chart' | 'wk14-company' | 'wk14-company2' | 'wk14-changed' | 'wk16-review' | 'custom';

/** Public part of a wall: phones read it with the code. Only the host writes it. */
export type Pub = {
  title: string;
  preset: PresetId;
  /** See sectionValue(): "GE5071 BS11", or a bare GE5072 code. */
  section: string;
  /** Photo posts allowed (fixed when the wall is made). */
  photo: boolean;
  /** Custom walls: every post shows straight away, no hidden phase (fixed when the wall is made). */
  live?: boolean;
  /** Custom walls only: the question shown on the phones. */
  prompt?: string;
  /** One-way: once true, every post is readable and no post can change. */
  revealed: boolean;
  /** No new pairs can join. */
  locked?: boolean;
  /** The host pressed "Finish": read-only from now on; the boards archiver saves it, then deletes it at 3 h. */
  ended?: boolean;
  /** Number of pairs/groups the teacher expects; 0 = not set. */
  expected?: number;
  /** Names and posted ✓ for the phones' "still waiting for …" line. No ids. */
  roster?: RosterRow[];
  /** Wk13: the host is showing the nine fixes on the projector. */
  fixes?: boolean;
};

export type RosterRow = {n: string; p: boolean};

/** A pair / group. `members` = the nicknames typed when it was made (Mew, 27 Oct 2026: participants first). */
export type Team = {name: string; joinedAt: number; members?: string[]};

export type Post = {
  at: number;
  text?: string;
  /** f0…f9 = the finished sentence of each branch / line; b0…b9 = the guided inputs as JSON (for editing). */
  fields?: Record<string, string>;
  /** Wk14: the chart Ladpet gave this name (0–3). */
  choice?: number;
  /** A photo is stored under thumbs/<tid> and photos/<tid>. */
  photo?: true;
  /** The group pressed "Post on Ladpet". Every member can keep editing afterwards (changes save as they type). */
  done?: true;
};

/** The group pressed "Post on Ladpet" (a post without `done` is still being written). */
export function isPosted(p: Post | null | undefined): p is Post {
  return !!p?.done;
}

/** What a phone writes; `full`/`thumb` are JPEG data URLs. */
export type Draft = {
  text?: string;
  fields?: Record<string, string>;
  choice?: number;
  image?: {full: string; thumb: string} | 'keep' | null;
};

export const STALE_MS = 3 * 60 * 60 * 1000;
/** Fallback clean-up (host page, hourly job): later than the boards archiver, so a wall is saved before it goes. */
export const FALLBACK_STALE_MS = 6 * 60 * 60 * 1000;
/** A wall with posts to publish waits 3 days: GitHub starts the archiver hours late (up to 26 h in Dec 2026), and at
 *  6 h this clean-up could delete a wall before it was saved (23 Dec 2026). */
export const UNSAVED_STALE_MS = 72 * 60 * 60 * 1000;
/** Week 16 peer-review walls wait a day instead (Mew, 21 Nov 2026): scripts/collect-reviews.ts copies them to her
 *  private folder after class, and a scheduled run on her Mac can start hours late. */
export const REVIEW_STALE_MS = 24 * 60 * 60 * 1000;

/** GE5071 Week 1 introduction cards (students' own photos, never on the boards site): the wall stays open for the first
 *  two classes and the add/drop days, then it is deleted. A finished one goes at the next clean-up. */
export const CARDS_STALE_MS = 14 * 24 * 60 * 60 * 1000;

/** Limits shared by the phone, the host and database.rules.json. Answers have no length limit (Mew, 27 Oct 2026). */
export const LIMITS = {
  name: 60,
  member: 30,
  members: 12,
  thumbChars: 200_000,
  photoChars: 1_500_000,
};
