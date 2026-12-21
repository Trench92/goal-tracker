// Browser tests. They need Playwright (npm install playwright) and are skipped without it.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), http = require('http'), os = require('os');
let playwright; try { playwright = require('playwright'); } catch { /* skipped below */ }
const ROOT = path.join(__dirname, '..'), TYPES = { html: 'text/html', js: 'text/javascript', png: 'image/png', webmanifest: 'application/manifest+json' };
const SHOTS = process.env.SHOTS; // optional folder for screenshots

test('the app in a phone-sized browser', { skip: !playwright && 'Playwright is not installed' }, async t => {
  let title = 'Goal Tracker'; // changed later to imitate a new deploy
  // Served from a sub-folder, as GitHub Pages does.
  const server = http.createServer((req, res) => {
    const name = req.url.split('?')[0].replace('/goal-tracker/', '') || 'index.html', file = path.join(ROOT, name);
    if (!req.url.startsWith('/goal-tracker/') || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[name.split('.').pop()] || 'text/plain' }); res.end(name === 'index.html' ? fs.readFileSync(file, 'utf8').replace('<title>Goal Tracker', `<title>${title}`) : fs.readFileSync(file));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/goal-tracker/`;
  const browser = await playwright.chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/London', locale: 'en-GB', acceptDownloads: true, deviceScaleFactor: SHOTS ? 2 : 1, reducedMotion: SHOTS ? 'reduce' : null });
  const page = await context.newPage(), problems = [], requests = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', e => problems.push(e.message));
  page.on('console', m => m.type() === 'error' && problems.push(m.text()));
  page.on('request', r => requests.push(r.url()));
  const at = iso => page.clock.setFixedTime(new Date(iso));
  const tab = name => page.locator('nav').getByRole('button', { name }).click();
  const card = name => page.locator('section.card', { hasText: name });
  const stored = () => page.evaluate(() => localStorage.getItem('goal-tracker'));
  const shot = async name => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); };
  async function add(name, type, end, fill) {
    await tab('Settings'); await page.getByRole('button', { name: 'Add a goal' }).click();
    await page.locator('[name=name]').fill(name); await page.locator(`input[value=${type}]`).check();
    await page.getByLabel('End date').fill(end); await fill(); await page.getByRole('button', { name: 'Save goal' }).click();
  }
  const usable = async where => {
    const small = await page.$$eval('button, input:not([type=radio]), select, .tile, .seven label', els => els.filter(e => e.offsetParent && (e.offsetHeight < 44 || e.offsetWidth < 44)).map(e => e.outerHTML.slice(0, 90)));
    assert.deepEqual(small, [], `${where}: tap targets`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, `${where}: no sideways scroll`);
  };
  let failed = false; // each step builds on the last, so stop at the first failure
  const step = (name, fn) => t.test(name, { skip: failed && 'an earlier step failed' }, async () => { try { await fn(); } catch (e) { failed = true; throw e; } });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'goals-')), 'backup.json');

  try {
    await step('first use shows an empty state, then adds goals', async () => {
      await at('2026-03-25T09:00:00Z'); await page.goto(url);
      await shot('empty');
      await page.getByRole('button', { name: 'Add your first goal' }).click();
      await page.getByRole('button', { name: 'Save goal' }).click();
      assert.match(await page.locator('form').innerText(), /Enter a name[\s\S]*Choose how you will measure/);
      await page.locator('[name=name]').fill('Study <b>maths</b>'); await page.locator('input[value=total]').check();
      assert.equal(await page.locator('form').getByText(/Enter a name|Choose how/).count(), 0, 'errors clear once fixed');
      await shot('form'); await usable('form');
      await page.locator('[name=target]:visible').fill('60'); await page.locator('[name=unit]:visible').fill('hours');
      await page.getByLabel('End date').fill('2026-06-30'); await page.getByText('Tue 30/06/2026').waitFor(); await page.getByRole('button', { name: 'Save goal' }).click();
      await card('Study <b>maths</b>').waitFor();
      await add('Weight', 'level', '2026-06-30', async () => { await page.locator('[name=startValue]').fill('90'); await page.locator('[name=target]:visible').fill('80'); await page.locator('[name=unit]:visible').fill('kg'); });
      await add('Walk', 'habit', '2026-06-30', () => page.locator('[name=daysPerWeek][value="4"]').check());
      await tab('Settings');
      assert.equal(await page.getByRole('button', { name: 'Add a goal' }).isDisabled(), true);
      await usable('settings'); await shot('settings');
    });
    await step('Today logs numbers and habits, and keeps other typing', async () => {
      await tab('Today');
      await card('Weight').getByRole('spinbutton').fill('88.5');
      await card('Study').getByRole('spinbutton').fill('2'); await card('Study').getByRole('button', { name: 'Save' }).click();
      await card('Study').getByText('2 hours', { exact: true }).waitFor();
      assert.equal(await card('Weight').getByRole('spinbutton').inputValue(), '88.5');
      await usable('today, part logged'); await shot('typing');
      await card('Weight').getByRole('button', { name: 'Save' }).click(); await card('Weight').getByText('88.5 kg', { exact: true }).waitFor();
      await card('Walk').getByRole('button', { name: 'Done', exact: true }).click(); await card('Walk').getByText('Tap again to clear').waitFor();
      assert.match(await page.locator('#trial').innerText(), /Logged 1 of first 14 days/);
      await page.getByText('All logged').waitFor();
      await usable('today'); await shot('today');
      await card('Study').getByRole('button', { name: 'Change' }).click(); await card('Study').getByRole('spinbutton').fill('4'); await shot('change');
      await card('Study').getByRole('button', { name: 'Remove entry' }).click(); await page.getByText('1 to log').waitFor();
      await card('Study').getByRole('button', { name: 'Save' }).click(); await card('Study').getByText('Enter a number.').waitFor();
      await card('Study').getByRole('spinbutton').fill('2'); await page.keyboard.press('Enter'); await card('Study').getByText('2 hours', { exact: true }).waitFor();
    });
    await step('backfills and corrects past days across the clock change', async () => {
      await at('2026-03-29T23:30:00Z'); await page.reload(); // 00:30 BST on Monday 30 March
      await page.getByText('30/03/2026 ·').waitFor();
      await page.getByRole('button', { name: /^Sun 29\/03\/2026/ }).click();
      await card('Study').getByRole('spinbutton').fill('3'); await card('Study').getByRole('button', { name: 'Save' }).click();
      await card('Study').getByText('3 hours', { exact: true }).waitFor();
      await shot('backfill');
      assert.match(await page.locator('#trial').innerText(), /Logged 1 of/);
      await page.getByRole('button', { name: /^Mon 23\/03\/2026/ }).click();
      await card('Study').getByText('Starts 25/03/2026').waitFor();
      assert.deepEqual(JSON.parse(await stored()).entries.filter(e => e.value === 3).map(e => [e.date, e.loggedOn]), [['2026-03-29', '2026-03-30']]);
    });
    await step('habit progress lists this week and earlier weeks', async () => {
      await tab('Progress'); await shot('habit');
      assert.match(await card('Walk').innerText(), /0 of 4 days this week[\s\S]*23\/03\/2026\s*1 of 4/);
      assert.equal(await card('Walk').locator('li:not(.head)').count(), 2, 'weeks before the goal started are not listed');
    });
    await step('data survives a reload', async () => {
      const before = await stored(); await page.reload(); await card('Walk').waitFor();
      assert.equal(await stored(), before);
    });
    await step('milestone: complete, undo, archive and progress', async () => {
      await tab('Settings'); await page.getByRole('button', { name: 'Edit Walk' }).click(); await page.getByRole('button', { name: 'Archive' }).click(); await page.getByRole('button', { name: 'Restore Walk' }).waitFor();
      await add('Pass exam', 'milestone', '2026-06-30', async () => {
        await page.getByLabel('Step name').fill('Book it'); await page.getByLabel(/Due date/).fill('2026-04-02');
        await page.getByRole('button', { name: 'Add a step' }).click(); await page.getByLabel('Step name').nth(1).fill('Sit it');
        await usable('milestone form'); await shot('form-steps');
      });
      const c = card('Pass exam');
      await c.getByRole('button', { name: /^Complete step/ }).click(); await c.getByRole('button', { name: 'Complete step: Sit it' }).waitFor();
      await c.getByRole('button', { name: 'Undo Book it' }).click(); await c.getByRole('button', { name: 'Complete step: Book it' }).waitFor();
      await c.getByRole('button', { name: /^Complete step/ }).click(); await c.getByText('Book it, 30/03/2026').waitFor();
      await tab('Progress'); await card('Pass exam').getByText('Completed 30/03/2026').waitFor();
      assert.equal(await page.locator('svg.chart').count(), 2);
      assert.match(await card('Weight').innerText(), /88\.5 kg[\s\S]*80 kg[\s\S]*Complete\s*15%/);
      await usable('progress'); await shot('progress');
    });
    await step('editing keeps the ID and entries; dates that exclude entries are refused', async () => {
      await tab('Settings'); await page.getByRole('button', { name: /^Edit Study/ }).click();
      await page.getByLabel('Start date').fill('2026-03-28'); await page.getByRole('button', { name: 'Save goal' }).click();
      await page.getByText(/outside its start and end dates/).waitFor();
      await page.getByLabel('Start date').fill('2026-03-25'); await page.locator('[name=target]:visible').fill('50'); await page.getByRole('button', { name: 'Save goal' }).click();
      await page.getByRole('button', { name: /^Edit Study/ }).waitFor();
      const s = JSON.parse(await stored()); assert.equal(s.goals[0].target, 50); assert.equal(s.entries.length, 4);
    });
    let exported;
    await step('export then import restores everything exactly, after a summary', async () => {
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export to JSON' }).click()]);
      assert.equal(download.suggestedFilename(), 'goal-tracker-backup-2026-03-30.json');
      await download.saveAs(file); await page.getByText(/^Exported\./).waitFor();
      exported = await stored();
      assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), JSON.parse(exported));
      const del = async answer => { await page.getByRole('button', { name: 'Edit Weight' }).click(); await page.getByRole('button', { name: 'Delete' }).click(); await shot('delete'); await page.locator('dialog').getByRole('button', { name: answer }).click(); };
      await del('Cancel'); assert.equal(await stored(), exported, 'cancelling a delete changes nothing'); await shot('edit'); await page.getByRole('button', { name: 'Cancel' }).click();
      await del('Delete goal'); await page.getByText('Goal deleted').waitFor();
      const reduced = await stored(); assert.notEqual(reduced, exported);
      await page.locator('#file').setInputFiles(file);
      await page.locator('dialog').getByText('3 active goals, 1 archived, 4 entries').waitFor(); await shot('import');
      assert.equal(await stored(), reduced, 'nothing changes before confirming');
      await page.getByRole('button', { name: 'Replace my data' }).click(); await page.getByText('Import complete').waitFor();
      assert.equal(await stored(), exported);
    });
    await step('a bad import changes nothing', async () => {
      const broken = JSON.parse(exported); broken.entries[0].date = 'nope';
      for (const text of ['not json', '{"a":1}', JSON.stringify(broken)]) {
        await page.locator('#file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(text) });
        await page.getByText('Import failed. Nothing was changed.').waitFor();
        assert.equal(await page.locator('dialog[open]').count(), 0);
        assert.equal(await stored(), exported); await tab('Settings');
      }
    });
    await step('a storage failure is shown and the typed number is kept', async () => {
      await tab('Today');
      await page.evaluate(() => { window.realSet = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
      await card('Weight').getByRole('spinbutton').fill('87'); await card('Weight').getByRole('button', { name: 'Save' }).click();
      await page.getByText(/Not saved\. Nothing was changed/).waitFor(); await shot('error');
      assert.equal(await card('Weight').getByRole('spinbutton').inputValue(), '87'); assert.equal(await stored(), exported);
      await page.evaluate(() => { Storage.prototype.setItem = window.realSet; });
      await card('Weight').getByRole('button', { name: 'Save' }).click(); await card('Weight').getByText('87 kg', { exact: true }).waitFor();
      assert.equal(await page.locator('#error').innerText(), '');
    });
    await step('damaged data is reported, left alone, and can be exported or replaced', async () => {
      await page.evaluate(() => localStorage.setItem('goal-tracker', '{damaged')); await page.reload();
      await page.getByText(/Your saved data could not be opened/).waitFor(); assert.equal(await stored(), '{damaged');
      await tab('Settings');
      const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export to JSON' }).click()]);
      assert.equal(fs.readFileSync(await d.path(), 'utf8'), '{damaged');
      await page.locator('#file').setInputFiles(file); await page.getByRole('button', { name: 'Replace my data' }).click();
      await page.getByText('Import complete').waitFor(); assert.equal(await stored(), exported);
    });
    await step('backup reminder appears more than 14 days after the last export', async () => {
      await at('2026-04-13T09:00:00Z'); await page.reload(); await card('Study').waitFor(); assert.equal(await page.locator('#reminder').count(), 0);
      await at('2026-04-14T09:00:00Z'); await page.reload(); await page.locator('#reminder').waitFor();
      await tab('Progress'); await card('Pass exam').waitFor();
    });
    await step('dark mode and desktop', async () => {
      await page.emulateMedia({ colorScheme: 'dark' }); await shot('dark-progress'); await tab('Today'); await shot('dark-today');
      await page.setViewportSize({ width: 1280, height: 800 }); await shot('desktop');
      assert.ok((await card('Study').boundingBox()).width <= 640); 
      for (const width of [360, 320]) {
        await page.setViewportSize({ width, height: 700 });
        for (const name of ['Settings', 'Progress', 'Today']) { await tab(name); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= width, `${name} fits at ${width}px`); }
      }
      await shot('narrow'); await page.setViewportSize({ width: 390, height: 844 });
    });
    await step('a new deploy appears on the second open', async () => {
      await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
      await page.reload(); title = 'New version'; await page.reload(); assert.equal(await page.title(), 'Goal Tracker');
      await page.waitForFunction(async () => (await (await caches.match(location.href)).text()).includes('<title>New version'));
      await page.reload(); assert.equal(await page.title(), 'New version'); await card('Study').waitFor();
    });
    await step('works offline after the first load, and can still save', async () => {
      await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
      server.closeAllConnections(); await new Promise(r => server.close(r)); // the network is really gone
      problems.length = 0;
      for (const u of [url, url + 'index.html']) { await page.goto(u); await card('Study').waitFor(); }
      await card('Study').getByRole('spinbutton').fill('1.5'); await card('Study').getByRole('button', { name: 'Save' }).click();
      await card('Study').getByText('1.5 hours', { exact: true }).waitFor();
      await page.reload(); await card('Study').getByText('1.5 hours', { exact: true }).waitFor();
    });
    assert.deepEqual(problems.filter(p => !/ERR_CONNECTION_REFUSED/.test(p)), [], 'no errors in the console');
    assert.deepEqual(requests.filter(r => !r.startsWith(url) && !r.startsWith('blob:')), [], 'no external requests');
  } finally { await browser.close(); server.close(); }
});
