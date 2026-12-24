// Host side of a wall (the projector). The host screen and the tests both drive this class.
import {
  type Database,
  type Unsubscribe,
  endAt,
  get,
  limitToFirst,
  onValue,
  orderByChild,
  query,
  ref,
  serverTimestamp,
  update,
} from 'firebase/database';
import {assignable, getPreset} from './presets.ts';
import {MAX_PROJECTS, type Handout, type Pool, handoutOf, keyOf, nextProject, parseJson} from './review.ts';
import {CARDS_STALE_MS, type Post, type PresetId, type Pub, REVIEW_STALE_MS, type RosterRow, STALE_MS, type Team, UNSAVED_STALE_MS, isPosted} from './types.ts';

export type HostView = {
  code: string;
  pub: Pub;
  teams: Record<string, Team>;
  posts: Record<string, Post>;
  /** Wk14 chart: which chart each name was given. */
  assign: Record<string, number>;
  /** Wk16 peer review: the projects (JSON Handouts) given to each group, and Mew's marks once it has posted them. */
  review: Record<string, Record<string, string>>;
  rkey: Record<string, Record<string, string>>;
  createdAt: number;
  connected: boolean;
  offset: number;
};

export type NewWall = {preset: PresetId; section: string; title?: string; prompt?: string; photo?: boolean};

function randomCode(): string {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return String(100000 + (b[0] % 900000));
}

/** Teams in the order they joined. */
export function orderedTeams(teams: Record<string, Team>): [string, Team][] {
  return Object.entries(teams).sort((a, b) => a[1].joinedAt - b[1].joinedAt || a[1].name.localeCompare(b[1].name));
}

/** Why the wall has not opened by itself yet (null = it should open now). */
export function revealBlocker(v: Pick<HostView, 'pub' | 'teams' | 'posts'>): string | null {
  const ids = Object.keys(v.teams);
  const posted = ids.filter((id) => isPosted(v.posts[id])).length;
  if (v.pub.revealed || v.pub.live) return null;
  if (!ids.length) return 'nobody';
  if (posted < ids.length) return 'waiting';
  const expected = v.pub.expected ?? 0;
  if (v.pub.locked) return null;
  if (expected > 0 && ids.length >= expected) return null;
  return 'open';
}

export class WallHost {
  db: Database;
  view: HostView;
  private base: string;
  private subs = new Set<(v: HostView) => void>();
  private unsubs: Unsubscribe[] = [];
  private rosterTimer: ReturnType<typeof setTimeout> | null = null;
  private lastRoster = '';
  private thumbCache = new Map<string, Promise<string | null>>();
  private photoCache = new Map<string, Promise<string | null>>();
  private revealing = false;
  private assignLoaded = false;
  private reviewLoaded = false;
  private rkeyLoaded = false;
  /** Wk16: the unlocked project pool (src/lib/pool.ts); projects are handed out only once it is set. */
  pool: Pool | null = null;
  /** Tests switch this off to check the manual path. */
  autoReveal = true;
  /** Watching a wall another computer opened (its host is gone): show it, never write to it. */
  readOnly = false;

  private constructor(db: Database, view: HostView) {
    this.db = db;
    this.view = view;
    this.base = `walls/${view.code}`;
  }

