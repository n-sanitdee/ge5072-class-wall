// The course folders on #host: GE5071 open with its four sections and the wall for the teacher's own question,
// GE5072 closed with everything it had; a GE5071 BS11 wall from start to saved file, beside a GE5072 BS11 wall.
//   npm run emulators; npm run dev:emu; node tests/course-test.ts      screenshots: tests/out/course/
import {mkdirSync, readFileSync} from 'node:fs';
import {type Page, chromium, devices} from 'playwright';

const BASE = 'http://localhost:5174/';
const OUT = 'tests/out/course';
mkdirSync(OUT, {recursive: true});
let failures = 0;
const check = (label: string, ok: boolean, extra = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? ` (${extra})` : ''}`);
};
const cr = await chromium.launch();
const manifest = JSON.stringify([
  {week: 'wk12', section: 'EC30', title: 'Week 12 Brainstorm: Your Company', when: '2026-10-26T15:20:00+07:00', board: 'wk12/ec30.html'},
  {week: 'wk12', section: 'BS11', title: 'Week 12 Brainstorm: Your Company', when: '2026-10-28T08:30:00+07:00', board: 'wk12/bs11.html'},
  {week: 'ge5071-x', section: 'GE5071 BS11', title: 'Wk 3 · 1D · A One-Day Menu', when: '2027-01-26T12:40:00+07:00', board: 'ge5071-x/bs11.html'},
]);
const ctx = await cr.newContext({viewport: {width: 1280, height: 720}, acceptDownloads: true});
// The first two requests fail, as they can while the boards site is being republished: the page must try again.
let asked = 0;
await ctx.route('**/ge5072-ladpet-boards/walls.json', (r) => (++asked === 1 ? r.abort() : asked === 2 ? r.fulfill({status: 404, body: ''}) : r.fulfill({status: 200, contentType: 'application/json', body: manifest})));
const host = await ctx.newPage();
const phone = await (await cr.newContext({...devices['Pixel 7'], viewport: {width: 375, height: 667}})).newPage();
for (const p of [host, phone] as Page[]) {
  p.setDefaultTimeout(12000);
  p.on('pageerror', (e) => check('no page error', false, e.message));
}
let lastDialog = '';
host.on('dialog', (d) => ((lastDialog = d.message()), void d.accept()));

await host.goto(`${BASE}#host`);
await host.waitForSelector('#course-GE5072 summary');
const state = await host.$$eval('.course', (els) => els.map((e) => `${e.querySelector('summary')!.firstChild!.textContent}${(e as HTMLDetailsElement).open}`));
const head = await host.$$eval('.course summary', (els) => els.map((e) => e.textContent));
check('GE5071 first and open, GE5072 closed', state.length === 2 && state[0].startsWith('GE5071') && state[0].endsWith('true') && state[1].startsWith('GE5072') && state[1].endsWith('false'), head.join(' | '));
const secs = (c: string) => host.$$eval(`#course-${c} .section-btn`, (els) => els.map((e) => e.textContent).join(' '));
check('sections', (await secs('GE5071')) === 'BS11 TS57 BS15 TS61' && (await secs('GE5072')) === 'AC21 BS11 CA48 CA50 EC30 TS66');
check('no section is chosen in GE5071', (await host.locator('#course-GE5071 .section-btn.on').count()) === 0);
await host.waitForSelector('#course-GE5071 .wall-list p, #course-GE5071 .wall-list li');
await host.screenshot({path: `${OUT}/setup-1280.png`, fullPage: true});
await host.click('#course-GE5072 summary');
const cards = await host.locator('#course-GE5072 .preset-card .preset-title').allTextContents();
check('all GE5072 activities are there', cards.length === 7, cards.join(' · '));
check('saved boards are in their own course folder', (await host.locator('#course-GE5072 li.closed').count()) === 2 && (await host.locator('#course-GE5071 li.closed').count()) === 1 && (await host.textContent('#course-GE5071 li.closed'))!.includes('BS11Wk 3 · 1D · A One-Day Menu'));
await host.screenshot({path: `${OUT}/setup-5072-open.png`, fullPage: true});

