// "Save the Ladpet": one self-contained HTML file (photos embedded) — KPI teaching-technique evidence.
import {GOOD_P, NINE, type Preset, cardName, fullTitle, shownCharts, titleParts} from './presets.ts';
import {chartSvg} from '../ui/chart-svg.ts';
import {type Post, type Pub, type Team, isPosted, parseSection, sectionLabel} from './types.ts';
import {defaultGroupName} from './wall-client.ts';
import {AJARN_RULE, CRITERIA, DED_GROUPS, type Handout, type KeyOut, MAX_PROJECTS, OTHER_GRAMMAR, ajarnCell, ajarnDed, ajarnScore, ajarnUnits, dedKey, fmt, groupCell, groupScore, parseDed, parseJson, rowDiffers, shotKey, shotsOf, textKey} from './review.ts';

/** Wk16: every project a group posted — its version (screenshot and/or fixed text) next to Ajarn's (Save the Ladpet
 *  = Mew's own copy; 23 Nov 2026 redesign, no marks or scores). */
function reviewHtml(p: Post, review?: Record<string, string>, rkey?: Record<string, string>): string {
  const out: string[] = [];
  for (let k = 0; k < MAX_PROJECTS; k++) {
    const h = parseJson<Handout>(review?.[k]);
    if (!h || !p.fields?.[`f${k}`]) continue;
    const key = parseJson<KeyOut>(rkey?.[k]);
    const shots = shotsOf(p.fields[shotKey(k)]);
    const text = p.fields[textKey(k)]?.trim();
    const mine = `${shots.map((s) => `<img src="${s}" alt="">`).join('')}${text ? `<p class="fixed">${esc(text)}</p>` : ''}` || '<p>—</p>';
    let aj = '<p>…</p>';
    if (key) {
      const units = ajarnUnits(h, key);
      const part = (box: 'p' | 't') => {
        const us = units.filter((u) => u.box === box);
        return us.length ? `<p>${us.map((u) => (u.n ? `<mark>${esc(u.text)}<sup>${u.n}</sup></mark>` : esc(u.text))).join(' ')}</p>` : '<p><i>(This box was left empty.)</i></p>';
      };
      const notes = units.filter((u) => u.n).map((u) => `<li value="${u.n}">${esc(u.note!)}</li>`).join('');
      aj = `<h4>Company Profile</h4>${part('p')}<h4>Describing Trends</h4>${part('t')}${key.note ? `<p class="note">${esc(key.note)}</p>` : ''}${notes ? `<ol class="notes">${notes}</ol>` : ''}`;
    }
    const sc = groupScore(p.fields[`f${k}`], p.fields[dedKey(k)]);
    let scores = '';
    if (sc !== undefined) {
      const ded = parseDed(p.fields[dedKey(k)]);
      const ajd = key ? ajarnDed(key) : null;
      const rows = DED_GROUPS.map(
        (grp) =>
          `<tr class="grp"><th colspan="3">${esc(grp.en)} · ${esc(grp.pts)}</th></tr>` +
          CRITERIA.filter((x) => x.grp === grp.id)
            .map(({c, en}) => `<tr${ajd && rowDiffers(c, ded, ajd) ? ' class="differ"' : ''}><td>${esc(en)}</td><td>${groupCell(c, ded)}</td><td>${ajd ? ajarnCell(c, ajd) : '…'}</td></tr>`)
            .join('') +
          (grp.id === 'l' && ajd && ajd.g > 0 ? `<tr class="differ"><td>${esc(OTHER_GRAMMAR.en)} <small>(${esc(OTHER_GRAMMAR.hint)})</small></td><td>—</td><td>${ajarnCell('g', ajd)}</td></tr>` : ''),
      ).join('');
      scores = `<table class="ded"><thead><tr><th>Deductions</th><th>Group ${fmt(sc)}/8</th><th>Ajarn ${key ? fmt(ajarnScore(key)) : '…'}/8</th></tr></thead><tbody>${rows}</tbody></table>${ajd ? `<p class="note">${esc(AJARN_RULE.en)}</p>` : ''}`;
    }
    out.push(`<section class="rv"><div class="tag">${esc(h.co)}</div><div class="vs"><div><h4>Group's version</h4>${mine}</div><div><h4>Ajarn's version</h4>${aj}</div></div>${scores}</section>`);
  }
  return out.join('');
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]!);
const rich = (s: string) =>
  esc(s)
    .split('**')
    .map((p, i) => (i % 2 ? `<mark>${p}</mark>` : p))
    .join('');

