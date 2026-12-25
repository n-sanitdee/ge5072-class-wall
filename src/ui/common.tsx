import {type CSSProperties, type ReactNode, useEffect, useRef, useState} from 'react';
import {BAD_P, type Chart, type Company, type Preset, shownCharts} from '../lib/presets.ts';
import {chartSvg} from './chart-svg.ts';
import type {Post} from '../lib/types.ts';
import {type KeyOut, MAX_PROJECTS, ajarnScore, dedKey, fmt, groupScore, parseJson, shotKey, shotsOf, textKey} from '../lib/review.ts';

/** Mew named it, 22 Oct 2026. */
export const APP_NAME = 'Ladpet';

/** English line with the Thai under it. */
export function Bi({en, th, className}: {en: ReactNode; th: ReactNode; className?: string}) {
  return (
    <span className={`bi ${className ?? ''}`}>
      <span className="en">{en}</span>
      <span className="th" lang="th">
        {th}
      </span>
    </span>
  );
}

export function Spinner() {
  return <div className="spinner" role="status" aria-label="Loading" />;
}

/** `**bold**` → <b>, `___` stays a blank. */
export function Rich({text, mark = 'b'}: {text: string; mark?: 'b' | 'fix'}) {
  const parts = text.split('**');
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          mark === 'fix' ? (
            <mark key={i} className="fix">
              {p}
            </mark>
          ) : (
            <b key={i}>{p}</b>
          )
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

export function formatCode(code: string): string {
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

/** The Wk13 passage on a clean card, sized for a phone screenshot. */
export function Passage() {
  return (
    <div className="passage" lang="en">
      <div className="passage-tag">Company profile</div>
      <p>{BAD_P}</p>
    </div>
  );
}

export function LineChart({chart, compact}: {chart: Chart; compact?: boolean}) {
  return <div className="chart" dangerouslySetInnerHTML={{__html: chartSvg(chart, {compact})}} />;
}

/** A chart with its title on a card. */
export function ChartCard({chart, compact, label}: {chart: Chart; compact?: boolean; label?: string}) {
  return (
    <div className="chart-card">
      {label && <div className="chart-label">{label}</div>}
      <div className="chart-title">{chart.title}</div>
      <LineChart chart={chart} compact={compact} />
    </div>
  );
}

/**
 * Image from a loader (thumbs and photos come from the database on demand). With `lazy`, it loads only when it
 * scrolls near the screen, so a phone doesn't pull every thumbnail of the wall the moment it opens.
 */
export function DbImage({load, alt, className, onClick, lazy}: {load: () => Promise<string | null>; alt: string; className?: string; onClick?: () => void; lazy?: boolean}) {
  const [src, setSrc] = useState<string | null | undefined>(undefined);
  const [near, setNear] = useState(!lazy || typeof IntersectionObserver === 'undefined');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (near || !box.current) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setNear(true), {rootMargin: '600px 0px'});
    io.observe(box.current);
    return () => io.disconnect();
  }, [near]);
  useEffect(() => {
    if (!near) return;
    let live = true;
    load().then((s) => live && setSrc(s));
    return () => {
      live = false;
    };
  }, [load, near]);
  if (src === undefined) return <div ref={box} className={`img-loading ${className ?? ''}`} />;
  if (src === null) return <div className={`img-missing ${className ?? ''}`}>Photo unavailable</div>;
  return <img src={src} alt={alt} className={className} onClick={onClick} />;
}

/** Wk14 company logos live in public/wk14 (relative to the app's base). */
export function logoUrl(c: Company): string {
  return `${import.meta.env.BASE_URL}${c.logo}`;
}

/** Wk14: the company Ladpet gave a pair — logo, name, what it is. */
export function CompanyHead({company, label}: {company: Company; label?: string}) {
  return (
    <div className="company-head" style={{'--co': company.colour} as CSSProperties}>
      <img src={logoUrl(company)} alt="" className="company-logo" />
      <div>
        {label && <div className="chart-label">{label}</div>}
        <div className="company-name">{company.name}</div>
        <div className="company-kind">{company.kind}</div>
      </div>
    </div>
  );
}

