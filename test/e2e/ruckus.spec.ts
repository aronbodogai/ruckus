import { mkdirSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { replayMatch, type Replay } from '../../src/engine/game';
import type { Admission, ServerMessage } from '../../src/shared/protocol';

const evidence = process.env.EVIDENCE_DIR;
if (evidence) mkdirSync(evidence, { recursive: true });
async function shot(page: Page, name: string) {
  if (evidence) await page.screenshot({ path: evidence + '/' + name + '.png', animations: 'disabled' });
}
const accessible = async (page: Page) => {
  // Colours halfway through a card flip are not what people read, so animations that end are left to end first.
  await page.waitForFunction(() => document.getAnimations().every(item => item.playState !== 'running' || item.effect?.getComputedTiming().iterations === Infinity));
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
};
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
/** Every visible button on a phone is at least 44 × 44 px. */
const touchable = async (page: Page) => expect(await page.locator('button:visible').evaluateAll(buttons => buttons
  .map(button => ({ text: button.textContent, box: button.getBoundingClientRect() }))
  .filter(({ box }) => box.width < 44 || box.height < 44).map(({ text }) => text))).toEqual([]);

type Peer = { page: Page; frames: string[]; failures: string[]; outside: string[] };
async function open(browser: Browser, baseURL: string, width: number, height: number): Promise<Peer> {
  const context = await browser.newContext({ baseURL, viewport: { width, height } });
  const page = await context.newPage();
  const peer: Peer = { page, frames: [], failures: [], outside: [] };
  page.on('pageerror', error => peer.failures.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && message.text().includes('Content Security')) peer.failures.push(message.text()); });
  page.on('request', request => { if (!/^(http:\/\/127\.0\.0\.1:5188\/|data:|blob:)/.test(request.url())) peer.outside.push(request.url()); });
  page.on('websocket', socket => {
    if (socket.url().endsWith('/socket')) socket.on('framereceived', frame => peer.frames.push(String(frame.payload)));
  });
  return peer;
}
async function readRules(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'How to Play' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Got it' }).click();
  await expect(dialog).toBeHidden();
}
const table = (page: Page) => page.locator('.table');
/** Opens the TV page and returns the link in its QR code. */
async function waitingTv(page: Page): Promise<string> {
  const waiting = page.waitForEvent('websocket', socket => socket.url().endsWith('/api/screen')).then(socket => socket.waitForEvent('framereceived'));
  await page.goto('/tv');
  const { id } = JSON.parse(String((await waiting).payload)) as { id: string };
  await expect(page.getByRole('img', { name: 'QR code that connects this TV' })).toBeVisible();
  return '/connect/' + id;
}

