// Unit tests for the logic block in index.html. No dependencies: node --test tests/core.test.js
process.env.TZ = 'Europe/London';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const C = vm.runInThisContext(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';Core');
const NOW = '2026-03-02T09:00:00.000Z';

// 2026-03-02 is a Monday. Defaults give a 100-day goal, so day N is N% elapsed.
const START = '2026-03-02', END = C.addDays(START, 99);
function make(input, addedOn = START) {
  const s = C.emptyState();
  C.saveGoal(s, { name: 'G', unit: '', startDate: START, endDate: END, ...input }, addedOn, NOW);
  return s;
}
const goal = s => s.goals[0];
const log = (s, date, value, today = date) => C.saveEntry(s, goal(s).id, date, value, today, NOW);
const status = (s, today) => C.status(s, goal(s), today);
const total = (target = 100) => make({ type: 'total', target });
const level = (startValue, target) => make({ type: 'level', startValue, target });
const habit = (daysPerWeek, dates = {}) => make({ type: 'habit', daysPerWeek, ...dates });
const steps = (...list) => make({ type: 'milestone', steps: list.map(([name, dueDate = null]) => ({ name, dueDate })) });
const day = n => C.addDays(START, n - 1); // day 1 is the start date

test('total: entries add up, and passing the target is Done', () => {
  const s = total(60);
  assert.equal(C.progress(s, goal(s)), 0);
  log(s, day(1), 20); log(s, day(2), 25);
  assert.equal(C.progress(s, goal(s)), 0.75);
  log(s, day(3), 20);
  assert.equal(status(s, day(3)), 'Done');
});
test('total: ten lots of 0.1 make 1 despite floating point', () => {
  const s = total(1);
  for (let i = 1; i <= 10; i++) log(s, day(i), 0.1);
  assert.equal(status(s, day(10)), 'Done');
});
test('total: target must be above zero', () => {
  for (const target of [0, -5, NaN]) assert.match(C.goalErrors({ ...goal(total()), target }).join(), /above zero/);
});
test('one entry per goal per day: saving again replaces it, keeping its ID', () => {
  const s = total();
  log(s, day(1), 5); const { id } = s.entries[0]; log(s, day(1), 8);
  assert.equal(s.entries.length, 1); assert.equal(s.entries[0].value, 8); assert.equal(s.entries[0].id, id);
  log(s, day(1), null); assert.equal(s.entries.length, 0);
});

test('level: increasing, using the latest reading by date rather than by order saved', () => {
  const s = level(20, 50);
  assert.equal(C.progress(s, goal(s)), 0);
  log(s, day(5), 35); log(s, day(3), 26, day(5));
  assert.equal(C.progress(s, goal(s)), 0.5);
});
test('level: decreasing target', () => {
  const s = level(90, 80);
  log(s, day(1), 85); assert.equal(C.progress(s, goal(s)), 0.5);
  log(s, day(2), 92); assert.equal(C.progress(s, goal(s)), -0.2);
  log(s, day(3), 80); assert.equal(status(s, day(3)), 'Done');
  log(s, day(4), 79); assert.equal(status(s, day(4)), 'Done');
});
test('level: target equal to start is rejected', () => {
  const s = level(10, 20);
  assert.match(C.goalErrors({ ...goal(s), target: 10 }).join(), /different/);
});

test('status boundaries: exactly 5 points either side is On pace', () => {
  for (const [value, expected] of [[55, 'On pace'], [55.01, 'Ahead'], [45, 'On pace'], [44.99, 'Behind'], [99.99, 'Ahead'], [100, 'Done']]) {
    const s = total(); log(s, day(50), value);
    assert.equal(status(s, day(50)), expected, `total ${value}`);
    const l = level(200, 100); log(l, day(50), 200 - value);
    assert.equal(status(l, day(50)), expected, `level ${value}`);
  }
});
test('time elapsed is inclusive and clamped', () => {
  const g = goal(total());
  assert.deepEqual([day(0), day(1), day(50), day(100), day(130)].map(d => C.elapsed(g, d)), [0, 0.01, 0.5, 1, 1]);
});
test('expected value follows time elapsed, up or down', () => {
  assert.equal(C.expected(goal(total(60)), day(50)), 30);
  assert.equal(C.expected(goal(level(90, 80)), day(50)), 85);
  assert.equal(C.expected(goal(level(90, 80)), day(200)), 80);
});
test('every type is Not started before its start date', () => {
  for (const s of [total(), level(1, 2), habit(3), steps(['a', '2026-01-01'])]) assert.equal(status(s, day(0)), 'Not started');
});

