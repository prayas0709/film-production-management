// Scheduling rules enforced when a scene is placed on a shoot day:
//  1. the day must have enough hours left,
//  2. every scene on a day shares one location (no company moves),
//  3. no cast member in the scene is marked unavailable that date.
class ProdError extends Error { constructor(m, s = 400) { super(m); this.status = s; } }
const rupees = p => p / 100;
const validDate = d => { const t = Date.parse(d); if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(t) || new Date(t).toISOString().slice(0, 10) !== d) throw new ProdError('date must be a real date like 2026-12-31'); return d; };

function addShootDay(db, { date, maxHours }) {
  try { return db.prepare('INSERT INTO shoot_days(date,max_hours) VALUES (?,?)').run(validDate(date), maxHours || 10).lastInsertRowid; }
  catch (e) { if (/UNIQUE/.test(e.message)) throw new ProdError('A shoot day already exists on ' + date, 409); throw e; }
}
function addScene(db, { number, heading, locationId, estHours, castIds = [] }) {
  if (!number || !heading) throw new ProdError('number and heading are required');
  if (!(Number(estHours) > 0)) throw new ProdError('estHours must be greater than 0');
  if (!db.prepare('SELECT 1 FROM locations WHERE id=?').get(locationId)) throw new ProdError('Unknown location', 404);
  let id;
  try { id = db.prepare('INSERT INTO scenes(number,heading,location_id,est_hours) VALUES (?,?,?,?)').run(String(number), heading, locationId, +estHours).lastInsertRowid; }
  catch (e) { if (/UNIQUE/.test(e.message)) throw new ProdError(`Scene ${number} already exists`, 409); throw e; }
  for (const p of castIds) db.prepare('INSERT INTO scene_cast(scene_id,person_id) VALUES (?,?)').run(id, p);
  return id;
}

function scheduleScene(db, sceneId, dayId) {
  const scene = db.prepare('SELECT * FROM scenes WHERE id=?').get(sceneId);
  const day = db.prepare('SELECT * FROM shoot_days WHERE id=?').get(dayId);
  if (!scene || !day) throw new ProdError('Scene or day not found', 404);
  if (scene.status === 'shot') throw new ProdError(`Scene ${scene.number} is already shot`, 409);
  const others = db.prepare('SELECT * FROM scenes WHERE shoot_day_id=? AND id<>?').all(dayId, sceneId);
  const used = others.reduce((a, s) => a + s.est_hours, 0);
  if (used + scene.est_hours > day.max_hours)
    throw new ProdError(`Not enough time on ${day.date}: ${used}h booked, scene needs ${scene.est_hours}h, limit ${day.max_hours}h`, 409);
  if (others.length && others[0].location_id !== scene.location_id)
    throw new ProdError(`${day.date} is already at a different location. Keep one location per day.`, 409);
  const clash = db.prepare(`SELECT p.name FROM scene_cast sc JOIN people p ON p.id=sc.person_id
    JOIN unavailable u ON u.person_id=p.id AND u.date=? WHERE sc.scene_id=?`).all(day.date, sceneId);
  if (clash.length) throw new ProdError(`${clash.map(c => c.name).join(', ')} unavailable on ${day.date}`, 409);
  db.prepare('UPDATE scenes SET shoot_day_id=? WHERE id=?').run(dayId, sceneId);
}
function unscheduleScene(db, sceneId) { db.prepare('UPDATE scenes SET shoot_day_id=NULL WHERE id=? AND status=\'planned\'').run(sceneId); }
function markShot(db, sceneId) {
  const s = db.prepare('SELECT shoot_day_id FROM scenes WHERE id=?').get(sceneId);
  if (!s) throw new ProdError('Scene not found', 404);
  if (!s.shoot_day_id) throw new ProdError('Schedule the scene before marking it shot', 409);
  db.prepare("UPDATE scenes SET status='shot' WHERE id=?").run(sceneId);
}
function setUnavailable(db, personId, date) {
  validDate(date);
  if (!db.prepare('SELECT 1 FROM people WHERE id=?').get(personId)) throw new ProdError('Unknown person', 404);
  db.prepare('INSERT OR IGNORE INTO unavailable(person_id,date) VALUES (?,?)').run(personId, date);
  // a booking that now clashes is reported, not silently removed
  return conflicts(db).filter(c => c.date === date && c.personId === personId);
}
function callCrew(db, dayId, personId) {
  const p = db.prepare('SELECT * FROM people WHERE id=?').get(personId), d = db.prepare('SELECT * FROM shoot_days WHERE id=?').get(dayId);
  if (!p || !d) throw new ProdError('Person or day not found', 404);
  if (db.prepare('SELECT 1 FROM unavailable WHERE person_id=? AND date=?').get(personId, d.date)) throw new ProdError(`${p.name} unavailable on ${d.date}`, 409);
  db.prepare('INSERT OR IGNORE INTO crew_calls(shoot_day_id,person_id) VALUES (?,?)').run(dayId, personId);
}