  static async create(db: Database, uid: string, w: NewWall): Promise<WallHost> {
    const preset = getPreset(w.preset);
    const pub: Pub = {
      title: (w.title ?? preset.title).slice(0, 120),
      preset: preset.id,
      section: w.section,
      photo: preset.id === 'custom' ? !!w.photo : preset.photo,
      live: !!preset.live,
      revealed: false,
      locked: false,
      expected: 0,
    };
    const prompt = preset.id === 'custom' ? w.prompt : preset.prompt;
    if (prompt) pub.prompt = prompt.slice(0, 5000);
    for (let attempt = 0; attempt < 8; attempt++) {
      const code = randomCode();
      try {
        await update(ref(db), {
          [`wallIndex/${code}`]: {hostUid: uid, createdAt: serverTimestamp()},
          [`walls/${code}`]: {meta: {hostUid: uid, createdAt: serverTimestamp()}, pub},
        });
      } catch (e) {
        if (String((e as {code?: string}).code ?? e).toLowerCase().includes('permission')) continue; // code in use
        throw e;
      }
      const meta = await get(ref(db, `walls/${code}/meta/createdAt`));
      const host = new WallHost(db, {code, pub, teams: {}, posts: {}, assign: {}, review: {}, rkey: {}, createdAt: meta.val() ?? Date.now(), connected: true, offset: 0});
      host.attach();
      return host;
    }
    // Eight refusals in a row is not bad luck with codes: the database itself is refusing walls.
    throw new Error(
      'the database refused (permission denied). Are the Ladpet (Class Wall) rules published in the Firebase console? See the README, "One rules document".',
    );
  }

  /** Pick up a wall after the projector page was reloaded. Null if it is gone or not ours. */
  static async resume(db: Database, uid: string, code: string): Promise<WallHost | null> {
    const meta = await get(ref(db, `walls/${code}/meta`)).catch(() => null);
    if (!meta?.exists() || meta.val().hostUid !== uid) return null;
    const pub = (await get(ref(db, `walls/${code}/pub`))).val() as Pub | null;
    if (!pub || pub.ended) return null;
    const host = new WallHost(db, {code, pub, teams: {}, posts: {}, assign: {}, review: {}, rkey: {}, createdAt: meta.val().createdAt, connected: true, offset: 0});
    host.attach();
    return host;
  }

  /**
   * Show a wall this computer did not open — e.g. the projector restarted and its sign-in is gone (BS11, 28 Oct
   * 2026). The rules let anyone signed in read a live or revealed wall's posts, so the board and its QR still work;
   * only the host buttons do not. Null if the wall is gone or finished.
   */
  static async watch(db: Database, code: string): Promise<WallHost | null> {
    const pub = (await get(ref(db, `walls/${code}/pub`)).catch(() => null))?.val() as Pub | null;
    if (!pub || pub.ended) return null;
    const meta = await get(ref(db, `walls/${code}/meta`)).catch(() => null);
    const host = new WallHost(db, {code, pub, teams: {}, posts: {}, assign: {}, review: {}, rkey: {}, createdAt: meta?.val()?.createdAt ?? 0, connected: true, offset: 0});
    host.readOnly = true;
    host.attach();
    return host;
  }

  /** Every wall still in wallIndex (newest first), for the host's list. Walls never listed there are not included. */
  static async listOpen(db: Database): Promise<{code: string; createdAt: number; hostUid: string; pub: Pub}[]> {
    const snap = await get(query(ref(db, 'wallIndex'), orderByChild('createdAt'), limitToFirst(100)));
    const rows: {code: string; createdAt: number; hostUid: string}[] = [];
    snap.forEach((c) => {
      rows.push({code: c.key!, ...(c.val() as {createdAt: number; hostUid: string})});
    });
    const out = await Promise.all(
      rows.map(async (r) => {
        const pub = (await get(ref(db, `walls/${r.code}/pub`)).catch(() => null))?.val() as Pub | null;
        return pub && !pub.ended ? {...r, pub} : null;
      }),
    );
    return out.filter((r) => r !== null).sort((a, b) => b.createdAt - a.createdAt);
  }