/** The finished sentences of a post, as everyone sees them (the photo is handled by the caller). */
export function PostBody({post, preset, big, chart, rkey}: {post: Post; preset: Preset; big?: boolean; chart?: boolean; rkey?: Record<string, string>}) {
  const f = (i: number) => post.fields?.[`f${i}`];
  // Wk16 peer review: one line per project the group posted — the company, what the group sent and (since the
  // 23 Nov evening Deductions section) its score next to Ajarn's; click the tile for the whole comparison
  if (preset.review) {
    const rows = reviewRows(post, rkey);
    return (
      <div className={`post-body review-sum ${big ? 'big' : ''}`}>
        {rows.map((r, k) => (
          <div key={k} className="rev-row">
            <div className="rev-co">{r.co}</div>
            <div className="rev-sent">{[r.shot && '📷 screenshot', r.text && '✍️ fixed text'].filter(Boolean).join(' · ')}</div>
            {r.sc !== undefined && (
              <div className="rev-score">
                Group <b>{fmt(r.sc)}</b> · Ajarn <b>{r.aj === undefined ? '…' : fmt(r.aj)}</b> <span>/8</span>
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }
  const c = preset.charts && typeof post.choice === 'number' ? preset.charts[post.choice] : null;
  // Wk14 company (Mew, 11 Nov 2026): every chart with the pair's sentence for it, together
  const co = preset.companies && typeof post.choice === 'number' ? preset.companies[post.choice] : null;
  if (preset.companies && preset.fields) {
    const shown = co ? shownCharts(co) : null;
    return (
      <div className={`post-body ${big ? 'big' : ''}`}>
        {co && <CompanyHead company={co} />}
        <div className={`aspect-grid ${preset.fields.items.length === 2 ? 'n2' : ''}`}>
          {preset.fields.items.map((it, i) => (
            <div key={it.label} className="aspect-cell">
              {shown?.[i] ? <ChartCard chart={shown[i].chart} label={`${i + 1} · ${shown[i].aspect}`} compact /> : <div className="chart-label">{`${i + 1} · ${it.label}`}</div>}
              <p className="sent">{f(i) ?? '—'}</p>
            </div>
          ))}
        </div>
        {post.text && <p className="post-text">{post.text}</p>}
      </div>
    );
  }
  return (
    <div className={`post-body ${big ? 'big' : ''}`}>
      {/* Wk13 profile: one paragraph (Mew, 22 Oct 2026) */}
      {preset.frames && <p className="paragraph">{preset.frames.map((_, i) => f(i)).filter(Boolean).join(' ')}</p>}
      {preset.builder && (
        <dl className="branches">
          {preset.builder.map((b, i) =>
            f(i) ? (
              <div key={b.label} className="branch">
                <dt>{b.label}</dt>
                <dd>{f(i)}</dd>
              </div>
            ) : null,
          )}
        </dl>
      )}
      {/* Wk14 What Changed (11 Nov 2026): each aspect's sentence under its name, as the builder showed it */}
      {preset.fields && !preset.charts && (
        <dl className="branches">
          {preset.fields.items.map((it, i) =>
            f(i) ? (
              <div key={it.label} className="branch">
                <dt>{it.label}</dt>
                <dd>{f(i)}</dd>
              </div>
            ) : null,
          )}
        </dl>
      )}
      {preset.fields && preset.charts && (
        <>
          {chart && c && <ChartCard chart={c} compact />}
          {preset.fields.items.map((_, i) =>
            f(i) ? (
              <p key={i} className="sent">
                <span className="sent-n">{i + 1}</span>
                {f(i)}
              </p>
            ) : null,
          )}
        </>
      )}
      {post.text && <p className="post-text">{post.text}</p>}
      {/* introduction cards: the VIA and MBTI results the student typed */}
      {preset.results?.some((_, i) => f(i)) && (
        <p className="post-results">
          {preset.results.map((r, i) =>
            f(i) ? (
              <span key={r.label}>
                <b>{r.label}</b> {f(i)}
              </span>
            ) : null,
          )}
        </p>
      )}
    </div>
  );
}

/** Wk16: a review post's projects — what the group posted (f0–f2), its score, and Ajarn's when the host has it. */
export function reviewRows(post: Post, rkey?: Record<string, string>): {co: string; shot: boolean; text: boolean; sc?: number; aj?: number}[] {
  const out: {co: string; shot: boolean; text: boolean; sc?: number; aj?: number}[] = [];
  for (let k = 0; k < MAX_PROJECTS; k++) {
    const raw = post.fields?.[`f${k}`];
    const s = parseJson<{co: string}>(raw);
    if (s)
      out.push({
        co: s.co,
        shot: shotsOf(post.fields?.[shotKey(k)]).length > 0,
        text: !!post.fields?.[textKey(k)]?.trim(),
        sc: groupScore(raw, post.fields?.[dedKey(k)]),
        aj: aj(parseJson<KeyOut>(rkey?.[k])),
      });
  }
  return out;
}

const aj = (key: KeyOut | null) => (key ? ajarnScore(key) : undefined);

/** Rotating card colours (Padlet-like), light enough for dark text. */
export const CARD_TINTS = ['#fde2ec', '#e0e7ff', '#dcfce7', '#fef3c7', '#e0f2fe', '#f3e8ff', '#ffedd5', '#ccfbf1'];