test('plays a whole game on three phones and a paired TV, with a reload, a dropped connection and a rematch', async ({ browser, baseURL }) => {
  const host = await open(browser, baseURL!, 390, 844);
  const small = await open(browser, baseURL!, 360, 740);
  const third = await open(browser, baseURL!, 412, 915);
  const tv = await open(browser, baseURL!, 1920, 1080);
  const watcher = await open(browser, baseURL!, 1440, 900);
  const peers = [host, small, third, tv, watcher];

  await host.page.goto('/');
  await expect(host.page.getByRole('heading', { name: 'Everyone knows your card. Except you.' })).toBeVisible();
  await accessible(host.page);
  await shot(host.page, 'home-phone');
  await host.page.locator('.options').getByRole('button', { name: 'Create a room' }).click();
  await host.page.getByLabel('Your name').fill('<b>Ada</b>');
  await host.page.locator('form .main').click();
  await readRules(host.page);
  await expect(host.page.getByRole('heading', { name: 'Set up the game' })).toBeVisible();
  await expect(host.page.getByText('<b>Ada</b>')).toBeVisible();
  await expect(host.page.getByRole('button', { name: /^Start/ })).toBeDisabled();

  await host.page.getByRole('button', { name: 'Invite' }).click();
  const link = await host.page.getByRole('dialog').getByRole('textbox').inputValue();
  await expect(host.page.getByRole('dialog').getByRole('img')).toBeVisible();
  await host.page.keyboard.press('Escape');
  for (const [peer, name] of [[small, 'Béla'], [third, 'Csilla']] as const) {
    await peer.page.goto(link);
    await peer.page.getByLabel('Your name').fill(name);
    await peer.page.getByRole('button', { name: 'Join', exact: true }).click();
    await readRules(peer.page);
    await expect(peer.page.getByRole('heading', { name: "You're in, " + name })).toBeVisible();
  }
  await watcher.page.goto(link);
  await shot(watcher.page, 'home-desktop');
  await watcher.page.getByRole('button', { name: 'Watch only' }).click();
  await expect(watcher.page.getByRole('heading', { name: 'Waiting for the game' })).toBeVisible();

  // A phone camera opens the scanned link in a new tab of the host's browser.
  const scan = await waitingTv(tv.page);
  await accessible(tv.page);
  await fits(tv.page);
  await shot(tv.page, 'tv-pair');
  const camera = await host.page.context().newPage();
  await camera.goto(scan);
  await expect(camera.getByText('The TV is connected.')).toBeVisible();
  await camera.close();
  await expect(tv.page.getByText('Csilla')).toBeVisible();
  await accessible(tv.page);
  await shot(tv.page, 'tv-lobby');

  await host.page.getByRole('button', { name: 'Community cards' }).click();
  for (let taps = 0; taps < 8; taps++) await host.page.getByRole('button', { name: 'Less: Rounds' }).click();
  await expect(host.page.getByLabel('Rounds', { exact: true })).toHaveText('2');
  await expect(host.page.locator('.start .main')).toBeEnabled();
  await accessible(host.page);
  await touchable(host.page);
  await fits(host.page);
  await shot(host.page, 'lobby-host');
  await host.page.locator('.start .main').click();
  await expect(tv.page.getByText('Round 1 of 2')).toBeVisible();

  const phones = [host, small, third];
  const seen = new Set<string>();
  let turns = 0;
  const finished = tv.page.locator('.tv-final');
  while (!await finished.isVisible()) {
    if (await tv.page.locator('.tv.reveal').isVisible() && !seen.has('reveal')) {
      seen.add('reveal');
      await expect(host.page.locator('body.reveal .story')).toBeVisible();
      await Promise.all([accessible(tv.page), accessible(host.page)]);
      // Everyone's hand is named, on the TV and on the phones, and the winner's cards stand out.
      await expect(tv.page.locator('.hand-tag')).toHaveCount(3);
      await expect(host.page.locator('.hand-tag')).toHaveCount(3);
      expect(await tv.page.locator('.card.made').count()).toBeGreaterThan(0);
      await shot(tv.page, 'tv-reveal');
      await shot(host.page, 'phone-reveal');
      // The reveal lasts 10 seconds, unless everyone is ready.
      for (const [index, { page }] of phones.entries()) {
        await expect(tv.page.locator('.tv-ready')).toContainText(index + ' of 3 ready');
        await page.getByRole('button', { name: 'Ready', exact: true }).click();
      }
      await expect(tv.page.getByText('Round 2 of 2')).toBeVisible({ timeout: 1500 });
    }
    const active = await Promise.all(phones.map(peer => peer.page.locator('.mine .controls .light').isEnabled({ timeout: 200 }).catch(() => false)));
    const peer = phones[active.indexOf(true)];
    if (!peer) { await tv.page.waitForTimeout(100); continue; }
    turns++;
    const own = peer.page.locator('.seats .mine .card');
    await expect(own).toHaveText('?');
    if (turns === 1) {
      await Promise.all([accessible(peer.page), accessible(tv.page)]);
      await touchable(peer.page);
      await peer.page.getByRole('button', { name: 'Raise by more' }).click();
      await shot(peer.page, 'phone-turn');
      await shot(tv.page, 'tv-turn');
      await peer.page.getByRole('button', { name: 'Raise by 2' }).click();
      // The move rises from the player's card and the chips fly to the pot.
      await expect(tv.page.locator('.move-label.raise')).toHaveText('Raised 2');
      await expect(tv.page.locator('.moves .chip').first()).toBeAttached();
      await shot(tv.page, 'tv-raise');
      await expect(tv.page.locator('.tv-seats').getByText('Raised 2', { exact: true })).toBeVisible();
      await expect(tv.page.locator('.moves > *')).toHaveCount(0);
      await shot(peer.page, 'phone-waiting');
      continue;
    }
    if (turns === 2) {
      // A reload and a dropped connection both come back to the same seat and turn.
      await peer.page.reload();
      await expect(peer.page.locator('.mine .controls .light')).toHaveText('Call 2');
      await peer.page.context().setOffline(true);
      await peer.page.context().setOffline(false);
    }
    if (!seen.has('shared') && await peer.page.locator('.shared .face').count()) {
      seen.add('shared');
      await shot(peer.page, 'phone-community');
      await shot(tv.page, 'tv-community');
    }
    await peer.page.locator('.mine .controls .light').click();
    await expect(peer.page.locator('.mine .controls .light')).toBeHidden();
  }
  expect([...seen].sort()).toEqual(['reveal', 'shared']);
  expect(turns).toBeGreaterThanOrEqual(6);
  await Promise.all(peers.map(({ page }) => fits(page)));
  await Promise.all([accessible(tv.page), accessible(host.page), accessible(watcher.page)]);
  await expect(host.page.locator('.ranking li')).toHaveCount(3);
  await shot(tv.page, 'tv-final');
  await shot(host.page, 'phone-final');

  const downloading = host.page.waitForEvent('download');
  await host.page.getByRole('button', { name: 'Download replay' }).click();
  const parts = [];
  for await (const chunk of (await (await downloading).createReadStream())!) parts.push(chunk);
  const replay = JSON.parse(Buffer.concat(parts).toString('utf8')) as Replay;
  expect(replayMatch(replay)).toMatchObject({ phase: 'finished', round: 2 });

  for (const peer of peers) {
    expect(peer.failures).toEqual([]);
    expect(peer.outside).toEqual([]);
    expect(peer.frames.length).toBeGreaterThan(8);
    for (const input of peer.frames) {
      const frame = JSON.parse(input) as ServerMessage;
      if (frame.type === 'error' || !frame.view.match || ['reveal', 'finished'].includes(frame.view.match.phase)) continue;
      const { seatId, match } = frame.view;
      for (const player of match.players) if (seatId === null || player.id === seatId) expect(player.card).toBeNull();
    }
  }
  await host.page.getByRole('button', { name: 'Rematch' }).click();
  await expect(small.page.getByRole('heading', { name: "You're in, Béla" })).toBeVisible();
  await expect(host.page.getByLabel('Rounds', { exact: true })).toHaveText('2');
  for (const { page } of peers) await page.context().close();
});

