const { DatabaseSync } = require('node:sqlite');
function open(file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS people (id INTEGER PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('cast','crew')), day_rate_paise INTEGER NOT NULL CHECK (day_rate_paise >= 0));
    CREATE TABLE IF NOT EXISTS unavailable (person_id INTEGER NOT NULL REFERENCES people(id), date TEXT NOT NULL, PRIMARY KEY (person_id, date));
    CREATE TABLE IF NOT EXISTS locations (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, cost_per_day_paise INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS shoot_days (id INTEGER PRIMARY KEY, date TEXT NOT NULL UNIQUE, max_hours REAL NOT NULL DEFAULT 10);
    CREATE TABLE IF NOT EXISTS scenes (id INTEGER PRIMARY KEY, number TEXT NOT NULL UNIQUE, heading TEXT NOT NULL,
      location_id INTEGER NOT NULL REFERENCES locations(id), est_hours REAL NOT NULL CHECK (est_hours > 0),
      status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','shot')),
      shoot_day_id INTEGER REFERENCES shoot_days(id));
    CREATE TABLE IF NOT EXISTS scene_cast (scene_id INTEGER NOT NULL REFERENCES scenes(id), person_id INTEGER NOT NULL REFERENCES people(id), PRIMARY KEY (scene_id, person_id));
    CREATE TABLE IF NOT EXISTS crew_calls (shoot_day_id INTEGER NOT NULL REFERENCES shoot_days(id), person_id INTEGER NOT NULL REFERENCES people(id), PRIMARY KEY (shoot_day_id, person_id));
    CREATE TABLE IF NOT EXISTS budget_lines (department TEXT PRIMARY KEY, budget_paise INTEGER NOT NULL CHECK (budget_paise >= 0));
    CREATE TABLE IF NOT EXISTS expenses (id INTEGER PRIMARY KEY, date TEXT NOT NULL, department TEXT NOT NULL REFERENCES budget_lines(department),
      amount_paise INTEGER NOT NULL CHECK (amount_paise > 0), note TEXT DEFAULT '');
  `);
  return db;
}
module.exports = { open };
