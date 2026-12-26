// Westie Bestie route engine. Pure logic, no page code: also runs in Node for the tests.
// Times are estimates built from distances, typical speeds and typical waits.
(function (root) {
const KX = Math.cos(1.35 * Math.PI / 180) * 111320, KY = 110574;
const dist = (a, b) => Math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY);
const DETOUR = 1.3, WALK = 75;                 // paths are ~30% longer than a straight line; metres per minute
const ENTER = 2, EXIT = 1, CHANGE = 3;         // minutes to reach a platform, leave one, change trains
const PENALTY = 3, WALK_COST = 0.5;            // how much a change / a minute of walking counts against a route
const tire = w => w / WALK * WALK_COST + Math.max(0, w - 400) / WALK;   // walks past 400 m count much more
const PATIENCE = 25;                            // least walking may take this many minutes longer than the quickest way
const FAR = 3000, NORMAL = 1500, LINK = 420, RIDES = 5;
const NEW_STATIONS = ['DT36', 'DT37', 'TE30', 'TE31'], NEW_FROM = '2026-12-26';
const HOLIDAYS = ['01-01', '05-01', '08-09', '12-25'];
// The West bias: for every 10 min others travel, Westies travel about 7.5 (Lean West), 5 (Full Westie) or 2.5 (Cruel).
const SHARE = { lean: .75, full: .5, cruel: .25 };
const MALL = 3;                                 // minutes of head start a spot with a mall gets under Lean West and Full Westie
const FAMILY = 10;                              // all-Westie groups: most minutes the longest trip may grow for a West mall
const CRUEL_WALK = 3500, LAST_WALK = 2600;       // Cruel: most metres on foot in all, and for the last stop walked instead of ridden
const WEST = /^(EW2[3-9]|NS[1-5]|DT[1-3])$/;     // Clementi to Joo Koon, Jurong East to Yew Tee, Bukit Panjang to Hillview
const WESTIE = /^(EW(2[3-9]|3[0-3])|NS[1-5]|DT[1-3]|BP\d+)$/;   // living nearest to one of these makes you a Westie
const CLOSE = 8000;                             // metres from the West that still earn a guilt trip instead of a boo
const JURONG = /^EW2[4-7]$/;                     // Jurong East to Boon Lay: where Cruel aims first
const TUAS = /^EW3[1-3]$/;                      // never suggested once the bias is on

function decode(s) {
  const out = []; let i = 0, y = 0, x = 0;
  const n = () => { let r = 0, k = 0, c; do { c = s.charCodeAt(i++) - 63; r |= (c & 31) << k; k += 5; } while (c > 31); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < s.length) { y += n(); x += n(); out.push([x / 1e5, y / 1e5]); }
  return out;
}

function create(D) {
  const NB = D.stops.length, NT = D.stations.length, N = NB + NT;
  const pos = i => i < NB ? D.stops[i] : D.stations[i - NB].p;
  const ends = i => i < NB ? [D.stops[i]] : D.stations[i - NB].e;
  const seg = new Map(D.segs.map(s => [s[0] * 1e4 + s[1], s]));

  // --- a grid of walkable points, so nearby stops are quick to find
  const G = 0.004, grid = new Map(), cell = p => Math.floor(p[0] / G) * 1e5 + Math.floor(p[1] / G);
  for (let i = 0; i < N; i++) for (const p of ends(i)) { const c = cell(p); (grid.get(c) || grid.set(c, []).get(c)).push([i, p]); }
  function near(points, metres) {              // straight-line reach -> Map(node -> walking metres)
    const r = Math.ceil(metres / 440), m = new Map();
    for (const p of points) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++)
      for (const [i, q] of grid.get(cell([p[0] + a * G, p[1] + b * G])) || []) {
        const w = dist(p, q) * DETOUR; if (w <= metres && !(m.get(i) <= w)) m.set(i, w);
      }
    return m;
  }
  const links = []; const link = i => links[i] || (links[i] = [...near(ends(i), LINK)].filter(x => x[0] !== i));

  // --- lines: every bus direction and both directions of each rail line
  const lines = [];
  for (const [svc, stops, hours] of D.pats) lines.push({ kind: 'bus', name: svc, stops, hours, hop: stops.slice(1).map((s, i) => seg.get(stops[i] * 1e4 + s)[2]) });
  for (const [name, key, ids] of D.rail) for (const o of [ids, [...ids].reverse()]) {
    const stops = o.map(i => i + NB);
    lines.push({ kind: 'rail', name, key, stops, hop: stops.slice(1).map((s, i) => dist(pos(stops[i]), pos(s)) * 1.05) });
  }
  const at = Array.from({ length: N }, () => []);
  lines.forEach((l, li) => l.stops.forEach((s, k) => at[s].push([li, k])));

  const dayType = date => { const [y, m, d] = date.split('-').map(Number), w = new Date(y, m - 1, d).getDay(); return w === 0 || HOLIDAYS.includes(date.slice(5)) ? 2 : w === 6 ? 1 : 0; };

  // Everything about "when" for one search: which lines run, waits and speeds.
  // bad = the worst-case version: you just miss everything, buses crawl, trains run a little slow.
  function clock(date, min, bad = false) {
    const day = dayType(date), t = min < 180 ? min + 1440 : min;
    const peak = day === 0 && (min >= 420 && min < 570 || min >= 1020 && min < 1200), late = t >= 1320 || t < 390;
    const closed = new Set(date >= NEW_FROM ? [] : D.stations.map((s, i) => s.c.every(c => NEW_STATIONS.includes(c)) ? i + NB : -1).filter(i => i >= 0));
    const on = lines.map(l => {
      if (l.kind === 'rail') return t >= 330 && t < 1440;
      if (l.name.endsWith('e') && !peak) return false;       // express versions mostly run at rush hour
      const s = l.hours[day]; return !!s && t >= s[0] && t <= s[1];
    });
    const time = lines.map(l => {
      const bus = peak ? 6.8 : late ? 9 : 7.8;
      const f = l.kind === 'bus' ? m => 0.42 + (Math.min(m, 1000) / bus + Math.max(0, m - 1000) / 11.5) / 60
        : l.key === 'LR' ? m => 0.6 + m / 9 / 60
        : m => 0.92 + m / 19 / 60 * (l.key === 'CC' ? 1.12 : 1);
      const slow = !bad ? 1 : l.kind === 'bus' ? 1.35 : 1.1;
      return l.hop.map(m => f(m) * slow);
    });
    const [busWait, railWait] = bad ? (peak ? [12, 3] : late ? [20, 8] : [15, 6]) : (peak ? [5, 1.5] : late ? [9, 4] : [6.5, 2.5]);
    return { on, time, closed, busWait, railWait };
  }

  // One person to every station. Keeps the trade-off between speed and walking, so the cap is exact.
  // place: {p:[lng,lat], station?:index}; opt: {mode:'mrt'|'bus'|'both', cap:metres|0, least?:true}
  function reach(place, opt, C) {
    const cap = opt.cap || opt.far || NORMAL, free = !opt.cap && !opt.least, bags = Array.from({ length: N }, () => []);
    const allow = l => opt.mode === 'both' || (opt.mode === 'mrt') === (l.kind === 'rail');
    let marked = new Set();
    const add = (bag, L) => {
      for (const o of bag) if (o.cost <= L.cost && (free || o.walk <= L.walk)) return false;
      for (let i = bag.length; i--;) if (bag[i].cost >= L.cost && (free || bag[i].walk >= L.walk)) bag.splice(i, 1);
      bag.push(L); return true;
    };
    const step = (from, node, w, m, leg) => ({ node, cost: from.cost + m + tire(from.walk + w) - tire(from.walk), min: from.min + m, walk: from.walk + w, km: from.km + w / 1000, prev: from, leg, r: from.r });
    const O = { node: -1, cost: 0, min: 0, walk: 0, km: 0, prev: null, leg: null, r: 0 };
    const home = place.station != null ? place.station + NB : -1;
    const start = near(home >= 0 ? ends(home) : [place.p], cap);
    if (home >= 0) start.set(home, 0);
    for (const [i, w] of start) if (!C.closed.has(i) && add(bags[i], step(O, i, w, w / WALK, w ? { kind: 'walk', a: -1, b: i, m: w } : null))) marked.add(i);

    for (let r = 1; r <= RIDES && marked.size; r++) {
      const q = new Map();
      for (const s of marked) for (const [li, k] of at[s]) if (C.on[li] && allow(lines[li]) && !(q.get(li) <= k)) q.set(li, k);
      const fresh = new Set();
      for (const [li, k0] of q) {
        const l = lines[li], T = C.time[li]; let on = [];
        for (let k = k0; k < l.stops.length; k++) {
          const s = l.stops[k];
          if (k > k0) for (const o of on) { o.cost += T[k - 1]; o.ride += T[k - 1]; o.km += l.hop[k - 1] / 1000; }
          if (C.closed.has(s)) continue;
          for (const o of on) {
            const L = { node: s, cost: o.cost, min: o.from.min + o.wait + o.ride, walk: o.from.walk, km: o.from.km + o.km, prev: o.from, r, leg: { kind: l.kind, line: li, i: o.k, j: k, wait: o.wait, ride: o.ride } };
            if (add(bags[s], L)) fresh.add(s);
          }
          if (marked.has(s)) for (const b of bags[s]) if (b.r === r - 1 && !(b.leg && b.leg.line === li)) {
            const change = r > 1 && b.leg && b.leg.kind === 'rail' && l.kind === 'rail';
            const wait = l.kind === 'bus' ? C.busWait + (b.leg && b.leg.kind === 'rail' ? EXIT : 0) : C.railWait + (change ? CHANGE : ENTER);
            add(on, { cost: b.cost + wait + (r > 1 ? PENALTY : 0), walk: b.walk, from: b, wait, ride: 0, km: 0, k });
          }
        }
      }
      marked = new Set(fresh);
      if (r < RIDES) for (const s of fresh) for (const b of [...bags[s]]) if (b.r === r && b.leg.kind !== 'walk')
        for (const [i, w] of link(s)) if (!C.closed.has(i) && b.walk + w <= cap) {
          const out = s >= NB ? EXIT : 0;
          if (add(bags[i], step(b, i, w, w / WALK + out, { kind: 'walk', a: s, b: i, m: w, out }))) marked.add(i);
        }
    }

    const res = new Array(NT).fill(null);
    for (let t = 0; t < NT; t++) {
      const n = t + NB; if (C.closed.has(n) || D.stations[t].c.every(c => /^(BP|SE|SW|PE|PW)\d/.test(c))) continue;
      let best = null; const ways = [], take = L => { if (L.walk > cap + 1e-6) return; if (opt.least) ways.push(L); else if (!best || L.cost < best.cost) best = L; };
      for (const b of bags[n]) take(b.leg && b.leg.kind === 'rail' ? { ...b, min: b.min + EXIT, cost: b.cost + EXIT, out: EXIT } : b);
      for (const [i, w] of link(n)) for (const b of bags[i]) if (b.leg && b.leg.kind === 'bus') take(step(b, n, w, w / WALK, { kind: 'walk', a: i, b: n, m: w }));
      if (ways.length) {                       // least walking to the nearest 50 m, then the better route
        const slowest = Math.min(...ways.map(L => L.min)) + PATIENCE, w = L => Math.round(L.walk / 50);
        for (const L of ways) if (L.min <= slowest && (!best || w(L) - w(best) < 0 || w(L) === w(best) && L.cost < best.cost)) best = L;
      }
      if (best) res[t] = trip(best);
    }
    return res;
  }
  function trip(L) {
    const legs = []; for (let x = L; x && x.leg; x = x.prev) legs.unshift(x.leg);
    return { min: L.min, km: L.km, walk: L.walk, legs, rides: legs.filter(l => l.kind !== 'walk').length, out: L.out || 0 };
  }

  const memo = new Map();                      // so switching midpoint mode, or editing one person, is instant
  function cached(p, opt, C, when) {
    const k = JSON.stringify([p.place.p, p.place.station, opt, when]);
    if (!memo.has(k)) { if (memo.size > 60) memo.clear(); memo.set(k, reach(p.place, opt, C)); }
    return memo.get(k);
  }

  // How long the very same route takes under another clock (usual <-> worst case).
  const retime = (t, A, B) => t.min + t.legs.reduce((sum, l) => {
    if (l.kind === 'walk') return sum;
    const w = l.kind === 'bus' ? B.busWait - A.busWait : B.railWait - A.railWait; let r = 0;
    for (let k = l.i; k < l.j; k++) r += B.time[l.line][k];
    return sum + w + r - l.ride;
  }, 0);

  // A way to the same station with less walking, using buses too. Null when there isn't a clearly better one.
  function easier(person, t, trip, date, min, bad) {
    if (trip.walk < 400 || person.cap === 'least') return null;
    const C = clock(date, min, bad);
    for (const cap of [300, 500]) {
      const x = cached(person, { mode: person.mode === 'bus' ? 'bus' : 'both', cap }, C, date + min + bad)[t];
      if (x && x.walk <= trip.walk - 150 && x.min <= trip.min + 25) return { ...x, cap };
    }
    return null;
  }
  // Every bus you could take for the same ride: same two stops, running now, not much slower.
  function same(leg, date, min) {
    const C = clock(date, min), l = lines[leg.line], a = l.stops[leg.i], b = l.stops[leg.j], base = C.time[leg.line].slice(leg.i, leg.j).reduce((x, y) => x + y, 0), out = [l.name];
    for (const [li, k] of at[a]) { const o = lines[li]; if (o.kind !== 'bus' || !C.on[li] || out.includes(o.name)) continue;
      const m = o.stops.indexOf(b, k + 1); if (m > 0 && C.time[li].slice(k, m).reduce((x, y) => x + y, 0) <= base + 4) out.push(o.name); }
    return out;
  }

  const isWest = t => D.stations[t].c.some(c => WEST.test(c)), isTuas = t => D.stations[t].c.some(c => TUAS.test(c)), isJurong = t => D.stations[t].c.some(c => JURONG.test(c));

  // How Westie feels about a meeting spot: 'west' (Tuas counts, it is as west as it gets), 'near' or 'far'.
  const vibe = t => isWest(t) || isTuas(t) ? 'west' : D.stations.some((s, i) => isWest(i) && dist(s.p, D.stations[t].p) <= CLOSE) ? 'near' : 'far';
  const isWestie = place => { let best = null; D.stations.forEach(s => { const d = dist(place.p, s.p); if (!best || d < best[0]) best = [d, s]; }); return best[1].c.some(c => WESTIE.test(c)); };
  // With two or more Westies, the one furthest west gets first pick (-1: nobody does).
  function westmost(people) {
    const w = people.map((p, i) => i).filter(i => isWestie(people[i].place)); if (w.length < 2) return -1;
    const [a, b] = w.sort((i, j) => people[i].place.p[0] - people[j].place.p[0]); return dist(people[a].place.p, people[b].place.p) > 300 ? a : -1;
  }
  // Cruel only ever touches people who aren't Westies.
  const victims = people => people.map(p => !isWestie(p.place));
  // Same trip, but off the train one stop early and on foot from there. Null when that isn't possible.
  function early(t, goal, C) {
    const l = t.legs[t.legs.length - 1]; if (!l || l.kind !== 'rail' || l.j - l.i < 2) return null;
    const stops = lines[l.line].stops, a = stops[l.j - 1], b = goal + NB; if (stops[l.j] !== b || C.closed.has(a)) return null;
    const m = Math.min(...ends(a).map(x => Math.min(...ends(b).map(y => dist(x, y))))) * DETOUR; if (m > LAST_WALK || t.walk + m > CRUEL_WALK) return null;
    const cutRide = C.time[l.line][l.j - 1], legs = [...t.legs.slice(0, -1), { ...l, j: l.j - 1, ride: l.ride - cutRide }, { kind: 'walk', a, b, m, out: EXIT }];
    return { ...t, legs, min: t.min - cutRide + m / WALK, walk: t.walk + m, km: t.km + (m - lines[l.line].hop[l.j - 1]) / 1000, out: 0 };
  }
  // The trip a victim gets: no bus to the MRT, and no riding the last stop either. Says which of the two happened.
  function punish(person, t, trip, C, when) {
    const all = cached(person, { mode: 'mrt', cap: 0, far: FAR }, C, when)[t], onFoot = all && all.walk > trip.walk ? all : trip;
    const cut = early(onFoot, t, C); return { trip: cut || onFoot, foot: onFoot !== trip, early: !!cut };
  }

  // The longest trip when Westie minutes count for more, plus the mall head start. Lower is better.
  const score = (s, w, bias) => Math.max(...s.trips.map((t, i) => w[i] ? t.min / SHARE[bias] : t.min)) + (D.stations[s.t].m ? 0 : MALL);
  // Full Westie and Cruel: 0 when every Westie's trip is shorter than everyone else's, in the rounded minutes the page shows. 1 when not.
  const beaten = (s, w, bias) => bias === 'lean' ? 0 : +(Math.max(...s.trips.map((t, i) => w[i] ? Math.round(t.min) : 0)) >= Math.min(...s.trips.map((t, i) => w[i] ? Infinity : Math.round(t.min))));
  // Lean West and Full Westie: like Fair, but a Westie's minutes count for more, so trips even out at the share above.
  function share(ranked, bias, people) {
    const fair = ranked[0], rest = ranked.filter(s => !isTuas(s.t)), w = people.map(p => isWestie(p.place)), west = { found: false, fair: fair || null, nearest: null, why: fair ? 'nobody' : 'none', boss: -1, family: false };
    if (!fair || !w.includes(true)) return { spots: rest, west };
    for (const s of rest) { s.score = score(s, w, bias); s.beaten = beaten(s, w, bias); }
    const over = s => Math.round(s.excess / 50);
    return { spots: rest.sort((a, b) => over(a) - over(b) || a.beaten - b.beaten || a.score - b.score || a.sum - b.sum), west: { ...west, found: rest.length > 0, why: '', share: SHARE[bias] } };
  }
  // All-Westie groups (any setting): a West mall at most FAMILY min over the fair pick (Cruel: the quickest one if none is that close). boss: who gets first pick, if anyone.
  // Cruel with others in the group: always the West when it can be reached, however far. The share above picks which mall; with no Westies it is Jurong, furthest west first.
  // ranked: today's fair order, after the Sentosa rule. all: every spot everyone can reach.
  function pullWest(ranked, all, bias, boss, family, w) {
    const limit = family ? FAMILY : Infinity, mixed = !family && w.includes(true), aim = !family && !mixed, fair = ranked[0], rest = ranked.filter(s => !isTuas(s.t));
    if (!fair) return { spots: rest, west: { limit, found: false, fair: null, nearest: null, why: 'none', boss: -1, family } };
    const mall = s => D.stations[s.t].m ? 0 : 1, over = s => Math.round(s.excess / 50);
    let kept = rest.filter(s => isWest(s.t)); if (!family && !kept.some(s => !mall(s))) kept = all.filter(s => isWest(s.t));   // forced West beats the Sentosa rule
    const ok = kept.filter(s => over(s) <= over(fair));         // never break a walking limit further just to go West
    for (const s of ok) { s.extra = s.max - fair.max; if (mixed) { s.score = score(s, w, bias); s.beaten = beaten(s, w, bias); } }
    const jurong = s => aim && !mall(s) && isJurong(s.t) ? 0 : 1;
    const first = (a, b) => jurong(a) - jurong(b) || (!jurong(a) ? D.stations[a.t].p[0] - D.stations[b.t].p[0] : 0);
    let near = ok.filter(s => s.extra <= limit + 1e-9);
    if (bias === 'cruel' && !near.some(s => !mall(s))) { const m = ok.filter(s => !mall(s)), least = Math.min(...m.map(s => s.max)); if (m.length) near = m.filter(s => s.max === least); }   // no mall close by: the box still forces one, the quickest
    const picks = near.sort((a, b) => mall(a) - mall(b) || (mixed ? a.beaten - b.beaten || a.score - b.score : 0) || (boss >= 0 && !mall(a) ? a.trips[boss].min - b.trips[boss].min : 0) || first(a, b) || a.max - b.max || a.sum - b.sum).slice(0, 3);
    const nearest = ok.reduce((a, s) => !a || s.max < a.max ? s : a, null);
    const why = picks.length ? '' : nearest ? 'limit' : kept.length ? 'walk' : all.some(s => isWest(s.t)) ? 'worse' : 'none';
    return { spots: [...picks, ...rest.filter(s => !picks.includes(s))], west: { limit, found: picks.length > 0, fair, nearest, why, boss: picks.length && !mall(picks[0]) ? boss : -1, family } };
  }

  // people: [{place, mode, cap: metres, 0 for any walk, or 'least'}]; how: 'true'|'km'|'min'; bias: 'fair'|'lean'|'full'|'cruel'
  function meet(people, how, date, min, count = 5, bad = false, bias = 'fair') {
    const C = clock(date, min, bad), other = clock(date, min, !bad); let over = false;
    const run = caps => people.map(p => cached(p, p.cap === 'least' ? { mode: p.mode, cap: 0, least: true, far: caps ? NORMAL : FAR } : caps ? { mode: p.mode, cap: p.cap } : { mode: p.mode, cap: 0, far: FAR }, C, date + min + bad));
    const build = R => D.stations.map((s, t) => R.every(r => r[t]) ? { t, trips: R.map(r => r[t]) } : null).filter(Boolean);
    let all = build(run(true));
    if (!all.length) { all = build(run(false)); over = all.length > 0; }
    const mid = [0, 1].map(k => people.reduce((a, p) => a + p.place.p[k], 0) / people.length);
    for (const s of all) {
      s.max = Math.max(...s.trips.map(x => x.min)); s.sum = s.trips.reduce((a, x) => a + x.min, 0);
      s.maxKm = Math.max(...s.trips.map(x => x.km)); s.sumKm = s.trips.reduce((a, x) => a + x.km, 0);
      s.off = dist(mid, D.stations[s.t].p);
      s.excess = over ? s.trips.reduce((a, x, i) => a + Math.max(0, x.walk - (+people[i].cap || NORMAL)), 0) : 0;
    }
    // The Sentosa rule: never offer a spot if another gets every single person there 10+ minutes sooner.
    const kept = all.filter(s => !all.some(o => o.trips.every((x, i) => x.min <= s.trips[i].min - 10)));
    const key = { true: s => [s.off], km: s => [Math.round(s.maxKm * 2), s.sumKm], min: s => [Math.round(s.max), s.sum] }[how];
    const cmp = (a, b) => { const x = [Math.round(a.excess / 50), ...key(a)], y = [Math.round(b.excess / 50), ...key(b)]; for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return a.sum - b.sum; };
    const ranked = kept.sort(cmp), family = people.every(p => isWestie(p.place));
    const pull = bias === 'fair' ? null : family || bias === 'cruel' ? pullWest(ranked, all, bias, family ? westmost(people) : -1, family, people.map(p => isWestie(p.place))) : share(ranked, bias, people);
    let spots = (pull ? pull.spots : ranked).slice(0, count);
    if (bias === 'cruel') {                      // a walking limit, least walking or Bus only always protects you
      const hit = victims(people), safe = p => p.cap || p.mode === 'bus';
      pull.west.walkers = people.map((p, i) => hit[i] && !safe(p)); pull.west.spared = people.map((p, i) => hit[i] && !!safe(p));
      spots = spots.map(s => {
        const pain = s.trips.map((t, i) => pull.west.walkers[i] ? punish(people[i], s.t, t, C, date + min + bad) : null), trips = s.trips.map((t, i) => pain[i] ? pain[i].trip : t), of = f => trips.map(f), sum = a => a.reduce((x, y) => x + y, 0);
        return { ...s, trips, pain, made: trips.map((t, i) => t !== s.trips[i]), max: Math.max(...of(t => t.min)), sum: sum(of(t => t.min)), maxKm: Math.max(...of(t => t.km)), sumKm: sum(of(t => t.km)) };
      });
    }
    for (const s of spots) s.other = s.trips.map(t => retime(t, C, other));
    return pull ? { spots, over, mid, west: pull.west } : { spots, over, mid };
  }

  // Coordinates for drawing one leg. home: the person's own point.
  function path(leg, home) {
    if (leg.kind === 'walk') {
      const A = leg.a < 0 ? [home] : ends(leg.a), B = ends(leg.b); let best = null;
      for (const a of A) for (const b of B) { const d = dist(a, b); if (!best || d < best[0]) best = [d, a, b]; }
      return [best[1], best[2]];
    }
    const l = lines[leg.line], out = [];
    for (let k = leg.i; k < leg.j; k++) out.push(...(l.kind === 'rail' ? [pos(l.stops[k]), pos(l.stops[k + 1])] : decode(seg.get(l.stops[k] * 1e4 + l.stops[k + 1])[3])));
    return out;
  }
  const nameOf = i => i < 0 ? '' : i < NB ? D.stops[i][2] : D.stations[i - NB].n;
  const info = leg => { const l = lines[leg.line]; return { kind: l.kind, name: l.name, key: l.key, from: nameOf(l.stops[leg.i]), to: nameOf(l.stops[leg.j]), stops: leg.j - leg.i }; };
  return { meet, easier, same, reach, clock, path, info, nameOf, dayType, isWest, isTuas, isJurong, isWestie, vibe, lines, D, NB };
}
const api = { create, decode, dist, FAR, NEW_FROM, SHARE };
if (typeof module !== 'undefined') module.exports = api; else root.WestieEngine = api;
})(typeof self !== 'undefined' ? self : this);
