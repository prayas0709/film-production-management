const test = require('node:test'), assert = require('node:assert');
const { open } = require('../src/db'); const p = require('../src/production'); const { seed } = require('../src/seed'); const { createServer } = require('../src/server');
function fresh() {
  const db = open(); const i = (s, ...a) => db.prepare(s).run(...a).lastInsertRowid;
  const actor = i("INSERT INTO people(name,role,kind,day_rate_paise) VALUES ('Asha','Lead','cast',1000000)");
  const crew = i("INSERT INTO people(name,role,kind,day_rate_paise) VALUES ('Raj','DoP','crew',500000)");
  const l1 = i("INSERT INTO locations(name,cost_per_day_paise) VALUES ('Cafe',200000)"), l2 = i("INSERT INTO locations(name,cost_per_day_paise) VALUES ('Beach',100000)");
  i("INSERT INTO budget_lines(department,budget_paise) VALUES ('Cast',2000000),('Crew',100000),('Locations',500000)");
  const d = p.addShootDay(db, { date: '2026-12-20' });
  return { db, actor, crew, l1, l2, d };
}
test('schedules scenes within the hour limit; rejects overflow', () => {
  const { db, l1, d } = fresh();
  const a = p.addScene(db, { number: '1', heading: 'A', locationId: l1, estHours: 6 }), b = p.addScene(db, { number: '2', heading: 'B', locationId: l1, estHours: 5 });
  p.scheduleScene(db, a, d);
  assert.throws(() => p.scheduleScene(db, b, d), /Not enough time/);
});
test('one location per day', () => {
  const { db, l1, l2, d } = fresh();
  p.scheduleScene(db, p.addScene(db, { number: '1', heading: 'A', locationId: l1, estHours: 2 }), d);
  assert.throws(() => p.scheduleScene(db, p.addScene(db, { number: '2', heading: 'B', locationId: l2, estHours: 2 }), d), /different location/);
});
test('unavailable cast blocks scheduling and crew calls', () => {
  const { db, actor, crew, l1, d } = fresh();
  p.setUnavailable(db, actor, '2026-12-20'); p.setUnavailable(db, crew, '2026-12-20');
  const s = p.addScene(db, { number: '1', heading: 'A', locationId: l1, estHours: 2, castIds: [actor] });
  assert.throws(() => p.scheduleScene(db, s, d), /unavailable/);
  assert.throws(() => p.callCrew(db, d, crew), /unavailable/);
});
test('marking unavailable after scheduling reports the conflict', () => {
  const { db, actor, l1, d } = fresh();
  p.scheduleScene(db, p.addScene(db, { number: '1', heading: 'A', locationId: l1, estHours: 2, castIds: [actor] }), d);
  const c = p.setUnavailable(db, actor, '2026-12-20');
  assert.equal(c.length, 1); assert.equal(c[0].name, 'Asha'); assert.equal(p.overview(db).conflicts.length, 1);
});
test('day cost = cast + crew + location', () => {
  const { db, actor, crew, l1, d } = fresh();
  p.scheduleScene(db, p.addScene(db, { number: '1', heading: 'A', locationId: l1, estHours: 2, castIds: [actor] }), d); p.callCrew(db, d, crew);
  const day = p.schedule(db)[0];
  assert.equal(day.cost, 10000 + 5000 + 2000);
});
test('budget forecast adds committed days to spend and flags overruns', () => {
  const { db, actor, crew, l1, d } = fresh();
  p.scheduleScene(db, p.addScene(db, { number: '1', heading: 'A', locationId: l1, estHours: 2, castIds: [actor] }), d); p.callCrew(db, d, crew);
  p.addExpense(db, { date: '2026-12-01', department: 'Crew', amount: 500, note: 'x' });
  const b = Object.fromEntries(p.budget(db).map(x => [x.department, x]));
  assert.equal(b.Cast.committed, 10000); assert.equal(b.Cast.status, 'ok');
  assert.equal(b.Crew.forecast, 5500); assert.equal(b.Crew.status, 'over');
});
test('mark shot needs a scheduled scene; shot scenes cannot be rescheduled', () => {
  const { db, l1, d } = fresh();
  const s = p.addScene(db, { number: '1', heading: 'A', locationId: l1, estHours: 2 });
  assert.throws(() => p.markShot(db, s), /Schedule/);
  p.scheduleScene(db, s, d); p.markShot(db, s);
  assert.throws(() => p.scheduleScene(db, s, d), /already shot/);
});
test('validation: duplicate day, bad date, duplicate scene, bad expense', () => {
  const { db, l1 } = fresh();
  assert.throws(() => p.addShootDay(db, { date: '2026-12-20' }), /already exists/);
  assert.throws(() => p.addShootDay(db, { date: '2026-13-40' }), /real date/);
  p.addScene(db, { number: '1', heading: 'A', locationId: l1, estHours: 1 });
  assert.throws(() => p.addScene(db, { number: '1', heading: 'A', locationId: l1, estHours: 1 }), /already exists/);
  assert.throws(() => p.addExpense(db, { date: '2026-12-01', department: 'Nope', amount: 5 }), /Unknown/);
});
test('seed + HTTP: overview, 409 on clash, board served', async () => {
  const db = open(); seed(db); const srv = createServer(db).listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const o = await (await fetch(base + '/api/overview')).json(); assert.equal(o.scenes.total, 8); assert.equal(o.conflicts.length, 0);
    const r = await fetch(base + '/api/schedule', { method: 'POST', body: JSON.stringify({ sceneId: 7, dayId: 1 }) }); assert.equal(r.status, 409);
    assert.match(await (await fetch(base + '/')).text(), /Clapboard/);
  } finally { srv.close(); }
});