  /** Delete walls older than `olderThan` (anyone signed in may once they are 3 h old, see database.rules.json).
   *  The boards archiver deletes walls at 3 h after saving them; the host page and the hourly job only catch
   *  what it missed, so they wait FALLBACK_STALE_MS, and UNSAVED_STALE_MS if the wall's posts are showing (the archiver
   *  would publish them, so it has not run yet). Peer-review walls (never on the boards site) wait
   *  REVIEW_STALE_MS, so the after-class copy to Mew's folder can still find them. Introduction cards wait CARDS_STALE_MS,
   *  or go at the next clean-up once Finish was pressed. Returns how many. */
  static async cleanupStale(db: Database, serverNow: number, olderThan = STALE_MS): Promise<number> {
    const q = query(ref(db, 'wallIndex'), orderByChild('createdAt'), endAt(serverNow - olderThan - 60_000), limitToFirst(100));
    const snap = await get(q);
    const found: [string, number][] = [];
    snap.forEach((c) => {
      found.push([c.key!, (c.val() as {createdAt?: number} | null)?.createdAt ?? 0]);
    });
    const doomed: Record<string, null> = {};
    for (const [code, createdAt] of found) {
      if (createdAt > serverNow - CARDS_STALE_MS - 60_000) {
        const pub = (await get(ref(db, `walls/${code}/pub`)).catch(() => null))?.val() as Pub | null;
        const p = pub && getPreset(pub.preset);
        const keep = pub && (p!.review ? REVIEW_STALE_MS : p!.card ? (pub.ended ? 0 : CARDS_STALE_MS) : pub.live || pub.revealed ? UNSAVED_STALE_MS : 0);
        if (keep && createdAt > serverNow - keep - 60_000) continue;
      }
      doomed[`walls/${code}`] = null;
      doomed[`wallIndex/${code}`] = null;
    }
    if (Object.keys(doomed).length) await update(ref(db), doomed);
    return Object.keys(doomed).length / 2;
  }

  private attach() {
    const on = <T>(path: string, fn: (v: T | null) => void) =>
      this.unsubs.push(onValue(ref(this.db, path), (s) => fn(s.val() as T | null), () => {}));
    on<number>('.info/serverTimeOffset', (offset) => this.patch({offset: offset ?? 0}));
    on<boolean>('.info/connected', (c) => this.patch({connected: !!c}));
    on<Pub>(`${this.base}/pub`, (pub) => {
      if (!pub) return;
      this.patch({pub});
      this.maybeReveal(); // e.g. joining was just closed after everyone had posted
    });
    on<Record<string, Team>>(`${this.base}/teams`, (teams) => this.changed({teams: teams ?? {}}));
    on<Record<string, Post>>(`${this.base}/posts`, (posts) => this.changed({posts: posts ?? {}}));
    if (getPreset(this.view.pub.preset).review) {
      on<Record<string, Record<string, string>>>(`${this.base}/review`, (review) => {
        this.reviewLoaded = true;
        this.patch({review: review ?? {}});
        this.assignReviews();
      });
      on<Record<string, Record<string, string>>>(`${this.base}/rkey`, (rkey) => {
        this.rkeyLoaded = true;
        this.patch({rkey: rkey ?? {}});
        this.assignReviews();
      });
    }
    if (assignable(getPreset(this.view.pub.preset))) {
      on<Record<string, number>>(`${this.base}/assign`, (assign) => {
        this.assignLoaded = true;
        this.patch({assign: assign ?? {}});
        this.assignCharts();
      });
    }
  }

  /**
   * Wk14: give every new name a chart, in turn — the chart fewest names have, so the four stay even even after
   * removals. A name keeps its chart once given.
   */
  private assignCharts() {
    if (this.readOnly) return;
    const charts = assignable(getPreset(this.view.pub.preset));
    if (!charts || !this.assignLoaded || this.view.pub.revealed) return;
    const assign = {...this.view.assign};
    const writes: Record<string, number> = {};
    for (const [id] of orderedTeams(this.view.teams)) {
      if (assign[id] !== undefined) continue;
      const used = charts.map((_, c) => Object.keys(this.view.teams).filter((t) => assign[t] === c).length);
      const c = used.indexOf(Math.min(...used));
      assign[id] = c;
      writes[id] = c;
    }
    if (!Object.keys(writes).length) return;
    this.patch({assign});
    update(ref(this.db, `${this.base}/assign`), writes).catch(() => {});
  }