async function admit(request: APIRequestContext, path: string, data: object): Promise<Admission> {
  const response = await request.post('/api/' + path, { data, headers: { 'CF-Connecting-IP': 'full-table' } });
  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}

test('connects a TV before there is a room, and plays with bots only', async ({ browser, baseURL }) => {
  const tv = await open(browser, baseURL!, 1280, 720);
  const phone = await open(browser, baseURL!, 390, 844);
  await phone.page.goto(await waitingTv(tv.page));
  await expect(phone.page.getByText('Create a room and it opens on the TV.')).toBeVisible();
  await shot(phone.page, 'phone-scanned');
  await phone.page.getByLabel('Your name').fill('Ada');
  await phone.page.locator('form .main').click();
  await readRules(phone.page);
  await expect(phone.page.getByText('The TV is connected.')).toBeVisible();
  await expect(tv.page.getByText('Ada')).toBeVisible();

  for (let bots = 0; bots < 3; bots++) await phone.page.getByRole('button', { name: 'Add a bot' }).click();
  await phone.page.getByRole('button', { name: 'Remove Bot Duke' }).click();
  await expect(tv.page.locator('.tv-names li')).toHaveText(['Ada', 'Bot Pip', 'Bot Moxie']);
  await accessible(phone.page);
  await touchable(phone.page);
  await shot(phone.page, 'lobby-bots');
  await shot(tv.page, 'tv-lobby-bots');
  await phone.page.getByRole('button', { name: 'Start with 3 players' }).click();
  const act = phone.page.locator('.mine .controls .light');
  while (!await tv.page.locator('.tv.reveal').isVisible()) {
    if (await act.isEnabled({ timeout: 100 }).catch(() => false)) await act.click();
    await tv.page.waitForTimeout(100);
  }
  await shot(tv.page, 'tv-bots');
  for (const { page, failures, outside } of [tv, phone]) {
    expect(failures).toEqual([]);
    expect(outside).toEqual([]);
    await page.context().close();
  }
});

