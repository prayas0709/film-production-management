# Clapboard: Film Production Management System

**Live demo:** https://clapboard-igfa.onrender.com - seeded demo data, no login. Hosted on the Render free tier, so the first click after idle can take up to a minute to wake.

Plan a shoot: scenes, shooting days, cast and crew, locations and budget, in one place. The scheduler refuses plans that can't work, and the budget forecasts cost from the schedule. Zero dependencies, Node.js 22.5+.

![Overview](docs/overview.png)

## Features
- **Smart scheduling**: placing a scene on a shoot day is rejected if the day is out of hours, the day already has another location, or a cast member is unavailable. Marking someone unavailable after the fact raises a visible conflict.
- **Day costing**: cast + crew + location cost for each shoot day.
- **Budget vs forecast**: per department, spent so far plus cost committed by the schedule, green/amber/red.
- **Scenes board**: mark scenes shot, see what's still unscheduled.
- **Expenses**: log spend by department.

## Run it
```bash
npm start      # seeds a sample short film, then http://localhost:3000
npm test       # 9 tests
```

## API
`GET /api/overview | schedule | budget | scenes | people | expenses`
`POST /api/schedule | unschedule | shot | shoot-days | scenes | unavailable | expenses`
Rule violations return 409 with a plain-English `{error}`; bad input returns 400.

## Limits
Demo data is generated. Single user, no login. Scheduling is rule-checking, not auto-optimising (no automatic day planning yet). Next steps: auto-suggest a schedule, call sheet export, script import.