test('habit: Done, On pace and Behind through a week', () => {
  const s = habit(3);
  assert.equal(status(s, '2026-03-06'), 'On pace', 'Friday, none done, 3 days left counting today');
  assert.equal(status(s, '2026-03-07'), 'Behind', 'Saturday, only 2 days left');
  log(s, '2026-03-02', 1); log(s, '2026-03-03', 1);
  assert.equal(status(s, '2026-03-08'), 'On pace', 'Sunday not logged yet, still possible');
  log(s, '2026-03-08', 0);
  assert.equal(status(s, '2026-03-08'), 'Behind', 'Sunday logged as not done');
  log(s, '2026-03-08', 1);
  assert.equal(status(s, '2026-03-08'), 'Done');
});
test('habit: weeks run Monday to Sunday', () => {
  assert.equal(C.weekStart('2026-03-08'), '2026-03-02');
  assert.equal(C.weekStart('2026-03-09'), '2026-03-09');
  assert.equal(C.weekStart('2027-01-01'), '2026-12-28', 'across a year end');
  const s = habit(1);
  log(s, '2026-03-08', 1);
  assert.equal(status(s, '2026-03-08'), 'Done'); assert.equal(status(s, '2026-03-09'), 'On pace');
  assert.deepEqual(C.habitWeek(s, goal(s), '2026-03-02'), { logged: 1, done: 1 });
  assert.deepEqual(C.habitWeek(s, goal(s), '2026-03-09'), { logged: 0, done: 0 });
});
test('habit: the end date limits the days left, and the final week is judged afterwards', () => {
  const s = habit(2, { endDate: '2026-03-11' }); // a Wednesday
  assert.equal(status(s, '2026-03-10'), 'On pace');
  assert.equal(status(s, '2026-03-11'), 'Behind');
  log(s, '2026-03-10', 1); log(s, '2026-03-11', 1);
  assert.equal(status(s, '2026-04-20'), 'Done');
});

test('milestone: overdue, undated, completed and undone steps', () => {
  const s = steps(['Book', '2026-03-10'], ['Revise'], ['Sit', '2026-05-01']);
  const [book, revise, sit] = goal(s).steps, set = (st, d) => C.setStep(s, goal(s).id, st.id, d, NOW);
  assert.equal(status(s, '2026-03-10'), 'On pace', 'due today is not overdue');
  assert.equal(status(s, '2026-03-11'), 'Behind');
  set(book, '2026-03-11');
  assert.equal(status(s, '2026-03-11'), 'On pace', 'undated step is never overdue');
  assert.equal(goal(s).steps[0].completedDate, '2026-03-11');
  assert.equal(C.progress(s, goal(s)), 1 / 3);
  set(book, '2026-03-12');
  assert.equal(goal(s).steps[0].completedDate, '2026-03-11', 'a double tap keeps the first date');
  set(book, null);
  assert.equal(goal(s).steps[0].completedDate, null);
  assert.equal(status(s, '2026-03-11'), 'Behind', 'undone step is overdue again');
  [book, revise, sit].forEach(st => set(st, '2026-04-01'));
  assert.equal(status(s, '2026-12-01'), 'Done', 'stays done after the end date');
});
test('milestone: Behind once the end date passes, even when undated', () => {
  const s = steps(['a']);
  assert.equal(status(s, END), 'On pace'); assert.equal(status(s, C.addDays(END, 1)), 'Behind');
});
test('milestone: 1 to 10 named steps', () => {
  const g = goal(steps(['a'])), st = g.steps[0];
  assert.equal(C.goalErrors({ ...g, steps: [] }).length, 1);
  assert.equal(C.goalErrors({ ...g, steps: Array(10).fill(st) }).length, 0);
  assert.equal(C.goalErrors({ ...g, steps: Array(11).fill(st) }).length, 1);
  assert.equal(C.goalErrors({ ...g, steps: [{ ...st, name: ' ' }] }).length, 1);
});
test('milestone: editing keeps step IDs and completed dates', () => {
  const s = steps(['a'], ['b']), before = structuredClone(goal(s));
  C.setStep(s, before.id, before.steps[0].id, day(2), NOW);
  C.saveGoal(s, { ...before, steps: [{ ...before.steps[0], name: 'renamed' }, { name: 'new', dueDate: null }] }, day(3), NOW);
  assert.equal(goal(s).steps[0].id, before.steps[0].id); assert.equal(goal(s).steps[0].completedDate, day(2));
  assert.notEqual(goal(s).steps[1].id, before.steps[1].id);
});

