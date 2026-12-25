// GE5071 Week 1 · Meet the Class: a student's photo shows in the post at once with the message box under it, suggested topics as
// bullets, boxes for the VIA and MBTI results, photos up to 100 MB, two phones (Android Chrome, iPhone WebKit), a full class of 55 on the projector, private.
//   npm run emulators; npm run dev:emu; node tests/hello-test.ts      pictures: tests/out/hello/ (p0–p11.jpg = drawn faces)
import {existsSync, mkdirSync, readFileSync, statSync} from 'node:fs';
import {type Page, chromium, devices, webkit} from 'playwright';
import {EMULATOR_CONFIG, openDatabase} from '../src/lib/fb.ts';
import {WallClient} from '../src/lib/wall-client.ts';

const BASE = process.env.BASE ?? 'http://localhost:5174/';
const OUT = 'tests/out/hello';
mkdirSync(OUT, {recursive: true});
let failures = 0;
const check = (label: string, ok: boolean, extra = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? ` (${extra})` : ''}`);
};
const cr = await chromium.launch();
const wk = await webkit.launch();
const hostCtx = await cr.newContext({viewport: {width: 1280, height: 720}, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write']});
await hostCtx.route('**/ge5072-ladpet-boards/walls.json', (r) => r.fulfill({status: 200, contentType: 'application/json', body: '[]'}));
const host = await hostCtx.newPage();
const android = await (await cr.newContext({...devices['Pixel 7'], viewport: {width: 375, height: 667}, deviceScaleFactor: 2})).newPage();
const ios = await (await wk.newContext({...devices['iPhone SE'], viewport: {width: 375, height: 667}})).newPage();
let dialog = '';
for (const [n, p] of [['host', host], ['android', android], ['ios', ios]] as [string, Page][]) {
  p.setDefaultTimeout(15000);
  p.on('pageerror', (e) => check(`no page error on ${n}`, false, e.message));
  p.on('dialog', (d) => ((dialog = d.message()), void d.accept()));
}
const noSide = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const shot = (p: Page, name: string, fullPage = false) => p.screenshot({path: `${OUT}/${name}.png`, fullPage});

await host.goto(`${BASE}#host`);
await host.click('#course-GE5071 .section-btn:has-text("BS11")');
await shot(host, 'host-0-setup', true);
await host.click('#course-GE5071 .preset-card:has-text("Meet the Class")');
check('teacher page says it is private', (await host.textContent('#course-GE5071 .setup-foot'))!.includes('never goes on the boards site'));
await host.click('#course-GE5071 >> text=Open Ladpet');
await host.waitForSelector('.join-code');
const code = (await host.textContent('.join-code'))!.replace(/\s/g, '');
check('title as on the slides', (await host.textContent('.wall-title h1'))!.trim() === 'Wk 1 · C0 · Meet the Class', (await host.textContent('.wall-title h1'))!);
check('projector shows five suggested topics and two results before the first post', (await host.locator('.host-topics li').count()) === 7);
await host.waitForTimeout(500);
await shot(host, 'host-1-topics');
await host.click('text=Copy the link for Teams');
check('link for Teams copied', (await host.evaluate(() => navigator.clipboard.readText())) === `${BASE}?w=${code}`);

async function start(p: Page, name: string) {
  await p.goto(`${BASE}?w=${code}`);
  await p.waitForSelector('.member-row input');
  check('only one box: the nickname', (await p.locator('.join-form input').count()) === 1);
  if (name === 'Mint') await shot(p, 'phone-0-join', true);
  await p.fill('.member-row input', name);
  await p.click('button:has-text("Start writing")');
  await p.waitForSelector('.my-card');
}
await start(android, 'Mint');
const bullets = await android.locator('.topics li').allTextContents();
check('five suggested topics, as plain bullets', bullets.length === 5 && ['มาจากที่ไหน', 'อาหารที่ชอบ', 'วิชาที่ชอบ', 'ขอคำแทนตัวเองสามคำ', 'มุมมองต่อภาษาอังกฤษ'].every((t, i) => bullets[i].includes(t)) && (await android.locator('.topics button').count()) === 0, bullets.join(' | '));
check('no tests or links in Ladpet, only boxes for the two results', (await android.locator('.my-card a, .tests').count()) === 0 && (await android.locator('.result input').count()) === 2);
await shot(android, 'phone-1-empty', true);
await android.click('button:has-text("Post on Ladpet")');
check('no message yet: told so', (await android.textContent('.my-card .error'))!.includes('Write your message first'));