  /** Wk16: the projector unlocked the pool — hand out projects to everyone waiting. */
  setPool(pool: Pool | null) {
    this.pool = pool;
    this.assignReviews();
  }

  /**
   * Wk16 peer review, run on every change: (1) every group gets a project from another section (the section's planned
   * order, never one already on this wall); (2) once a group has posted project k (fields.f<k>), it gets Mew's marks
   * (rkey/<tid>/<k>, shown as Ajarn's version next to the group's); (3) it is given its next project,
   * up to MAX_PROJECTS. Writes are patched into the view at once, so a burst of changes never hands out twice.
   */
  private assignReviews() {
    const pool = this.pool;
    if (this.readOnly || !pool || !this.reviewLoaded || !this.rkeyLoaded || this.view.pub.ended) return;
    if (!getPreset(this.view.pub.preset).review) return;
    const review = {...this.view.review};
    const rkey = {...this.view.rkey};
    const writes: Record<string, unknown> = {};
    const used = Object.values(review).flatMap((r) => Object.values(r).map((h) => parseJson<Handout>(h)?.id ?? ''));
    const give = (tid: string, k: number) => {
      const pp = nextProject(pool, this.view.pub.section, used);
      if (!pp) return;
      const json = JSON.stringify(handoutOf(pp));
      review[tid] = {...(review[tid] ?? {}), [k]: json};
      used.push(pp.id);
      writes[`review/${tid}/${k}`] = json;
    };
    for (const [tid] of orderedTeams(this.view.teams)) {
      if (!review[tid]?.['0']) give(tid, 0);
      const post = this.view.posts[tid];
      for (let k = 0; k < MAX_PROJECTS; k++) {
        const h = parseJson<Handout>(review[tid]?.[k]);
        if (!h || !post?.fields?.[`f${k}`]) continue;
        const pp = pool.projects.find((p) => p.id === h.id);
        if (!pp) continue;
        const key = keyOf(pp);
        if (!rkey[tid]?.[k]) {
          const json = JSON.stringify(key);
          rkey[tid] = {...(rkey[tid] ?? {}), [k]: json};
          writes[`rkey/${tid}/${k}`] = json;
        }
        if (k + 1 < MAX_PROJECTS && !review[tid]?.[k + 1]) give(tid, k + 1);
      }
    }
    if (!Object.keys(writes).length) return;
    this.patch({review, rkey});
    update(ref(this.db, this.base), writes).catch(() => {});
  }

  subscribe(fn: (v: HostView) => void): () => void {
    this.subs.add(fn);
    fn(this.view);
    return () => this.subs.delete(fn);
  }

  private patch(p: Partial<HostView>) {
    this.view = {...this.view, ...p};
    for (const fn of this.subs) fn(this.view);
  }

  private changed(p: Partial<HostView>) {
    this.patch(p);
    this.scheduleRoster();
    this.assignCharts();
    this.assignReviews();
    this.maybeReveal();
  }

  roster(): RosterRow[] {
    return orderedTeams(this.view.teams).map(([id, t]) => ({n: t.name, p: isPosted(this.view.posts[id])}));
  }

  /** Phones show "still waiting for …" from pub/roster; keep it in step (batched). */
  private scheduleRoster() {
    if (this.rosterTimer || this.readOnly) return;
    this.rosterTimer = setTimeout(() => {
      this.rosterTimer = null;
      const r = this.roster();
      const key = JSON.stringify(r);
      if (key === this.lastRoster || this.view.pub.ended) return;
      this.lastRoster = key;
      update(ref(this.db, `${this.base}/pub`), {roster: r.length ? r : null}).catch(() => (this.lastRoster = ''));
    }, 400);
  }

