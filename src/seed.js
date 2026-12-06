const { open } = require('./db'); const p = require('./production');
function seed(db) {
  if (db.prepare('SELECT COUNT(*) c FROM people').get().c) return;
  const ins = (sql, ...a) => db.prepare(sql).run(...a).lastInsertRowid;
  const person = (n, r, k, rate) => ins('INSERT INTO people(name,role,kind,day_rate_paise) VALUES (?,?,?,?)', n, r, k, rate * 100);
  const A = person('Aarav Menon', 'Lead (Ravi)', 'cast', 40000), B = person('Diya Kapoor', 'Lead (Meera)', 'cast', 35000), C = person('Kabir Rao', 'Supporting (Uncle)', 'cast', 15000), D = person('Ishita Nair', 'Supporting (Neha)', 'cast', 12000);
  const DIR = person('Rohan Iyer', 'Director', 'crew', 30000), DOP = person('Sana Qureshi', 'Cinematographer', 'crew', 22000), SND = person('Vikram Das', 'Sound', 'crew', 9000), GAF = person('Anil Pillai', 'Gaffer', 'crew', 7000);
  const L = (n, c) => ins('INSERT INTO locations(name,cost_per_day_paise) VALUES (?,?)', n, c * 100);
  const cafe = L('Old Town Cafe', 15000), flat = L('Apartment (Indiranagar)', 10000), beach = L('Elliot\'s Beach', 5000), stn = L('Railway Station', 25000);
  const base = new Date(); base.setDate(base.getDate() + 3);
  const day = n => { const d = new Date(base); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const D1 = p.addShootDay(db, { date: day(0) }), D2 = p.addShootDay(db, { date: day(1) }), D3 = p.addShootDay(db, { date: day(2) }), D4 = p.addShootDay(db, { date: day(4), maxHours: 8 });
  const S = (n, h, loc, hrs, cast) => p.addScene(db, { number: n, heading: h, locationId: loc, estHours: hrs, castIds: cast });
  const s = [S('1', 'INT. CAFE - Ravi meets Meera', cafe, 4, [A, B]), S('2', 'INT. CAFE - Uncle interrupts', cafe, 3, [A, C]), S('3', 'INT. CAFE - Closing time', cafe, 2, [B, D]),
    S('4', 'INT. APARTMENT - The argument', flat, 5, [A, B]), S('5', 'INT. APARTMENT - Neha calls', flat, 2.5, [B, D]),
    S('6', 'EXT. BEACH - Sunrise walk', beach, 4, [A, B]), S('7', 'EXT. STATION - Goodbye', stn, 6, [A, B, C]), S('8', 'EXT. STATION - Epilogue', stn, 2, [B])];
  [[s[0], D1], [s[1], D1], [s[3], D2], [s[4], D2], [s[5], D3]].forEach(([a, b]) => p.scheduleScene(db, a, b));
  [[D1, DIR], [D1, DOP], [D1, SND], [D2, DIR], [D2, DOP], [D2, GAF], [D3, DIR], [D3, DOP], [D3, SND]].forEach(([d, x]) => p.callCrew(db, d, x));
  p.setUnavailable(db, C, day(3)); p.setUnavailable(db, D, day(5));
  [['Cast', 600000], ['Crew', 450000], ['Locations', 150000], ['Equipment', 400000], ['Post-production', 500000], ['Contingency', 200000]]
    .forEach(([d, b]) => ins('INSERT INTO budget_lines(department,budget_paise) VALUES (?,?)', d, b * 100));
  const t = new Date().toISOString().slice(0, 10);
  [['Equipment', 180000, 'Camera and lens rental deposit'], ['Equipment', 65000, 'Lighting kit'], ['Post-production', 90000, 'Editor advance'], ['Crew', 40000, 'Pre-production prep days'], ['Locations', 12000, 'Cafe site recce'], ['Contingency', 15000, 'Permits']]
    .forEach(([d, a, n]) => p.addExpense(db, { date: t, department: d, amount: a, note: n }));
}
if (require.main === module) { const f = process.env.DB_FILE || 'film.db'; seed(open(f)); console.log('Seeded', f); }
module.exports = { seed };