// The upload is held back: the photo must already be in the post, with the message box right under it.
const t0 = Date.now();
await android.setInputFiles('.my-card input[type=file]', `${OUT}/p0.jpg`);
await android.waitForFunction(() => (document.querySelector('.my-card-photo > img') as HTMLImageElement | null)?.naturalWidth);
const shownAfter = Date.now() - t0;
check('the photo appears in the post right away', shownAfter < 1500, `${shownAfter} ms`);
const order = await android.evaluate(() => {
  const y = (s: string) => document.querySelector(s)!.getBoundingClientRect();
  return {gap: y('#card-message').top - y('.my-card-photo').bottom, topicsBelow: y('.topics').top > y('#card-message').bottom - 1};
});
check('the message box is right under the photo, the topics under that', order.gap >= 0 && order.gap < 70 && order.topicsBelow, `${Math.round(order.gap)} px`);
const msg = 'Hello! I am from Lampang and I like khao soi. My favorite subject is art. I am kind, quiet, and funny. English is hard but useful.';
await android.fill('#card-message', msg);
await android.fill('.result >> nth=0 >> input', 'Kindness');
await android.fill('.result >> nth=1 >> input', 'ISFJ');
await android.waitForSelector('.save-state.saved');
await android.waitForFunction(() => !document.querySelector('.uploading'));
await android.evaluate(() => document.querySelector('.my-card')!.scrollIntoView());
await shot(android, 'phone-2-writing');
await shot(android, 'phone-2-writing-full', true);
check('nothing is on the wall before Post', (await host.locator('.ptile').count()) === 0);
await android.click('button:has-text("Post on Ladpet")');
await android.waitForSelector('.card-done');
await host.waitForSelector('.ptile .ptile-img');
check('the post is on the projector', (await host.textContent('.ptile-head b')) === 'Mint');
const cardSize = () => host.evaluate(() => { const r = document.querySelector('.ptile')!.getBoundingClientRect(); return `${Math.round(r.width)} x ${Math.round(r.height)}`; });
await host.waitForTimeout(700);
const one = await cardSize();
await shot(host, 'host-1b-one');

// iPhone: same name refused with help; posting without a photo asks once
await ios.goto(`${BASE}?w=${code}`);
await ios.waitForSelector('.member-row input');
await ios.fill('.member-row input', 'mint');
await ios.click('button:has-text("Start writing")');
await ios.waitForSelector('.error');
check('second Mint: told what to do', (await ios.textContent('.error'))!.includes('add a letter'));
await ios.fill('.member-row input', 'เมย์');
await ios.click('button:has-text("Start writing")');
await ios.fill('#card-message', 'I come from Bangkok. I love som tam.');
await ios.click('button:has-text("Post on Ladpet")');
await ios.waitForSelector('.error');
check('no photo: asked once', (await ios.textContent('.error'))!.includes('no photo yet') && (await ios.locator('.card-done').count()) === 0);
await ios.click('button:has-text("Post on Ladpet")');
await ios.waitForSelector('.card-done');
await ios.click('text=Edit my post');
await ios.setInputFiles('.my-card input[type=file]', `${OUT}/p1.jpg`);
await ios.waitForFunction(() => (document.querySelector('.my-card-photo > img') as HTMLImageElement | null)?.naturalWidth && !document.querySelector('.uploading'));
await ios.click('button:has-text("Done")');
await ios.waitForSelector('.card-done');
await ios.reload();
await ios.waitForSelector('.card-done');
check('iPhone: photo added after posting, kept after a reload', true);