export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Ladpet_Week13_Think-Pair-Share_Spot-the-Nine-Mistakes_CA48_2026-11-04.html */
export function exportFileName(preset: Preset, pub: Pub, d = new Date()): string {
  const clean = (s: string) => s.replace(/[^A-Za-z0-9฀-๿ &-]+/g, ' ').trim().replace(/\s+/g, '-').replace(/&/g, 'and');
  const parts = preset.id === 'custom' ? [pub.title] : [preset.week.replace(/\s+/g, ''), preset.activity, preset.title];
  return ['Ladpet', ...parts.map(clean), clean(pub.section), localDate(d)].filter(Boolean).join('_') + '.html';
}

export function buildWallHtml(opts: {
  preset: Preset;
  pub: Pub;
  teams: [string, Team][];
  posts: Record<string, Post>;
  photos: Record<string, string | null>;
  date?: Date;
  review?: Record<string, Record<string, string>>;
  rkey?: Record<string, Record<string, string>>;
}): string {
  const {preset, pub, teams, posts, photos} = opts;
  const date = opts.date ?? new Date();
  const posted = teams.filter(([id]) => isPosted(posts[id]));
  const when = date.toLocaleString('en-GB', {dateStyle: 'full', timeStyle: 'short'});
  const accent = preset.theme === 'teal' ? '#0f766e' : '#4f46e5';
  const card = ([id, t]: [string, Team]) => {
    const p = posts[id];
    const parts: string[] = [];
    const img = photos[id];
    const f = (i: number) => p.fields?.[`f${i}`];
    if (img) parts.push(`<img src="${img}" alt="${esc(t.name)}">`);
    if (preset.review) parts.push(reviewHtml(p, opts.review?.[id], opts.rkey?.[id]));
    if (preset.frames) parts.push(`<p class="para">${esc(preset.frames.map((_, i) => f(i)).filter(Boolean).join(' '))}</p>`);
    if (preset.builder) {
      const rows = preset.builder.map((b, i) => (f(i) ? `<dt>${esc(b.label)}</dt><dd>${esc(f(i)!)}</dd>` : '')).join('');
      if (rows) parts.push(`<dl>${rows}</dl>`);
    }
    const co = preset.companies && typeof p.choice === 'number' ? preset.companies[p.choice] : undefined;
    if (preset.fields && preset.companies) {
      // Wk14 company: every chart with the pair's sentence for it (11 Nov 2026)
      if (co) parts.push(`<div class="tag">${esc(co.name)} · ${esc(co.kind)}</div>`);
      parts.push(`<div class="aspects">${preset.fields.items
        .map((it, i) => {
          const sh = co ? shownCharts(co)[i] : undefined;
          return `<div class="aspect"><div class="chart-head">${i + 1} · ${esc(sh ? sh.aspect : it.label)}${sh ? ` — ${esc(sh.chart.title)}` : ''}</div>${sh ? chartSvg(sh.chart, {compact: true, accent: accentHi}) : ''}<p class="sent">${esc(f(i) ?? '—')}</p></div>`;
        })
        .join('')}</div>`);
    } else if (preset.fields && !preset.charts) {
      const rows = preset.fields.items.map((it, i) => (f(i) ? `<dt>${esc(it.label)}</dt><dd>${esc(f(i)!)}</dd>` : '')).join('');
      if (rows) parts.push(`<dl>${rows}</dl>`);
    } else if (preset.fields) parts.push(...preset.fields.items.map((_, i) => (f(i) ? `<p class="sent"><span class="sent-n">${i + 1}</span>${esc(f(i)!)}</p>` : '')));
    if (p.text) parts.push(`<p class="text">${esc(p.text)}</p>`);
    if (preset.results) parts.push(`<dl>${preset.results.map((r, i) => (f(i) ? `<dt>${esc(r.label)}</dt><dd>${esc(f(i)!)}</dd>` : '')).join('')}</dl>`);
    const who = t.members?.length && defaultGroupName(t.members) !== t.name ? `<div class="who">${esc(t.members.join(', '))}</div>` : '';
    return `<article${img ? ' class="photo"' : ''}><h2>${esc(cardName(preset, t.name))}</h2>${who}${parts.join('')}</article>`;
  };
  const accentHi = preset.theme === 'teal' ? '#d9480f' : '#db2777';
  const cards = preset.charts
    ? preset.charts
        .map((c, ci) => {
          const group = posted.filter(([id]) => posts[id].choice === ci);
          return group.length
            ? `<section class="chart"><div class="chart-head">Chart ${ci + 1} · ${esc(c.title)}</div>${chartSvg(c, {accent: accentHi})}</section>\n${group.map(card).join('\n')}`
            : '';
        })
        .join('\n')
    : posted.map(card).join('\n');
  const missing = teams.filter(([id]) => !isPosted(posts[id])).map(([, t]) => esc(t.name));
  const fixes =
    preset.id === 'wk13-spot9'
      ? `<section class="fixes"><h2>Check: all nine mistakes</h2><p class="good">${rich(GOOD_P)}</p><ol>${NINE.map((n) => `<li>${rich(n)}</li>`).join('')}</ol></section>`
      : '';
  const {lead, title} = titleParts(preset, pub.title);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(`Ladpet · ${fullTitle(preset, pub.title)} — ${sectionLabel(pub.section)} — ${localDate(date)}`)}</title>
