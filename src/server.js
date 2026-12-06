const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { open } = require('./db'); const p = require('./production'); const { seed } = require('./seed');
const PUBLIC = path.join(__dirname, '..', 'public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
function createServer(db) {
  const send = (res, c, b, t = 'application/json') => { res.writeHead(c, { 'Content-Type': t + '; charset=utf-8' }); res.end(t === 'application/json' ? JSON.stringify(b) : b); };
  const body = req => new Promise((ok, no) => { let s = ''; req.on('data', c => s += c); req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch { no(new p.ProdError('Invalid JSON')); } }); });
  return http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'), url = u.pathname;
    try {
      if (req.method === 'GET') {
        if (url === '/api/overview') return send(res, 200, p.overview(db));
        if (url === '/api/schedule') return send(res, 200, p.schedule(db));
        if (url === '/api/budget') return send(res, 200, p.budget(db));
        if (url === '/api/scenes') return send(res, 200, db.prepare(`SELECT s.*, l.name location, d.date day,
          (SELECT group_concat(pp.name, ', ') FROM scene_cast sc JOIN people pp ON pp.id=sc.person_id WHERE sc.scene_id=s.id) cast
          FROM scenes s JOIN locations l ON l.id=s.location_id LEFT JOIN shoot_days d ON d.id=s.shoot_day_id ORDER BY CAST(s.number AS INTEGER)`).all());
        if (url === '/api/people') return send(res, 200, db.prepare('SELECT id,name,role,kind,day_rate_paise/100.0 day_rate FROM people ORDER BY kind,name').all());
        if (url === '/api/expenses') return send(res, 200, db.prepare('SELECT id,date,department,amount_paise/100.0 amount,note FROM expenses ORDER BY id DESC').all());
        const f = path.join(PUBLIC, url === '/' ? 'index.html' : url);
        if (f.startsWith(PUBLIC) && fs.existsSync(f) && fs.statSync(f).isFile()) return send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)] || 'text/plain');
        return send(res, 404, { error: 'Not found' });
      }
      if (req.method === 'POST') {
        const b = await body(req);
        if (url === '/api/schedule') { p.scheduleScene(db, b.sceneId, b.dayId); return send(res, 201, { ok: true }); }
        if (url === '/api/unschedule') { p.unscheduleScene(db, b.sceneId); return send(res, 200, { ok: true }); }
        if (url === '/api/shot') { p.markShot(db, b.sceneId); return send(res, 200, { ok: true }); }
        if (url === '/api/shoot-days') return send(res, 201, { id: p.addShootDay(db, b) });
        if (url === '/api/scenes') return send(res, 201, { id: p.addScene(db, b) });
        if (url === '/api/unavailable') return send(res, 201, { conflicts: p.setUnavailable(db, b.personId, b.date) });
        if (url === '/api/expenses') return send(res, 201, { id: p.addExpense(db, b) });
      }
      send(res, 404, { error: 'Not found' });
    } catch (e) { send(res, e.status || 500, { error: e.message }); }
  });
}
if (require.main === module) { const db = open(process.env.DB_FILE || 'film.db'); seed(db); const port = process.env.PORT || 3000; createServer(db).listen(port, () => console.log(`Film production board on http://localhost:${port}`)); }
module.exports = { createServer };