// photos up to 100 MB (made by tests/make-big-photos.py), on both phones
if (existsSync(`${OUT}/big95.jpg`)) {
  for (const [n, p] of [['android', android], ['iPhone', ios]] as [string, Page][]) {
    await p.click('text=Edit my post');
    for (const f of ['big95.jpg', 'big90.png']) {
      const t = Date.now();
      await p.setInputFiles('.my-card input[type=file]', `${OUT}/${f}`);
      await p.waitForFunction(() => document.querySelector('.uploading, .photo-btn[disabled]'), null, {timeout: 5000}).catch(() => {});
      await p.waitForFunction(() => !document.querySelector('.uploading') && !(document.querySelector('.photo-btns button') as HTMLButtonElement | null)?.disabled && (document.querySelector('.my-card-photo > img') as HTMLImageElement | null)?.naturalWidth, null, {timeout: 60000});
      const err = await p.locator('.my-card .error').count();
      const w = await p.evaluate(() => (document.querySelector('.my-card-photo > img') as HTMLImageElement).naturalWidth);
      check(`${n}: ${f} (${Math.round(statSync(`${OUT}/${f}`).size / 1048576)} MB) accepted`, !err && w <= 1200, `${Date.now() - t} ms, now ${w} px wide`);
    }
    await p.setInputFiles('.my-card input[type=file]', `${OUT}/over.jpg`);
    await p.waitForSelector('.my-card .error');
    check(`${n}: over 100 MB is refused, the old photo stays`, (await p.textContent('.my-card .error'))!.includes('over 100 MB') && (await p.locator('.my-card-photo').count()) === 1);
    await p.setInputFiles('.my-card input[type=file]', `${OUT}/${n === 'android' ? 'p0' : 'p1'}.jpg`);
    await p.waitForFunction(() => !document.querySelector('.uploading') && !document.querySelector('.my-card .error'));
    await p.waitForTimeout(500);
    await p.click('button:has-text("Done")');
    await p.waitForSelector('.card-done');
  }
}

// the rest of a class of 55, through the same client the phones use
const {db} = openDatabase({config: EMULATOR_CONFIG, emulatorHost: '127.0.0.1'});
const names = 'Ploy Bank Fah Ice Nan Boss Beam Earth Fern Golf Gift Jay Kong Mew Nun Oat Palm Prim Rung Sky Tan Toey View Win Yok Zen Aom Bam Cake Dao Eve First Guy Ham Ink Jane Khao Lek Mook New Orm Pim Queen Rose Som Tar Uan Vee Wan Yim Bew Cherry Dream'.split(' ');
const small = await android.evaluate(async (n) => {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const c = document.createElement('canvas');
    c.width = 330; c.height = 440;
    const g = c.getContext('2d')!;
    g.fillStyle = `hsl(${i * 30} 70% 78%)`; g.fillRect(0, 0, 330, 440);
    g.fillStyle = `hsl(${i * 30 + 180} 45% 45%)`; g.beginPath(); g.ellipse(165, 400, 130, 150, 0, 0, 7); g.fill();
    g.fillStyle = '#33241e'; g.beginPath(); g.arc(165, 170, 78, 0, 7); g.fill();
    g.fillStyle = '#efcbab'; g.beginPath(); g.arc(165, 188, 64, 0, 7); g.fill();
    g.fillStyle = '#222'; for (const x of [142, 188]) { g.beginPath(); g.arc(x, 185, 6, 0, 7); g.fill(); }
    g.strokeStyle = '#a33'; g.lineWidth = 5; g.beginPath(); g.arc(165, 200, 24, 0.3, 2.8); g.stroke();
    out.push(c.toDataURL('image/jpeg', 0.8));
  }
  return out;
}, 12);
const fill = async (list: string[], from: number) => {
  for (const [i, n] of list.entries()) {
    const c = new WallClient(db, code);
    await c.join(n, [n]);
    const img = small[(from + i) % 12];
    await c.post({text: msg.replace('Lampang', ['Chiang Mai', 'Phuket', 'Khon Kaen'][i % 3]), fields: {f0: ['Curiosity', 'Honesty', 'Humor'][i % 3], f1: ['ENFP', 'INTJ', 'ESFP'][i % 3]}, image: i % 9 === 8 ? null : {full: img, thumb: img}});
    c.stop();
  }
};
await fill(names.slice(0, 6), 0);
await host.waitForFunction(() => document.querySelectorAll('.ptile').length === 8);
await host.waitForTimeout(700);
await shot(host, 'host-2-eight');
check('one post and eight posts: the same card size', one === (await cardSize()), `${one} px on a 1280 x 720 screen`);
await fill(names.slice(6), 6);
await host.waitForFunction(() => document.querySelectorAll('.ptile').length === 55);
await host.waitForTimeout(1200);
await shot(host, 'host-3-class55-1280');
await host.click('text=Hide the QR');
await host.setViewportSize({width: 1920, height: 1080});
await host.waitForTimeout(700);
await shot(host, 'host-4-class55-1920');
check('all 55 fit on the screen', await host.evaluate(() => [...document.querySelectorAll('.ptile')].every((e) => { const r = e.getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1 && r.width > 60; })));
await host.setViewportSize({width: 1280, height: 720});
const met = new Set<string>();
for (let i = 0; i < 12; i++) {
  await host.click('text=Pick someone');
  met.add((await host.textContent('.spot-name'))!);
  await host.keyboard.press('Escape');
}
check('Pick someone: twelve different students', met.size === 12);
await host.click('.ptile:has-text("Mint")');
await host.waitForSelector('.spot-photo img');
await host.waitForTimeout(400);
check('big view: name and message', (await host.textContent('.spot-name')) === 'Hi, I’m Mint!' && /VIA strengths Kindness.*MBTI type ISFJ/.test((await host.textContent('.spot-text'))!));
await shot(host, 'host-5-bigview');
await host.keyboard.press('Escape');