<style>
:root{--accent:${accent}}
body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Sarabun,'Leelawadee UI',Thonburi,sans-serif;background:#f5f6fc;color:#1e1b4b}
header{background:var(--accent);color:#fff;padding:20px 28px}
header .k{opacity:.85;font-size:14px;letter-spacing:.06em;text-transform:uppercase;font-weight:700}
header h1{margin:4px 0 6px;font-size:28px}header h1 .lead{font-weight:600;opacity:.85}
header p{margin:0;opacity:.9}
main{padding:20px 28px;columns:4 280px;column-gap:16px}
article{break-inside:avoid;background:#fff;border:1px solid #e3e5f1;border-radius:14px;padding:12px 14px;margin:0 0 16px;box-shadow:none}
article h2{font-size:17px;margin:0 0 2px;color:var(--accent)}
.who{font-size:13px;color:#64748b;margin-bottom:8px}
article img{width:100%;border-radius:8px;border:1px solid #e3e5f1;display:block;margin-bottom:8px}
.tag{font-size:13px;font-weight:700;color:#475569;margin-bottom:6px}
.sent{margin:4px 0}.sent-n{display:inline-block;min-width:1.4em;font-size:.8em;font-weight:700;color:#64748b}
dl{margin:0}dt{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:#64748b;margin-top:6px}dd{margin:2px 0 0}
.text{white-space:pre-wrap;margin:4px 0}
.para{margin:2px 0;line-height:1.5}
main.review{columns:auto;display:block}main.review article{margin:0 0 18px}
.rv .vs{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:6px}.rv .vs>div{border:1px solid #e3e5f1;border-radius:10px;padding:8px 10px}.rv h4{margin:6px 0 2px;font-size:12px;color:#64748b;text-transform:uppercase;letter-spacing:.04em}.rv img{max-width:100%;border-radius:8px}.rv .fixed{white-space:pre-wrap}.rv mark{background:#fff1b8}.rv sup{font-weight:700;color:#b45309}.rv .notes{font-size:13px;padding-left:20px}.rv .note,.rv p.note{color:#64748b;font-size:13px;margin:2px 0}.rv table.ded{width:100%;border-collapse:collapse;margin-top:10px;font-size:13px}.rv .ded th,.rv .ded td{border-top:1px solid #e3e5f1;padding:4px 6px;text-align:left}.rv .ded th{color:#64748b;font-size:12px}.rv .ded tr.differ td{background:#fff8eb}.rv .ded tr.grp th{background:#eef2ff;color:#1e3a8a;font-size:12px;text-transform:uppercase;letter-spacing:.04em;border-top:2px solid #6366f1}@media(max-width:700px){.rv .vs{grid-template-columns:1fr}}
main.companies{columns:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,640px),1fr));gap:16px;align-items:start}main.companies article{margin:0}
.aspects{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px}.aspect{border:1px solid #e3e5f1;border-radius:10px;padding:6px 8px}.aspect .chart-head{font-size:12px}.aspect svg{width:100%;height:auto;display:block}
section.chart{break-inside:avoid;background:#fff;border:2px solid var(--accent);border-radius:14px;padding:10px 12px;margin:0 0 16px}
.chart-head{font-weight:800;font-size:15px;margin-bottom:4px}
.fixes{margin:0 28px 28px;background:#fff;border:1px solid #e3e5f1;border-radius:14px;padding:14px 18px}
mark{background:none;color:#db2777;font-weight:700}
footer{padding:0 28px 28px;color:#64748b;font-size:13px}
@media print{main{columns:3}article{border-color:#ccc}}
</style></head><body>
<header><div class="k">Ladpet · ${esc(sectionLabel(pub.section))}</div><h1>${lead ? `<span class="lead">${esc(lead)}</span> ` : ''}${esc(title)}</h1>
<p>${esc(when)} · ${posted.length} ${posted.length === 1 ? 'post' : 'posts'}${missing.length ? ` · not posted: ${missing.join(', ')}` : ''}</p></header>
${pub.prompt ? `<p style="margin:16px 28px 0;font-size:18px">${esc(pub.prompt)}</p>` : ''}
<main${preset.companies ? ' class="companies"' : preset.review ? ' class="review"' : ''}>
${cards || '<p>No posts.</p>'}
</main>
${fixes}
<footer>Saved from Ladpet (${parseSection(pub.section).course}) · names are the nicknames students chose.</footer>
</body></html>
`;
}

export function download(name: string, html: string) {
  const blob = new Blob([html], {type: 'text/html;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