  private maybeReveal() {
    if (this.readOnly || !this.autoReveal || this.revealing || this.view.pub.revealed || this.view.pub.live) return;
    if (revealBlocker(this.view) === null) void this.reveal();
  }

  async reveal() {
    if (this.view.pub.revealed) return;
    this.revealing = true;
    try {
      await update(ref(this.db, `${this.base}/pub`), {revealed: true, locked: true});
      this.patch({pub: {...this.view.pub, revealed: true, locked: true}});
    } finally {
      this.revealing = false;
    }
  }

  async setLocked(locked: boolean) {
    this.patch({pub: {...this.view.pub, locked}});
    await update(ref(this.db, `${this.base}/pub`), {locked});
    this.maybeReveal();
  }

  async setExpected(n: number) {
    const expected = Math.max(0, Math.min(200, Math.round(n) || 0));
    this.patch({pub: {...this.view.pub, expected}});
    await update(ref(this.db, `${this.base}/pub`), {expected});
    this.maybeReveal();
  }

  async setFixes(fixes: boolean) {
    await update(ref(this.db, `${this.base}/pub`), {fixes});
  }

  /** Remove a ghost or duplicate pair; its phone is told and cannot post again with that id. */
  async remove(tid: string) {
    const t = this.view.teams[tid];
    const paths: Record<string, unknown> = {
      [`teams/${tid}`]: null,
      [`posts/${tid}`]: null,
      [`thumbs/${tid}`]: null,
      [`photos/${tid}`]: null,
      [`assign/${tid}`]: null,
      [`review/${tid}`]: null,
      [`rkey/${tid}`]: null,
      [`kicked/${tid}`]: true,
    };
    if (t) paths[`names/${t.name.toLowerCase().split(' ').join('')}`] = null;
    this.thumbCache.delete(tid);
    this.photoCache.delete(tid);
    await update(ref(this.db, this.base), paths);
  }

  /** Small picture for the card. */
  thumb(tid: string): Promise<string | null> {
    const key = `${tid}@${this.view.posts[tid]?.at ?? 0}`;
    let p = this.thumbCache.get(key);
    if (!p) {
      p = get(ref(this.db, `${this.base}/thumbs/${tid}`)).then((s) => s.val() as string | null, () => null);
      this.thumbCache.set(key, p);
    }
    return p;
  }

  /** Full-size picture (spotlight, Save wall). */
  photo(tid: string): Promise<string | null> {
    const key = `${tid}@${this.view.posts[tid]?.at ?? 0}`;
    let p = this.photoCache.get(key);
    if (!p) {
      p = get(ref(this.db, `${this.base}/photos/${tid}`)).then((s) => s.val() as string | null, () => null);
      this.photoCache.set(key, p);
    }
    return p;
  }

  serverNow(): number {
    return Date.now() + this.view.offset;
  }

  /** "Finish": phones show "This wall has ended" and nothing can change any more. The wall itself stays until the
   *  boards site has saved it (ge5072-ladpet-boards tools/archive.py, every 10 min), which then deletes it once it is
   *  3 hours old (Mew, 28 Oct 2026: finished walls publish their board automatically). */
  async finish() {
    // Wk16: a finished peer-review wall is always readable afterwards (collect-reviews.ts), so open it first
    if (getPreset(this.view.pub.preset).review && !this.view.pub.revealed) await this.reveal();
    await update(ref(this.db, `${this.base}/pub`), {ended: true});
    this.destroy();
  }

  /** Delete the wall now, without a board (tests on the live database use this so test walls are never archived). */
  async discard() {
    await update(ref(this.db), {[this.base]: null, [`wallIndex/${this.view.code}`]: null});
  }

  destroy() {
    for (const u of this.unsubs) u();
    this.unsubs = [];
    if (this.rosterTimer) clearTimeout(this.rosterTimer);
    this.subs.clear();
  }
}