test('clock changes: local dates and day counts are right around both UK changes', () => {
  // Clocks go forward 29/03/2026 and back 25/10/2026.
  assert.equal(new Date(2026, 5, 1).getTimezoneOffset(), -60, 'tests are running in UK time');
  assert.equal(C.localDate(new Date('2026-03-28T23:59:59Z')), '2026-03-28');
  assert.equal(C.localDate(new Date('2026-03-29T00:30:00Z')), '2026-03-29');
  assert.equal(C.localDate(new Date('2026-03-29T23:30:00Z')), '2026-03-30', '00:30 BST is the next local day');
  assert.equal(C.localDate(new Date('2026-10-24T23:30:00Z')), '2026-10-25');
  assert.equal(C.localDate(new Date('2026-10-25T23:30:00Z')), '2026-10-25', 'the 25-hour day');
  for (const d of ['2026-03-28', '2026-03-29', '2026-10-24', '2026-10-25']) {
    const next = C.addDays(d, 1);
    assert.equal(C.daysBetween(d, next), 1); assert.equal(C.addDays(next, -1), d);
  }
  assert.equal(C.weekStart('2026-03-29'), '2026-03-23'); assert.equal(C.weekStart('2026-10-25'), '2026-10-19');
  assert.equal(C.elapsed({ startDate: '2026-03-28', endDate: '2026-03-31' }, '2026-03-29'), 0.5);
  assert.equal(C.elapsed({ startDate: '2026-10-24', endDate: '2026-10-27' }, '2026-10-25'), 0.5);
});
test('dates that do not exist are rejected', () => {
  for (const d of ['2026-02-29', '2026-13-01', '2026-3-1', '01/03/2026', '', null]) assert.equal(C.isDate(d), false, String(d));
  assert.equal(C.isDate('2028-02-29'), true);
});

test('backfill: today and the past 7 days only, inside the goal dates', () => {
  const s = total(), t = day(20);
  log(s, day(13), 1, t);
  assert.throws(() => log(s, day(12), 1, t), /past 7 days/);
  assert.throws(() => log(s, day(21), 1, t), /past 7 days/);
  assert.throws(() => log(s, day(0), 1, day(2)), /Starts/);
  assert.throws(() => log(s, C.addDays(END, 1), 1), /Ended/);
});
test('trial counter: same-day entries and steps count once a day, backfills do not', () => {
  const s = total(), g = goal(s).id;
  C.saveGoal(s, { name: 'M', type: 'milestone', startDate: START, endDate: END, steps: [{ name: 'a', dueDate: null }, { name: 'b', dueDate: null }] }, START, NOW);
  const m = s.goals[1];
  log(s, day(1), 1); C.setStep(s, m.id, m.steps[0].id, day(1), NOW);
  assert.equal(C.trialCount(s), 1);
  log(s, day(2), 1, day(3)); assert.equal(C.trialCount(s), 1, 'backfill');
  log(s, day(1), 9, day(3)); assert.equal(C.trialCount(s), 1, 'later correction keeps the original day');
  C.setStep(s, m.id, m.steps[1].id, day(4), NOW); assert.equal(C.trialCount(s), 2);
  C.setStep(s, m.id, m.steps[1].id, null, NOW); assert.equal(C.trialCount(s), 1, 'undone');
  log(s, day(14), 1); assert.equal(C.trialCount(s), 2);
  log(s, day(15), 1); assert.equal(C.trialCount(s), 2, 'day 15 is outside the trial');
  C.deleteGoal(s, g); assert.equal(C.trialCount(s), 2, 'deleting a goal keeps the days logged');
});
test('at most 3 active goals, including when restoring', () => {
  const s = total(), add = () => C.saveGoal(s, { name: 'x', type: 'habit', daysPerWeek: 1, startDate: START, endDate: END }, START, NOW);
  add(); add(); assert.throws(add, /at most 3/);
  C.setArchived(s, goal(s).id, true, NOW); add();
  assert.throws(() => C.setArchived(s, goal(s).id, false, NOW), /at most 3/);
});
test('export reminder', () => {
  const s = total();
  assert.equal(C.exportDue(C.emptyState(), day(99)), false);
  assert.equal(C.exportDue(s, day(14)), false); assert.equal(C.exportDue(s, day(15)), true, '14 days after first use');
  s.lastExportAt = '2026-03-20T10:00:00.000Z';
  assert.equal(C.exportDue(s, '2026-04-03'), false, 'exactly 14 days'); assert.equal(C.exportDue(s, '2026-04-04'), true);
});