test('connects a TV with the camera button, and says so when the camera is blocked', async ({ browser, baseURL }) => {
  const tv = await open(browser, baseURL!, 1280, 720);
  const phone = await open(browser, baseURL!, 390, 844);
  await waitingTv(tv.page);
  // The phone's camera sees what is really on the TV.
  const picture = 'data:image/png;base64,' + (await tv.page.screenshot()).toString('base64');
  await phone.page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const shown = (window as { shown?: string }).shown;
      if (!shown) throw new DOMException('blocked', 'NotAllowedError');
      const image = new Image();
      image.src = shown;
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 });
      setInterval(() => canvas.getContext('2d')!.drawImage(image, 0, 0), 50);
      return canvas.captureStream(20);
    };
  });
  await phone.page.goto('/');
  await phone.page.locator('.options').getByRole('button', { name: 'Create a room' }).click();
  await phone.page.getByLabel('Your name').fill('Ada');
  await phone.page.locator('form .main').click();
  await readRules(phone.page);
  const connect = phone.page.getByRole('button', { name: 'Connect a TV' });
  await connect.click();
  await expect(phone.page.locator('.pair-code')).toBeVisible();
  await shot(phone.page, 'phone-connect-tv');
  await accessible(phone.page);
  await phone.page.getByRole('button', { name: 'Open camera' }).click();
  await expect(phone.page.getByText('The camera did not open.', { exact: false })).toBeVisible();
  await phone.page.keyboard.press('Escape');
  await phone.page.evaluate(value => { (window as { shown?: string }).shown = value; }, picture);
  await connect.click();
  await phone.page.getByRole('button', { name: 'Open camera' }).click();
  await expect(phone.page.getByText('The TV is connected.')).toBeVisible();
  await expect(phone.page.getByRole('dialog')).toBeHidden();
  await expect(tv.page.getByText('Ada')).toBeVisible();
  for (const { page, failures, outside } of [tv, phone]) {
    expect(failures).toEqual([]);
    expect(outside).toEqual([]);
    await page.context().close();
  }
});

test('plays a move chosen before the turn, but not after somebody has raised', async ({ browser, baseURL, request }) => {
  const seats = [await admit(request, 'rooms', { name: 'Ada' })];
  const { room } = seats[0]!;
  for (const name of ['Ben', 'Cleo']) seats.push(await admit(request, 'join', { room, name }));
  const phones = await Promise.all(seats.map(async seat => {
    const peer = await open(browser, baseURL!, 360, 740);
    await peer.page.addInitScript(([key, value]) => { localStorage.setItem(key!, value!); localStorage.setItem('ruckus:rules', '1'); },
      ['ruckus:seat:' + room, JSON.stringify({ room, token: seat.token })]);
    await peer.page.goto('/room/' + room);
    return peer.page;
  }));
  await phones[0]!.locator('.start .main').click();
  await expect(phones[0]!.locator('.table')).toBeVisible();
  await expect(async () => expect(await Promise.all(phones.map(page => page.locator('.table.mine').count()))).toContain(1)).toPass();
  const first = (await Promise.all(phones.map(page => page.locator('.table.mine').count()))).indexOf(1);
  const [now, next, last] = [0, 1, 2].map(step => phones[(first + step) % 3]!) as [Page, Page, Page];
  const pick = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

  // A choice can be taken back, and changed.
  await pick(next, 'Fold').click();
  await expect(next.getByText('Fold plays on your turn. Tap again to undo.')).toBeVisible();
  await pick(next, 'Fold').click();
  await expect(next.getByText('Choose now, and it plays on your turn')).toBeVisible();
  await pick(next, 'Raise by more').click();
  await pick(next, 'Raise by 2').click();
  await pick(last, 'Check').click();
  await expect(pick(last, 'Check')).toHaveAttribute('aria-pressed', 'true');
  await accessible(last);
  await touchable(last);
  await shot(last, 'phone-queued');
  await pick(now, 'Check').click();
  // The raise plays by itself. The check behind it does not.
  await expect(last.getByText('Someone raised, so your check did not play. Choose again.')).toBeVisible();
  await expect(last.getByRole('heading', { name: 'Your turn' })).toBeVisible();
  await expect(pick(last, 'Call 2')).toBeEnabled();
  await accessible(last);
  await shot(last, 'phone-dropped');
  await last.waitForTimeout(1200);
  await expect(last.getByRole('heading', { name: 'Your turn' })).toBeVisible();
  await pick(now, 'Call 2').click();
  await pick(last, 'Call 2').click();
  await expect(now.locator('.story')).toBeVisible();
  for (const page of phones) await page.context().close();
});