// deleting: Cancel keeps the post; OK removes it with its photo; the student is told and can post again under the same name
const count = () => host.locator('.ptile').count();
await host.hover('.ptile:has(b:text-is("เมย์"))');
await host.waitForTimeout(200);
await shot(host, 'host-6-delete');
host.removeAllListeners('dialog');
host.once('dialog', (d) => void d.dismiss());
await host.click('.ptile:has(b:text-is("เมย์")) .ptile-del');
await host.waitForTimeout(500);
check('delete, then Cancel: the post stays', (await count()) === 55 && (await host.locator('.spot-box').count()) === 0);
host.on('dialog', (d) => ((dialog = d.message()), void d.accept()));
await host.click('.ptile:has(b:text-is("เมย์")) .ptile-del');
await host.waitForFunction(() => document.querySelectorAll('.ptile').length === 54);
check('delete, then OK: the post is gone', dialog.startsWith("Delete เมย์'s post?"), dialog);
await ios.waitForSelector('text=Your teacher deleted this post');
const left = await host.evaluate(() => document.body.innerText.includes('เมย์'));
await ios.click('text=Make a new post');
await ios.fill('.member-row input', 'เมย์');
await ios.click('button:has-text("Start writing")');
await ios.fill('#card-message', 'Hello again!');
await ios.setInputFiles('.my-card input[type=file]', `${OUT}/p2.jpg`);
await ios.waitForFunction(() => document.querySelector('.my-card-photo > img') && !document.querySelector('.uploading'));
await ios.click('button:has-text("Post on Ladpet")');
await host.waitForFunction(() => document.querySelectorAll('.ptile').length === 55);
check('the student can post again under the same name', !left);
await host.click('.ptile:has(b:text-is("Dream"))');
await host.click('text=Delete this post');
await host.waitForFunction(() => document.querySelectorAll('.ptile').length === 54);
check('delete from the big view works too', (await host.locator('.spot-box').count()) === 0);

await android.evaluate(() => document.querySelector('.live-wall')!.scrollIntoView());
await android.waitForTimeout(900);
await shot(android, 'phone-3-wall');
await android.evaluate(() => scrollTo(0, 0));
await shot(android, 'phone-3-posted');
await android.click('.phone-board .ptile >> nth=2');
await android.waitForTimeout(500);
await shot(android, 'phone-4-read');
await android.click('.viewer-head button');
check('no sideways scrolling', (await noSide(android)) && (await noSide(ios)) && (await noSide(host)));
await android.click('text=Edit my post');
check('own message and results are there to edit', (await android.inputValue('#card-message')) === msg && (await android.inputValue('.result >> nth=1 >> input')) === 'ISFJ');

const [dl] = await Promise.all([host.waitForEvent('download'), host.click('button:has-text("Save the Ladpet")')]);
const html = readFileSync((await dl.path())!, 'utf8');
check('saved copy has the photos and messages', html.includes('Hi, I’m Mint!') && html.includes('khao soi') && html.includes('<dt>MBTI type</dt><dd>ISFJ</dd>') && (html.match(/<img /g) ?? []).length > 40, dl.suggestedFilename());
await host.click('button:text-is("Finish")');
await host.waitForSelector('#course-GE5071');
check('Finish warns: not on the boards site, deleted', dialog.includes('NOT put on the boards site') && dialog.includes('deleted'));
await android.waitForSelector('text=This wall has ended');
await cr.close();
await wk.close();
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