async function open(course: string, title: string): Promise<string> {
  const f = `#course-${course}`;
  await host.goto(`${BASE}#host`);
  await host.reload(); // the same address does not reload by itself: this leaves an open wall
  await host.waitForSelector(`${f} summary`);
  if (!(await host.locator(`${f}[open]`).count())) await host.click(`${f} summary`);
  await host.click(`${f} .section-btn:has-text("BS11")`);
  if (course === 'GE5072') await host.click(`${f} .preset-card:has-text("Your own question")`);
  await host.fill(`${f} .custom input >> nth=0`, title);
  await host.fill(`${f} .custom textarea`, 'Write one meal of your one-day menu.');
  await host.click(`${f} >> text=Open Ladpet`);
  await host.waitForSelector('.join-code');
  return (await host.textContent('.join-code'))!.replace(/\s/g, '');
}
async function post(code: string, name: string, text: string) {
  await phone.goto(`${BASE}?w=${code}`);
  await phone.waitForSelector('.member-row input');
  while ((await phone.locator('.member-row').count()) > 1) await phone.click('.member-row >> nth=-1 >> button');
  await phone.fill('.member-row >> nth=0 >> input', name);
  await phone.click('button:has-text("Start writing")');
  await phone.fill('.composer textarea', text);
  await phone.click('button:has-text("Post on Ladpet")');
}

// ── a GE5071 wall
const c71 = await open('GE5071', 'Test menu wall');
check('projector: GE5071 · BS11', (await host.textContent('.wall-bar .chip')) === 'GE5071 · BS11');
await post(c71, 'Ploy', 'Rice soup with pork and an egg');
check('phone: GE5071 · BS11', (await phone.textContent('.phone-head .chip')) === 'GE5071 · BS11');
await host.waitForSelector('.live .ptile');
await host.waitForTimeout(500);
await host.screenshot({path: `${OUT}/5071-wall-1280.png`});
await phone.screenshot({path: `${OUT}/5071-phone.png`});
await host.setViewportSize({width: 1920, height: 1080});
await host.waitForTimeout(400);
await host.screenshot({path: `${OUT}/5071-wall-1920.png`});
await host.setViewportSize({width: 1280, height: 720});
check('no GE5072 on the GE5071 screens', !/GE5072/.test(`${await host.textContent('body')}${await host.title()}${await phone.textContent('body')}${await phone.title()}`));
const [dl] = await Promise.all([host.waitForEvent('download'), host.click('button:has-text("Save the Ladpet")')]);
const html = readFileSync((await dl.path())!, 'utf8');
check('saved file: GE5071 in its name and text', /_GE5071-BS11_\d{4}-\d\d-\d\d\.html$/.test(dl.suggestedFilename()) && html.includes('GE5071 · BS11') && !html.includes('GE5072'), dl.suggestedFilename());

// ── a GE5072 BS11 wall at the same time: each stays in its own folder
const c72 = await open('GE5072', 'Test slogan wall');
check('projector: GE5072 · BS11', (await host.textContent('.wall-bar .chip')) === 'GE5072 · BS11');
await post(c72, 'Mint', 'Good coffee, good day');
check('phone: GE5072 · BS11', (await phone.textContent('.phone-head .chip')) === 'GE5072 · BS11');
await host.click('.back-link');
await host.waitForSelector('#course-GE5071 .wall-list li.open');
const row = (c: string, t: string) => host.locator(`#course-${c} .wall-list li.open`, {hasText: t}).count();
check('open walls sit in their own folder', (await row('GE5071', 'Test menu wall')) >= 1 && (await row('GE5072', 'Test slogan wall')) >= 1 && (await row('GE5071', 'Test slogan wall')) === 0 && (await row('GE5072', 'Test menu wall')) === 0);
check('the closed GE5072 folder says a wall is open', /● \d+ open/.test((await host.textContent('#course-GE5072 summary'))!));
await host.screenshot({path: `${OUT}/setup-walls.png`, fullPage: true});
const spaced = `${c71.slice(0, 3)} ${c71.slice(3)}`;
await host.locator('#course-GE5071 .wall-list li', {hasText: spaced}).getByRole('button', {name: 'Enter', exact: true}).click();
await host.waitForSelector('.live .ptile');
check('GE5071 wall re-entered with its post', (await host.textContent('.live-main'))!.includes('Rice soup'));
await host.click('button:text-is("Finish")');
await host.waitForSelector('#course-GE5071');
check('Finish says the posts are saved by themselves', /saved to the boards site by themselves|appears on the boards site by itself/.test(lastDialog), lastDialog);
await cr.close();
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