// ---- Storage and imports
const fakeStorage = () => { const m = new Map(); return { m, getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, v) }; };
function full() {
  const s = level(90, 80); log(s, day(1), 88.5);
  C.saveGoal(s, { name: 'M <b>', type: 'milestone', startDate: START, endDate: END, steps: [{ name: 'a', dueDate: day(9) }] }, START, NOW);
  C.setStep(s, s.goals[1].id, s.goals[1].steps[0].id, day(2), NOW);
  return s;
}
test('storage and JSON round trip restore everything exactly', async () => {
  const s = full(), store = C.createStorage(() => b), b = fakeStorage();
  assert.deepEqual(await store.load(), C.emptyState());
  await store.save(s);
  assert.deepEqual(await store.load(), s);
  assert.deepEqual(C.parseState(JSON.stringify(s, null, 2)), s);
});
test('bad imports are rejected with a reason', () => {
  const bad = (change, why) => { const s = full(); change(s); assert.throws(() => C.parseState(JSON.stringify(s)), e => why.test(e.details.join())); };
  assert.throws(() => C.parseState('{oops'), /valid JSON/);
  for (const t of ['null', '[]', '{}', '"x"', '3']) assert.throws(() => C.parseState(t), e => /not a Goal Tracker/.test(e.details[0]));
  bad(s => { s.schemaVersion = 2; }, /version 2/);
  bad(s => { delete s.entries; }, /missing/);
  bad(s => { s.goals[0] = null; }, /Goal 1 is invalid/);
  bad(s => { s.goals[0].type = 'other'; }, /measure/);
  bad(s => { s.goals[0].target = '80'; }, /target/i);
  bad(s => { s.goals[0].endDate = '2026-02-30'; }, /end date/);
  bad(s => { s.goals[1].id = s.goals[0].id; }, /duplicate/);
  bad(s => { delete s.goals[1].steps[0].completedDate; }, /completed date/);
  bad(s => { s.goals[1].steps = 'x'; }, /steps/);
  bad(s => { s.entries[0].goalId = 'gone'; }, /does not belong/);
  bad(s => { s.entries[0].value = null; }, /value/);
  bad(s => { s.entries[0].updatedAt = 'yesterday'; }, /updated time/);
  bad(s => { s.entries[0].date = '2020-01-01'; }, /outside/);
  bad(s => { s.entries.push({ ...s.entries[0], id: 'other' }); }, /two entries/);
  bad(s => { for (let i = 0; i < 2; i++) s.goals.push({ ...s.goals[0], id: 'g' + i }); }, /more than 3/);
});
test('a refused or failed save leaves the stored data alone and says so', async () => {
  const b = fakeStorage(), store = C.createStorage(() => b), s = full();
  await store.save(s); const before = b.m.get('goal-tracker');
  await assert.rejects(store.save({ ...s, goals: [{}] }));
  b.setItem = () => { throw Object.assign(new Error(), { name: 'QuotaExceededError' }); };
  await assert.rejects(store.save(s), /blocked or full \(QuotaExceededError\)/);
  b.setItem = () => {};
  await assert.rejects(store.save({ ...s, lastExportAt: NOW }), /did not save correctly/);
  assert.equal(b.m.get('goal-tracker'), before);
  await assert.rejects(C.createStorage(() => { throw new Error('denied'); }).load(), /blocked/);
});
test('goal dates cannot be edited to exclude existing entries', () => {
  const s = total(); log(s, day(1), 5);
  C.saveGoal(s, { ...goal(s), startDate: day(2) }, day(3), NOW);
  assert.match(C.stateErrors(s).join(), /outside its start and end dates/);
});