test('fits eight players on the smallest phone, a short laptop and the TV', async ({ browser, baseURL, request }) => {
  const seats = [await admit(request, 'rooms', { name: 'Maximilian-Áron' })];
  const { room } = seats[0]!;
  for (const name of ['Bernadett Kovács', 'Csilla', 'Dani', 'Emma', 'Feri', 'Gréta', 'Hugó']) seats.push(await admit(request, 'join', { room, name }));
  const peers: Peer[] = [];
  const session = async (seat: Admission, width: number, height: number) => {
    const peer = await open(browser, baseURL!, width, height);
    await peer.page.addInitScript(([key, value]) => { localStorage.setItem(key!, value!); localStorage.setItem('ruckus:rules', '1'); },
      ['ruckus:' + (seat.role === 'tv' ? 'tv:' : 'seat:') + room, JSON.stringify({ room, token: seat.token })]);
    await peer.page.goto(seat.role === 'tv' ? '/tv?room=' + room : '/room/' + room);
    peers.push(peer);
    return peer.page;
  };
  const host = await session(seats[0]!, 360, 740);
  await host.getByRole('button', { name: 'More: Starting chips' }).click();
  await host.getByRole('button', { name: 'Connect a TV' }).click();
  const pair = await admit(request, 'pair', { code: await host.locator('.pair-code').textContent() });
  await host.keyboard.press('Escape');
  const tv = await session(pair, 1920, 1080);
  await expect(tv.getByText('Hugó')).toBeVisible();
  await shot(tv, 'tv-lobby-eight');
  // Community cards needs the most room.
  await host.getByRole('button', { name: 'Community cards' }).click();
  await host.getByRole('button', { name: 'Start with 8 players' }).click();
  await expect(tv.locator('.tv-seats li')).toHaveCount(8);

  // Whoever starts gets the smallest phone; the one after gets a short laptop.
  const starter = await tv.evaluate(() => [...document.querySelectorAll('.tv-seats li')].findIndex(item => item.classList.contains('active')));
  let actor = starter;
  while (actor < 0) {
    await tv.waitForTimeout(100);
    actor = await tv.evaluate(() => [...document.querySelectorAll('.tv-seats li')].findIndex(item => item.classList.contains('active')));
  }
  const phone = actor === 0 ? host : await session(seats[actor]!, 360, 740);
  await expect(phone.getByRole('heading', { name: 'Your turn' })).toBeVisible();
  await expect(phone.locator('.seats li')).toHaveCount(8);
  for (const name of ['Fold', 'Check', 'Raise by 1']) await expect(phone.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
  // The whole table and the actions fit without scrolling.
  expect(await phone.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
  await fits(phone);
  await accessible(phone);
  await shot(phone, 'phone-eight');
  await shot(tv, 'tv-eight');
  const laptop = await session(seats[(actor + 1) % 8]!, 1280, 600);
  await expect(laptop.locator('.seats li')).toHaveCount(8);
  await phone.getByRole('button', { name: 'Check' }).click();
  for (const name of ['Fold', 'Check', 'Raise by 1']) await expect(laptop.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
  expect(await laptop.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
  // Smaller than in Classic, where it is 30, but never squeezed further.
  await expect(laptop.locator('.seats .stack').first()).toHaveJSProperty('clientHeight', 22);
  await shot(laptop, 'laptop-eight');
  // Nothing on the TV is cut off.
  expect(await tv.evaluate(() => [...document.querySelectorAll('.tv-stage *')].filter(item => {
    const box = item.getBoundingClientRect();
    return box.width > 0 && (box.right > innerWidth + 1 || box.bottom > innerHeight + 1 || box.left < -1 || box.top < -1);
  }).length)).toBe(0);
  for (const { page, failures } of peers) {
    expect(failures).toEqual([]);
    await page.context().close();
  }
});

test('explains the rules in six captioned scenes, still with reduced motion, and in writing', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'How to Play' }).click();
  const dialog = page.getByRole('dialog', { name: 'How to Play' });
  for (let scene = 1; scene <= 6; scene++) {
    await expect(dialog.getByText(scene + ' of 6')).toBeVisible();
    await fits(page);
    await accessible(page);
    await shot(page, 'guide-' + scene);
    if (scene < 6) await dialog.getByRole('button', { name: 'Next' }).click();
  }
  await touchable(page);
  await dialog.getByRole('button', { name: 'Back' }).click();
  await dialog.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(dialog.getByText('6 of 6')).toBeVisible({ timeout: 25_000 });
  await dialog.getByRole('button', { name: 'Pause' }).click();
  const progress = () => dialog.getByRole('progressbar').evaluate((element: HTMLProgressElement) => element.value);
  const paused = await progress();
  await page.waitForTimeout(500);
  expect(await progress()).toBe(paused);
  await dialog.getByRole('button', { name: 'Read' }).click();
  await expect(dialog.getByText('if you fold and your card was a 10', { exact: false })).toBeVisible();
  await accessible(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('explains a wrong room code and reports an unexpected error', async ({ page }) => {
  await page.goto('/?room=zzzzz');
  await expect(page.getByLabel('Room code')).toHaveValue('ZZZZZ');
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Enter a name of 1 to 16 characters.');
  await page.getByLabel('Your name').fill('Ada');
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('No open room has that code. Check it with the host.');
  await page.evaluate(() => setTimeout(() => { throw new Error('test'); }));
  await expect(page.getByRole('alert').filter({ hasText: '(INTERNAL)' })).toBeVisible();
});