function conflicts(db) {
  return db.prepare(`SELECT DISTINCT p.id personId, p.name, d.date, s.number scene FROM scenes s
    JOIN shoot_days d ON d.id=s.shoot_day_id JOIN scene_cast sc ON sc.scene_id=s.id JOIN people p ON p.id=sc.person_id
    JOIN unavailable u ON u.person_id=p.id AND u.date=d.date`).all();
}

function schedule(db) {
  const days = db.prepare('SELECT * FROM shoot_days ORDER BY date').all();
  return days.map(d => {
    const scenes = db.prepare(`SELECT s.id,s.number,s.heading,s.est_hours,s.status,l.name location FROM scenes s JOIN locations l ON l.id=s.location_id
      WHERE s.shoot_day_id=? ORDER BY s.number`).all(d.id);
    const cast = db.prepare(`SELECT DISTINCT p.id,p.name,p.role,p.day_rate_paise FROM scene_cast sc JOIN scenes s ON s.id=sc.scene_id JOIN people p ON p.id=sc.person_id WHERE s.shoot_day_id=?`).all(d.id);
    const crew = db.prepare('SELECT p.id,p.name,p.role,p.day_rate_paise FROM crew_calls c JOIN people p ON p.id=c.person_id WHERE c.shoot_day_id=?').all(d.id);
    const loc = scenes.length ? db.prepare('SELECT l.cost_per_day_paise c FROM scenes s JOIN locations l ON l.id=s.location_id WHERE s.shoot_day_id=? LIMIT 1').get(d.id).c : 0;
    const hours = scenes.reduce((a, s) => a + s.est_hours, 0);
    const cost = [...cast, ...crew].reduce((a, p) => a + p.day_rate_paise, 0) + loc;
    return { id: d.id, date: d.date, maxHours: d.max_hours, hours, scenes, cast: cast.map(p => p.name), crew: crew.map(p => p.name),
      location: scenes[0]?.location || null, cost: rupees(cost), castCost: rupees(cast.reduce((a, p) => a + p.day_rate_paise, 0)),
      crewCost: rupees(crew.reduce((a, p) => a + p.day_rate_paise, 0)), locationCost: rupees(loc) };
  });
}

function addExpense(db, { date, department, amount, note }) {
  if (!db.prepare('SELECT 1 FROM budget_lines WHERE department=?').get(department)) throw new ProdError('Unknown department', 404);
  const p = Math.round(Number(amount) * 100);
  if (!(p > 0)) throw new ProdError('amount must be greater than 0');
  return db.prepare('INSERT INTO expenses(date,department,amount_paise,note) VALUES (?,?,?,?)').run(validDate(date), department, p, note || '').lastInsertRowid;
}

// Budget vs actual. "Committed" = cost of scheduled days for cast, crew and locations.
// Forecast = spent + committed. Over budget when forecast > budget.
function budget(db) {
  const sched = schedule(db);
  const committed = { Cast: 0, Crew: 0, Locations: 0 };
  for (const d of sched) { committed.Cast += d.castCost; committed.Crew += d.crewCost; committed.Locations += d.locationCost; }
  return db.prepare('SELECT * FROM budget_lines ORDER BY budget_paise DESC').all().map(b => {
    const spent = rupees(db.prepare('SELECT COALESCE(SUM(amount_paise),0) s FROM expenses WHERE department=?').get(b.department).s);
    const com = committed[b.department] || 0, budget = rupees(b.budget_paise), forecast = spent + com;
    return { department: b.department, budget, spent, committed: com, forecast, variance: budget - forecast, status: forecast > budget ? 'over' : forecast > budget * .9 ? 'warn' : 'ok' };
  });
}

function overview(db) {
  const sc = db.prepare("SELECT COUNT(*) total, SUM(status='shot') shot, SUM(shoot_day_id IS NOT NULL) scheduled FROM scenes").get();
  const b = budget(db), tot = k => b.reduce((a, x) => a + x[k], 0);
  return { scenes: { total: sc.total, shot: sc.shot || 0, scheduled: sc.scheduled || 0, unscheduled: sc.total - (sc.scheduled || 0) },
    shootDays: db.prepare('SELECT COUNT(*) c FROM shoot_days').get().c, budget: tot('budget'), spent: tot('spent'), forecast: tot('forecast'),
    conflicts: conflicts(db) };
}
module.exports = { ProdError, addShootDay, addScene, scheduleScene, unscheduleScene, markShot, setUnavailable, callCrew, conflicts, schedule, addExpense, budget, overview };
