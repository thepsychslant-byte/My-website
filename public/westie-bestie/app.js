{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const css = v => { const e = document.createElement('i'); e.style.color = `var(${v})`; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; };
const COLOR = { NS: '#d42e12', EW: '#00843d', NE: '#9016b2', CC: '#f59b00', DT: '#0055b8', TE: '#94562a', LR: '#66757a' };
const MODES = { mrt: 'MRT only', bus: 'Bus only', both: 'Both' }, CAPS = [[0, 'Any walk'], ['least', 'Least walking'], [200, '200 m walk'], [300, '300 m walk'], [500, '500 m walk'], [800, '800 m walk']];
const BIAS = { full: 'Full Westie', lean: 'Lean West', fair: 'Fair' };
const two = n => String(n).padStart(2, '0'), today = () => { const d = new Date(); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
const KEY = 'meet-sg-1';
let M, D, out = null, sel = 0, who = null, posts = null, uid = 0;
let S = { bias: 'full', example: true, people: [], pet: 'dog' };
const when = () => [today(), 19 * 60];          // every search is for 7pm today, and picks by travel time
const phone = matchMedia('(max-width:899px)');  // phones wait for the Calculate button; computers update as you go

// ---------- saving (this browser only)
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
function load() {
  let d = null; try { d = JSON.parse(localStorage.getItem(KEY)); } catch {}
  d = d || self.claude?.hot?.data?.meet;
  if (d && Array.isArray(d.people) && d.people.length) S = { bias: 'full', example: !!d.example, people: d.people, pet: d.pet === 'cat' ? 'cat' : 'dog' };   // always opens on Full Westie, whatever was picked last time
  else S.people = ['Pioneer', 'Tampines'].map(n => ({ mode: 'both', cap: 0, place: station(D.stations.findIndex(s => s.n === n)) }));
  // station numbers can move when the data is refreshed, so match again by name
  for (const p of S.people) if (p.place?.name) { const i = D.stations.findIndex(s => s.n === p.place.name); p.place = i < 0 ? null : station(i); }
  S.people.forEach(p => p.id = ++uid);
}
self.claude?.hot?.snapshot?.(() => ({ meet: S }));

// ---------- places
const station = i => ({ p: D.stations[i].p, station: i, name: D.stations[i].n, label: D.stations[i].n + ' MRT' });
const isLR = c => /^(BP|SE|SW|PE|PW|STC|PTC)/.test(c);
const lineOf = c => isLR(c) ? 'LR' : c.startsWith('CG') ? 'EW' : c.slice(0, 2);
const code = c => `<span class="code" style="background:${COLOR[lineOf(c)]};${lineOf(c) === 'CC' ? 'color:#241600' : ''}">${esc(c)}</span>`;
async function search(q) {
  q = q.trim().toLowerCase().replace(/\s+mrt$/, ''); if (!q) return [];
  const pc = q.match(/\b\d{6}\b/);
  if (pc) {
    posts = posts || fetch('postal.csv').then(r => { if (!r.ok) throw 0; return r.text(); }).catch(() => { posts = null; return null; });
    const t = await posts; if (t === null) return 'Couldn\'t load postal codes. Try an MRT station or bus stop.';
    const i = ('\n' + t).indexOf('\n' + pc[0] + ',');
    if (i < 0) return `Postal code ${pc[0]} isn't in the list. It may be newer than 2017. Try the nearest MRT station or bus stop.`;
    const [, x, y] = t.slice(i, t.indexOf('\n', i) < 0 ? undefined : t.indexOf('\n', i)).split(',').map(Number);
    return [{ p: [103.5 + x / 1e4, 1.1 + y / 1e4], label: 'S(' + pc[0] + ')', sub: 'Postal code' }];
  }
  const rank = s => { s = s.toLowerCase(); return s === q ? 0 : s.startsWith(q) ? 1 : s.includes(' ' + q) ? 2 : s.includes(q) ? 3 : 9; };
  const a = D.stations.map((s, i) => [Math.min(rank(s.n), s.c.some(c => c.toLowerCase() === q) ? 0 : 9), i]).filter(x => x[0] < 9).sort((x, y) => x[0] - y[0]).slice(0, 6)
    .map(([, i]) => ({ ...station(i), label: D.stations[i].n + (D.stations[i].c.every(isLR) ? ' LRT' : ' MRT'), sub: D.stations[i].c.filter(c => /\d/.test(c)).join(' / ') }));
  const b = D.stops.map((s, i) => [s[4] === q ? 0 : Math.min(rank(s[2]), rank(s[3]) + 1), i]).filter(x => x[0] < 9).sort((x, y) => x[0] - y[0]).slice(0, 8)
    .map(([, i]) => { const s = D.stops[i]; return { p: [s[0], s[1]], label: s[2], sub: `Bus stop ${s[4]}, ${s[3]}` }; });
  const r = [...a, ...b]; return r.length ? r : 'Nothing found. Try an MRT station, a 6-digit postal code or a road name.';
}

// ---------- people
function drawPeople() {
  $('example').hidden = !S.example;
  $('people').innerHTML = S.people.map((p, i) => `<div class="card" data-id="${p.id}">
    <div class="row"><div class="find"><input id="p${p.id}" data-f="place" value="${esc(p.place ? p.place.label : '')}" placeholder="MRT, postal code or bus stop" aria-label="Where person ${i + 1} starts" autocomplete="off" role="combobox" aria-expanded="false"><div class="list" hidden></div></div>
    ${S.people.length > 2 ? `<button class="x" data-del type="button" aria-label="Remove person ${i + 1}">×</button>` : ''}</div>
    <div class="travel"><div class="seg" role="radiogroup" aria-label="How person ${i + 1} travels">${Object.entries(MODES).map(([k, v]) => `<label><input type="radio" name="m${p.id}" value="${k}" data-f="mode" ${p.mode === k ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div>
    <select class="lim" id="c${p.id}" data-f="cap" aria-label="How much person ${i + 1} will walk">${CAPS.map(([k, v]) => `<option value="${k}" ${p.cap == k ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div>`).join('');
  $('add').hidden = S.people.length >= 6;
}
const personOf = el => S.people.find(p => p.id == el.closest('[data-id]').dataset.id);
let found = [], timer, asked = 0;
const closeLists = () => { document.querySelectorAll('.list').forEach(l => { l.hidden = true; l.innerHTML = ''; }); document.querySelectorAll('[role=combobox]').forEach(i => i.setAttribute('aria-expanded', 'false')); };
async function suggest(input) {
  const n = ++asked, r = await search(input.value); if (n !== asked || document.activeElement !== input) return;
  const box = input.nextElementSibling; closeLists(); if (!input.value.trim()) return;
  found = Array.isArray(r) ? r : [];
  box.innerHTML = found.length ? found.map((f, i) => `<button type="button" tabindex="-1" data-pick="${i}" class="${i ? '' : 'on'}"><b>${esc(f.label)}</b><br><span class="soft">${esc(f.sub || '')}</span></button>`).join('') : `<p>${esc(r)}</p>`;
  box.hidden = false; input.setAttribute('aria-expanded', 'true');
}
function pick(input, i) {
  const f = found[i]; if (!f) return; const p = personOf(input);
  p.place = { p: f.p, label: f.label, ...(f.name ? { station: f.station, name: f.name } : {}) };
  S.example = false; $('example').hidden = true; asked++; input.value = f.label; closeLists(); input.blur(); changed();
}
$('people').addEventListener('input', e => {
  const f = e.target.dataset.f, p = personOf(e.target); if (!f) return;
  if (f === 'place') { clearTimeout(timer); timer = setTimeout(() => suggest(e.target), 120); }
});
$('people').addEventListener('change', e => { const f = e.target.dataset.f, p = personOf(e.target); if (f === 'mode') p.mode = e.target.value; else if (f === 'cap') p.cap = e.target.value === 'least' ? 'least' : +e.target.value; else return; changed(); });
$('people').addEventListener('focusin', e => { if (e.target.dataset.f === 'place') e.target.select(); });
$('people').addEventListener('focusout', e => { if (e.target.dataset.f === 'place') { const t = e.target; setTimeout(() => { if (document.activeElement === t || !t.isConnected) return; const p = personOf(t); closeLists(); t.value = p.place ? p.place.label : ''; }, 200); } });
$('people').addEventListener('pointerdown', e => { if (e.target.closest('[data-pick]')) e.preventDefault(); });
$('people').addEventListener('keydown', e => {
  if (e.target.dataset.f !== 'place') return; const b = [...e.target.nextElementSibling.querySelectorAll('button')], i = b.findIndex(x => x.classList.contains('on'));
  if (e.key === 'Escape') closeLists();
  if (e.key === 'Enter' && b.length) { e.preventDefault(); pick(e.target, i); }
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && b.length) { e.preventDefault(); b[i].classList.remove('on'); const n = b[(i + (e.key === 'ArrowDown' ? 1 : b.length - 1)) % b.length]; n.classList.add('on'); n.scrollIntoView({ block: 'nearest' }); }
});
$('people').addEventListener('click', e => {
  const k = e.target.closest('[data-pick]'); if (k) return pick(k.closest('.find').querySelector('input'), +k.dataset.pick);
  if (e.target.closest('[data-del]')) { const p = personOf(e.target); S.people = S.people.filter(x => x !== p); drawPeople(); changed(); }
});
$('add').addEventListener('click', () => { const p = { id: ++uid, mode: 'both', cap: 0, place: null }; S.people.push(p); S.example = false; drawPeople(); changed(); $('p' + p.id).focus(); });

// ---------- search controls
// Cruel is Full Westie plus the mystery tick box, so both light up together.
const option = () => S.bias === 'cruel' ? 'full' : S.bias;
const relight = () => { $('bias-' + option()).checked = true; $('west').checked = S.bias === 'cruel'; };
const setBias = (b, now) => { calm(); tries = 0; settle(); S.bias = b; relight(); pose(); changed(now); };
const drawBias = () => { $('bias').innerHTML = Object.entries(BIAS).map(([k, v]) => `<label><input type="radio" name="bias" id="bias-${k}" value="${k}" ${option() === k ? 'checked' : ''}><span>${v}</span></label>`).join(''); $('west').checked = S.bias === 'cruel'; };
$('west').addEventListener('change', e => { setBias(e.target.checked ? 'cruel' : 'full'); if (e.target.checked) chaos(); });

// ---------- the meltdown: Westie turns to look at you, then loses the plot for about six seconds
const FACE = `<svg viewBox="0 0 120 130" class="stare">
<path class="fur back" d="M84 108q20 2 22-22q-18-2-26 14z"/><path class="fur" d="M34 74q-7 28 0 42h52q7-14 0-42z"/>
<path class="fur paw1" d="M36 104v14q0 8 9 8t9-8v-14z"/><path class="fur paw2" d="M66 104v14q0 8 9 8t9-8v-14z"/>
<g fill="none" stroke-linecap="round"><path d="M36 79Q60 95 84 79" stroke="var(--furline)" stroke-width="13"/><path d="M36 79Q60 95 84 79" stroke="var(--mango)" stroke-width="7.5"/></g><circle cx="60" cy="97" r="6" fill="var(--mango)" stroke="var(--furline)" stroke-width="3"/>
<path class="fur" d="M30 34L26 6L46 20Q60 14 74 20L94 6L90 34l8 10l-8 5l5 11l-11 2l-3 10l-11-2l-10 10l-10-10l-11 2l-3-10l-11-2l5-11l-8-5z"/><path d="M31 23l-1-10l9 8zM89 23l1-10l-9 8z" fill="#f7a8c4"/>
<g fill="#ff4d5e" stroke="var(--furline)" stroke-width="2.6" stroke-linejoin="round"><path d="M40 19Q33 9 39-1Q41 9 49 16z"/><path d="M80 19Q87 9 81-1Q79 9 71 16z"/></g>
<g fill="#fff" stroke="#2b1840" stroke-width="2.6"><circle cx="46" cy="42" r="9.5"/><circle cx="74" cy="42" r="9.5"/></g><g fill="#2b1840"><circle class="p1" cx="46" cy="45.500" r="4.6"/><circle class="p2" cx="74" cy="45.500" r="4.6"/></g>
<path d="M47 60q13 7 26 0q2 16-13 16t-13-16z" fill="#7a1f45" stroke="#2b1840" stroke-width="2.6" stroke-linejoin="round"/>
<path class="lick" d="M53 65h14v15q0 8-7 8t-7-8z" fill="#ff7fae" stroke="#2b1840" stroke-width="2.2"/><ellipse cx="60" cy="54" rx="7.5" ry="5.4" fill="#2b1840"/></svg>`;
// The ragdoll's turn: same rig, so the same animation plays
const CATFACE = `<svg viewBox="0 0 120 130" class="stare">
<path class="fur seal back" d="M84 110q34 2 32-32q-4-14-16-6q4 18-20 24z"/><path class="fur cream" d="M34 74q-7 28 0 42h52q7-14 0-42z"/>
<path class="brown" d="M88 80q-3 16 0 33q-12-4-12-16q0-12 12-17z"/><path class="fur cream paw1" d="M36 104v14q0 8 9 8t9-8v-14z"/><path class="fur cream paw2" d="M66 104v14q0 8 9 8t9-8v-14z"/>
<g fill="none" stroke-linecap="round"><path d="M36 79Q60 95 84 79" stroke="var(--furline)" stroke-width="13"/><path d="M36 79Q60 95 84 79" stroke="var(--bus)" stroke-width="7.5"/></g><circle cx="60" cy="97" r="6" fill="var(--mango)" stroke="var(--furline)" stroke-width="3"/>
<path class="fur seal" d="M24 40L22 4L52 20zM96 40L98 4L68 20z"/><path d="M30 25l-1-12l12 8zM90 25l1-12l-12 8z" fill="#f7a8c4"/>
<path class="fur cream" d="M60 14q37 0 40 30l8 8l-10 4l4 9l-13 1q-10 12-29 12t-29-12l-13-1l4-9l-10-4l8-8q3-30 40-30z"/><path class="sealflat" d="M25 43q3-22 30-26l-4 22q-3 16-15 18q-11-2-11-14zM95 43q-3-22-30-26l4 22q3 16 15 18q11-2 11-14z"/><path class="brown" d="M54.500 18q-11 1-19 8q10 1 16.500 7zM65.500 18q11 1 19 8q-10 1-16.500 7z"/>
<g fill="#ff4d5e" stroke="var(--furline)" stroke-width="2.6" stroke-linejoin="round"><path d="M46 17Q39 7 45-3Q47 7 55 14z"/><path d="M74 17Q81 7 75-3Q73 7 65 14z"/></g>
<g fill="#8fd2fb" stroke="#2b1840" stroke-width="2.6"><circle cx="46" cy="42" r="9.5"/><circle cx="74" cy="42" r="9.5"/></g><g fill="#2b1840"><circle class="p1" cx="46" cy="45.500" r="4.6"/><circle class="p2" cx="74" cy="45.500" r="4.6"/></g>
<path d="M47 60q13 7 26 0q2 16-13 16t-13-16z" fill="#7a1f45" stroke="#2b1840" stroke-width="2.6" stroke-linejoin="round"/>
<path class="lick" d="M53 65h14v15q0 8-7 8t-7-8z" fill="#ff7fae" stroke="#2b1840" stroke-width="2.2"/><path d="M54 52h12l-6 7z" fill="#f2708f" stroke="#2b1840" stroke-width="2.2" stroke-linejoin="round"/></svg>`;
// ---------- dog or cat: only the drawings and the words change, never the results
const isCat = () => S.pet === 'cat', chant = n => Array(n).fill(isCat() ? 'meowest' : 'west').join(' ');
const MEOW = [['West side best side', 'Purrrfect. West side best side'], ['As west as Westie can drag you.', "As west as Kitty will allow."], ['Just a small tug to the West.', 'Slipping east a bit, but still west enough.'], ['Shiok!', 'Purr.'],
  ['friends to fetch', 'friends to ignore'], ['Fair ran away.', 'Kitty pushed Fair off the ledge.'], ['pulled until no breath', 'pulled a bit, then lay down'], [/\bWestie (?=needs|will|pulled|only|already)/, 'Kitty ']];
const meow = text => isCat() ? MEOW.reduce((s, [a, b]) => s.replace(a, b), text) : text;
function dress() {
  document.documentElement.dataset.pet = S.pet; document.querySelector(`#pet [value=${S.pet}]`).checked = true;
  $('chant').textContent = chant(isCat() ? 4 : 6); pose();
}
$('pet').addEventListener('change', e => { S.pet = e.target.value; dress(); if (!M) return; calm(); tries = 0; settle(); relight(); save(); pose(); speak(); drawSpots(); });
let cues = [];
function calm() { cues.forEach(clearTimeout); cues = []; $('chaos')?.remove(); $('dog').style.visibility = ''; }
function chaos() {
  calm(); if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const at = (ms, f) => cues.push(setTimeout(f, ms));
  at(560, () => {                                // first he trots to his spot in the West
    const box = $('dog').getBoundingClientRect(), W = innerWidth, H = innerHeight, LONG = 6000, stage = document.createElement('div');
    stage.id = 'chaos'; stage.setAttribute('aria-hidden', 'true'); stage.innerHTML = isCat() ? CATFACE : FACE; document.body.append(stage); $('dog').style.visibility = 'hidden';
    const dog = stage.firstChild, small = $('yard').getBoundingClientRect().width / 350, hx = box.left + 52 * small, hy = box.top + box.height - 60 * small, big = Math.min(W / 95, H / 100), mid = Math.min(W, H) / 210;
    const k = (offset, x, y, size, turn = 0, wide = 1, tall = 1, easing = 'ease-in-out') => ({ offset, easing, transform: `translate(${x - 60}px,${y - 65}px) rotate(${turn}deg) scale(${size * wide},${size * tall})` });
    dog.animate([
      k(0, hx, hy, small, 0, .1), k(.03, hx, hy, small), k(.13, hx, hy, small, 0, 1, 1, 'ease-in'),                      // turns, and stares
      k(.17, hx, hy, small, 0, 1.25, .75), k(.24, W / 2, H * .5, big, -5, 1, 1, 'ease-out'), k(.27, W / 2, H * .52, big, -5, 1.16, .88),     // face into the screen
      k(.33, W / 2 - 10, H * .5, big, 7), k(.4, W / 2 + 10, H * .53, big * 1.12, -9), k(.47, W / 2, H * .5, big, 6, 1, 1, 'ease-in'),          // licks the glass
      k(.53, W * .86, H * .84, mid, 200, 1.2, .8), k(.59, W * .14, H * .16, mid, -160, .8, 1.2), k(.65, W * .84, H * .2, mid, 260, 1.2, .8),   // zoomies
      k(.71, W * .3, H * .86, mid, -200, .8, 1.2), k(.78, W * .9, H * .5, mid * 1.3, 0, 1, 1, 'ease-in'),
      k(.83, 34, H * .5, mid * 1.6, 0, .34, 1.4, 'linear'), k(.88, 34, H * .52, mid * 1.6, 0, .34, 1.4), k(.94, 40, H * .72, mid * 1.4, -14, .5, 1.25),  // splat, into the West
      k(1, hx, hy, small, 0)], { duration: LONG, fill: 'both' });
    at(LONG * .15, () => dog.classList.remove('stare'));
    at(LONG * .26, () => dog.classList.add('slurp')); at(LONG * .48, () => dog.classList.remove('slurp'));
    const shout = (x, y, n) => { for (let i = 0; i < n; i++) {
      const w = document.createElement('span'), a = Math.random() * 6.28, far = 120 + Math.random() * Math.max(W, H) * .45, r = Math.random() * 80 - 40; w.className = 'word'; w.textContent = isCat() ? 'meow' : 'west'; stage.append(w);
      w.animate([{ transform: `translate(${x - 35}px,${y - 17}px) scale(.3)`, opacity: 1 }, { opacity: 1, offset: .7 }, { transform: `translate(${x - 35 + Math.cos(a) * far}px,${y - 17 + Math.sin(a) * far}px) rotate(${r}deg) scale(1.4)`, opacity: 0 }], { duration: 1100, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'both' });
    } };
    at(LONG * .53, () => shout(W * .86, H * .84, 5)); at(LONG * .59, () => shout(W * .14, H * .16, 5)); at(LONG * .65, () => shout(W * .84, H * .2, 5)); at(LONG * .71, () => shout(W * .3, H * .86, 5));
    at(LONG * .83, () => { shout(30, H * .5, 12); document.querySelector('header').animate([0, -14, -1, -9, -1, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 420 }); });
    at(LONG, () => { calm(); $('yard').classList.remove('happy'); void $('yard').getBoundingClientRect(); $('yard').classList.add('happy'); });
  });
}
// Fair is allowed, but Westie makes you mean it: it runs away twice, then gives in.
const GUILT = [["Don't you feel bad for making your westie besties travel so far for you? :\u2060(", 'Fair ran away. Press it again if you really mean it.'], ['Westie already told everyone in Jurong you were coming.', 'One more press and Fair is yours.']];
let tries = 0, home;
const fairBtn = () => $('bias-fair').parentNode;
function settle() { clearTimeout(home); const b = fairBtn(); b.classList.remove('loose'); b.style.transform = ''; }
function dodge() {
  calm();
  const [joke, fact] = GUILT[tries++], b = fairBtn(), w = $('bias').offsetWidth;
  b.classList.add('loose'); b.style.transform = isCat() ? (tries === 1 ? 'translate(-6px,60px) rotate(16deg)' : `translate(${-w * .5}px,62px) rotate(-13deg)`) : tries === 1 ? 'translate(-8px,-74px) rotate(7deg)' : `translate(${-w * { lean: .69, full: .3, cruel: .4 }[S.bias]}px,-104px) rotate(-8deg)`;
  $('yard').dataset.mood = 'fair'; $('yard').classList.remove('happy');
  $('bubble').className = 'bubble big'; $('bubble').innerHTML = `<p class="joke">${esc(meow(joke))}</p><p class="fact">${esc(meow(fact))}</p>`;
  clearTimeout(home); home = setTimeout(() => { tries = 0; settle(); relight(); pose(); speak(); }, 12000);
}
$('bias').addEventListener('change', e => {
  if (e.target.value === 'fair' && tries < GUILT.length) { e.target.checked = $('west').checked = false; dodge(); return; }   // nothing stays lit during the chase
  setBias(e.target.value);
});
// Phones: nothing is worked out until Calculate is pressed, and any change clears the old answer.
$('go').addEventListener('pointerdown', e => e.preventDefault());   // keeps the cursor in a half-typed place, so it isn't lost
$('go').addEventListener('click', async () => {
  const typed = document.activeElement;
  if (typed.dataset.f === 'place' && typed.value.trim() && typed.value !== personOf(typed).place?.label) {
    const r = await search(typed.value); if (!Array.isArray(r)) { $('need').textContent = r; return; }
    found = r; pick(typed, 0);
  } else typed.blur?.();
  if (S.people.filter(p => p.place).length < 2) { $('need').textContent = 'Add places for at least two people first.'; return; }
  $('go').textContent = 'Calculating…'; changed(true);
  setTimeout(() => { $('go').textContent = 'Calculate'; $('h-where').focus({ preventScroll: true }); $('h-where').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); }, 60);
});
phone.addEventListener('change', () => { if (D && !out) phone.matches ? wait() : find(); });
function wait() { out = null; sel = 0; who = null; ready = S.people.filter(p => p.place); document.body.classList.remove('done'); speak(); }

// ---------- results
let ready = [];
// People have no names: each one is called after the place they start from.
const from = p => p.place ? p.place.label.replace(/ (MRT|LRT)$/, '') : '';
const nm = p => { const n = from(p), twins = S.people.filter(q => from(q) === n); return !n ? 'Person ' + (S.people.indexOf(p) + 1) : twins.length > 1 ? n + ' ' + (twins.indexOf(p) + 1) : n; };
function changed(now) { if (tries) { tries = 0; settle(); drawBias(); pose(); } save(); $('need').textContent = ''; clearTimeout(changed.t); if (phone.matches && !now) return wait(); $('note').innerHTML = '<p class="soft">Working out trips…</p>'; changed.t = setTimeout(find, 30); }
function find() {
  ready = S.people.filter(p => p.place); sel = 0; who = null; out = null; const note = [];
  if (ready.length >= 2) {
    out = M.meet(ready, 'min', ...when(), 5, false, S.bias);
    if (!out.spots.length) note.push('No shared spot can be reached by everyone. Try switching someone to Both.');
    else if (out.over) note.push('Nothing fits everyone\'s walking limit. These are the closest matches, and the walks that go over are marked.');
    if (S.bias === 'cruel' && out.spots.length) {
      if (!out.west.found) note.push(`No West spot works for this group, so the top result is ${nameAt(out.spots[0].t)}.`);
      const spared = ready.filter((p, k) => out.west.spared?.[k]); if (spared.length) note.push(`${list(spared.map(nm))} ${spared.length > 1 ? 'are' : 'is'} spared the long walk, because of the walking or bus choice.`);
    }
  } else note.push('Add places for at least two people.');
  const missing = S.people.filter(p => !p.place); if (missing.length && ready.length >= 2) note.push(`${missing.map(nm).join(' and ')} ${missing.length > 1 ? 'are' : 'is'} left out until you add a place.`);
  $('note').innerHTML = note.map(n => `<p class="note">${esc(n)}</p>`).join('');
  document.body.classList.add('done'); speak(); drawSpots(); light(true);
}

// ---------- Westie: the dog, the leash, the speech bubble and the honest cost
const nameAt = t => D.stations[t].n, list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
function pose() {
  // the dog pulls west on a leash; the cat has a hand from the East instead, which follows its mood (see index.html)
  const [x, r, sag] = isCat() && S.bias !== 'cruel' ? [{ fair: 200, lean: 104, full: 12 }[S.bias], 0, 0] : { fair: [198, 0, 34], lean: [116, -4, 10], full: [14, -9, 0], cruel: [-3, -4, 0] }[S.bias];
  // the leash starts at the back of the collar, which moves when the dog leans
  const a = r * Math.PI / 180, nx = x + 46 + 23 * Math.cos(a) + 35 * Math.sin(a), ny = 104 + 23 * Math.sin(a) - 35 * Math.cos(a);
  $('yard').dataset.pose = S.bias; $('yard').dataset.mood = S.bias === 'fair' ? 'boo' : S.bias; $('dog').style.transform = `translateX(${x}px)`; $('body').style.transform = `rotate(${r}deg)`;
  $('leash').setAttribute('d', S.bias === 'cruel' ? `M${nx} ${ny}q26 -2 34 22l7 -4M328 60q-30 12 -36 40l-8 -2` : `M${nx} ${ny}Q${(nx + 328) / 2} ${64 + sag} 328 60`); $('yard').style.setProperty('--x', x + 'px'); $('claws').setAttribute('d', S.bias === 'cruel' ? '' : `M4 118H${x + 3}M8 121H${x + 24}`); $('bubble').style.setProperty('--tip', (x + 36) / 3.5 + '%');
}
// Minutes against the fair pick, using the same rounded times the page shows.
function cost(s) {
  const fair = out.west.fair, made = s.made || [], some = made.includes(true); if (s.t === fair.t && !some) return 'Nobody travels extra here.';
  const why = s.t === fair.t ? 'on foot' : M.isWest(s.t) && !M.isWest(fair.t) ? 'for the West' : out.west.share && s === out.spots[0] ? 'for the Westies' : D.stations[s.t].m ? 'for the mall' : 'for this spot';
  const d = s.trips.map((t, k) => [nm(ready[k]), Math.round(t.min) - Math.round(fair.trips[k].min)]), more = d.filter(x => x[1] > 0), less = d.filter(x => x[1] < 0);
  return (more.length ? list(more.map(([n, m], i) => i ? `the ${n} bestie ${m} min more` : `The ${n} bestie travels ${m} min more`)) + ` ${why}.` : `Nobody travels longer ${why}.`)
    + (less.length ? ' ' + list(less.map(([n, m], i) => i ? `the ${n} bestie ${-m} min` : `The ${n} bestie saves ${-m} min`)) + '.' : '')
    + (some ? ' ' + ready.map((p, k) => made[k] ? `The ${nm(p)} bestie walks ${metres(s.trips[k].walk)}.` : '').filter(Boolean).join(' ') : '');
}
// The mystery box: everything done to each person who doesn't live in the West, ticked off one by one.
const PAW = '<svg class="tick" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12"/><g class="paw"><ellipse cx="12" cy="15.500" rx="4.4" ry="3.6"/><circle cx="6.400" cy="11.500" r="1.8"/><circle cx="9.900" cy="7.900" r="1.9"/><circle cx="14.100" cy="7.900" r="1.9"/><circle cx="17.600" cy="11.500" r="1.8"/></g></svg>';
const TICK = '<svg class="tick" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12"/><path d="M6.500 12.500l3.800 3.800l7.200-8"/></svg>';
function punished(s) {
  const fair = out.west.fair, goal = nameAt(s.t), rows = s.trips.map((t, k) => {
    const d = Math.round(t.min) - Math.round(fair.trips[k].min), p = s.pain?.[k], one = t.legs[0], last = t.legs[t.legs.length - 1], who = `The ${nm(ready[k])} bestie`;
    if (M.isWestie(ready[k].place)) return { who, ok: `Lives in the West. No punishment${d < 0 ? `, and saves ${-d} min` : d > 0 ? `, but travels ${d} min longer` : ''}.` };
    const did = [`Comes ${t.km.toFixed(t.km < 10 ? 1 : 0)} km to ${goal}`];
    if (d > 0) did.push(`Spends ${d} extra min travelling`);
    if (p?.foot) did.push(one.kind === 'walk' ? `No bus allowed. Walks ${metres(one.m)} to ${M.nameOf(one.b)} MRT` : 'No bus allowed');
    if (p?.early) did.push(`Kicked off one stop early at ${M.nameOf(last.a)}. Walks the last ${metres(last.m)}`);
    return { who, did };
  });
  return `<div class="pain"><h3>Punished for not living in the West</h3>${rows.sort((a, b) => !a.did - !b.did).map(r => `<div><b>${esc(r.who)}</b>${r.did ? `<ul>${r.did.map(x => `<li>${isCat() ? PAW : TICK}<span>${esc(x)}</span></li>`).join('')}</ul>` : `<p>${esc(r.ok)}</p>`}</div>`).join('')}</div>`;
}
const longest = s => `longest trip ${mins(s.max)}`;
// The bubble opens with the place, except Clementi: the owner doesn't want it shouted.
const shout = t => nameAt(t) === 'Clementi' ? '' : nameAt(t) + '! ';
// Westie's face follows where you are meeting, and must match the words in speak(). In the West: overjoyed. Near it: overjoyed on Full Westie, content on Lean West, sad if a pull failed. Far away, or Fair: grumpy. Nobody to pull, or all Easties: content.
const allEast = () => ready.length > 0 && ready.every(p => p.place.p[0] > 103.9);
const moodAt = t => { const v = M.vibe(t), w = out?.west; return S.bias === 'cruel' && M.isWest(t) ? 'cruel' : v === 'west' ? 'full' : S.bias === 'fair' ? 'boo' : S.bias === 'cruel' ? (v === 'near' ? 'fair' : 'boo') : allEast() ? 'lean' : v === 'far' ? 'boo' : w?.found ? S.bias : w?.why === 'nobody' ? 'lean' : 'fair'; };
const face = t => `<svg class="face" data-mood="${moodAt(t)}" viewBox="-1 -5 84 76" aria-hidden="true">${[...$('body').querySelector(isCat() ? '.cat-art' : '.dog-art').children].filter(g => g.matches('.mood,ellipse,.hd') || g.querySelector('.mood')).map(g => g.outerHTML).join('')}</svg>`;
const NUDGE = 'Leaning west, not bad. Next time go further west a bit, can?';
function speak() {
  const w = out?.west, first = out?.spots[0], east = allEast(), bubble = $('bubble'); let joke, fact = '';
  const vibe = first && M.vibe(first.t); if (first) $('yard').dataset.mood = moodAt(first.t);
  $('yard').classList.remove('happy'); $('verdict').textContent = S.bias === 'cruel' ? chant(isCat() ? 4 : 6) : '';
  if (S.bias === 'cruel') {                      // west west west, and not a word more
    bubble.className = 'bubble west'; bubble.innerHTML = `<p aria-label="${chant(3)}">${chant(isCat() ? 12 : 27)}</p>`; return;
  }
  if (phone.matches && !out) {
    joke = { full: 'West side best side.', lean: 'Just a small tug to the West.', fair: 'Boo.' }[S.bias];
    fact = S.bias === 'fair' ? '' : 'Add where everyone starts, then press Calculate.';
  } else if (ready.length < 2) joke = 'Westie needs at least two friends to fetch.';
  else if (!first) { joke = 'Aiyo, nowhere works for everyone.'; fact = 'Try switching someone to Both.'; }
  else if (!w) joke = vibe === 'west' ? `${shout(first.t)}West side best side. Even Fair agrees.` : 'Boo.';
  else if (w.found && S.bias === 'full') {
    joke = `${M.isJurong(first.t) ? 'Jurong! ' : shout(first.t)}${vibe === 'near' ? 'As west as Westie can drag you. Everyone else must suffer.' : `West side best side. ${w.family ? 'All Westies, all happy.' : 'Everyone else must suffer.'}`}`; fact = cost(first);
  } else if (w.found) {
    const gotMall = D.stations[first.t].m && !D.stations[w.fair.t].m, free = first.t === w.fair.t, slow = first.trips.some((t, k) => Math.round(t.min) > Math.round(w.fair.trips[k].min));
    joke = vibe === 'near' ? shout(first.t) + (free ? NUDGE.replace('Leaning west', 'Already near the West') : NUDGE) : free ? `${shout(first.t)}Already in the West, no need to pull. Shiok!` : !slow ? `${shout(first.t)}West side, and nobody loses. Shiok!` : M.isWest(w.fair.t) ? `${shout(first.t)}${gotMall ? 'Still the West, but now got mall. Shiok!' : 'Still the West, just a small tug. Shiok!'}` : `${shout(first.t)}Small tug, and now it\'s the West. Shiok!`;
    fact = (w.boss >= 0 ? `The ${nm(ready[w.boss])} bestie is the most West, so gets first pick. ` : '') + cost(first) + (free ? '' : ` Fair pick: ${nameAt(w.fair.t)}${gotMall ? ' (no mall)' : ''}, ${longest(w.fair)}.`);
  } else {
    const n = w.nearest, need = n && Math.max(w.limit + 1, Math.round(n.max) - Math.round(w.fair.max));
    joke = east ? 'All Easties? Westie will nap. Enjoy the beach.' : w.why === 'nobody' ? 'No Westies here, so nothing to pull.' : S.bias === 'full' ? 'Westie pulled until no breath. The West is too far this time, sian.' : `Westie pulled, but the leash is only ${w.limit} min long.`;
    fact = (w.why === 'nobody' ? 'Westie only pulls when someone starts from the West.' : w.why === 'limit' ? `The nearest West spot, ${nameAt(n.t)}, makes the longest trip ${need} min longer. The limit is ${w.limit}.` : w.why === 'walk' ? 'Every West spot goes further over someone\'s walking limit.' : w.why === 'worse' ? 'Every West spot takes everyone at least 10 min longer than somewhere else.' : 'No West spot can be reached by everyone.')
      + (S.bias === 'full' ? ` So it's ${nameAt(first.t)}, ${longest(first)}.` : ` Showing the fair result: ${nameAt(first.t)}, ${longest(first)}.`);
  }
  if (w && vibe === 'far' && !east) { fact = (w.found ? `Meeting at ${nameAt(first.t)}. ` : w.why === 'nobody' ? 'No Westies here, so nothing to pull. ' : '') + fact; joke = 'Boo.'; }
  else if (w?.why === 'nobody' && vibe === 'west') { joke = `${shout(first.t)}West side best side, and no need to pull.`; }
  bubble.className = 'bubble' + (joke === 'Boo.' ? ' boo' : ''); joke = meow(joke); fact = meow(fact);
  if (out) $('verdict').textContent = joke;
  bubble.innerHTML = `<p class="joke">${esc(joke)}</p>${fact ? `<p class="fact">${esc(fact)}</p>` : ''}${first ? `<p class="acts"><a href="#h-where">See the routes</a></p>` : ''}`;
  if (vibe === 'west') { void $('yard').getBoundingClientRect(); $('yard').classList.add('happy'); }
}
const loud = () => S.bias === 'full' || S.bias === 'cruel';   // these two never mention the fair pick
const badge = s => !out.west ? '' : (M.isWest(s.t) ? '<span class="badge w">West side</span>' : !loud() && s.t === out.west.fair.t ? '<span class="badge">Fair pick</span>' : '');

// ---------- drawing the results
const mins = m => Math.round(m) + ' min', metres = m => m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km';
const buses = l => { const b = M.same(l, ...when()); return b.slice(0, 4).join(' / '); };
const legs = t => t.legs.map(l => { if (l.kind === 'walk') return l.m < 30 ? '' : `<span class="foot">walk ${metres(l.m)}</span>`; const i = M.info(l); return i.kind === 'bus' ? `<span class="code b">Bus ${esc(buses(l))}</span>` : `<span class="code" style="background:${COLOR[i.key]};${i.key === 'CC' ? 'color:#241600' : ''}">${esc(i.name)}</span>`; }).filter(Boolean).join('<span class="foot">›</span>') || '<span class="foot">Already there</span>';
const steps = (t, goal) => `<ol>${t.legs.map(l => { if (l.kind === 'walk') return l.m < 30 ? '' : `<li>Walk ${metres(l.m)} to ${esc(M.nameOf(l.b))}</li>`; const i = M.info(l); return `<li>${i.kind === 'bus' ? 'Bus ' + esc(buses(l).replaceAll(' / ', ' or ')) : esc(i.name)} from ${esc(i.from)} to ${esc(i.to)}, ${i.stops} stop${i.stops > 1 ? 's' : ''}, about ${mins(l.ride)} plus ${mins(l.wait)} to get to it and wait</li>`; }).join('')}</ol>`;
function less(p, t, trip, k) {
  const x = M.easier(p, t, trip, ...when(), false); if (!x) return '';
  const d = Math.round(x.min) - Math.round(trip.min);
  return `<div class="less"><b>Less walking</b><span class="legs">${legs(x)}</span><span class="soft">${mins(x.min)}${d > 0 ? `, ${d} min longer` : d < 0 ? `, ${-d} min faster` : ', same time'}, walks ${metres(x.walk)} instead of ${metres(trip.walk)}</span><button type="button" data-less="${k}" data-cap="${x.cap}">Use this from ${esc(nm(p))}</button></div>`;
}
function drawSpots() {   // the open card leads with the meeting place, then how each person gets there
  $('spots').innerHTML = !out ? '' : out.spots.map((s, i) => { const T = D.stations[s.t], on = i === sel;
    const codes = `<span class="codes">${T.c.filter(c => /\d/.test(c)).map(code).join('')}</span>`, mall = `<span class="soft">${esc((T.m || []).slice(0, 2).join(', ')) || 'No major mall listed'}</span>`;
    return `${i === 1 ? '<h3>Other places to meet</h3>' : ''}<article class="spot ${on ? 'on' : ''}"><button class="head" type="button" data-spot="${i}" aria-expanded="${on}">${on
      ? `${face(s.t)}<span class="hero"><span class="meet">${i ? 'Or meet at' : 'Everyone meets at'}</span><b>${esc(T.n)}</b><span>${codes}${badge(s)}</span>${mall}<span><strong>${mins(s.max)}</strong> longest trip</span></span>`
      : `${badge(s)}<span><b>${esc(T.n)}</b>${codes}</span><span class="big">${mins(s.max)}</span>${mall}<span class="soft" style="text-align:right">longest trip</span>`}</button>
      ${on && out.west && (M.isWest(s.t) || s.made?.includes(true) || i === 0 && out.west.found && s.t !== out.west.fair.t) ? S.bias === 'cruel' && ready.some(p => !M.isWestie(p.place)) ? punished(s) : `<p class="cost">${esc(cost(s))}</p>` : ''}${on ? '<h3>How each person gets there</h3>' + s.trips.map((t, k) => { const p = ready[k], lim = +p.cap || 0, over = out.over && t.walk > (lim || 1500) + 1; return `<button class="who ${who === k ? 'on' : ''}" type="button" data-who="${k}" aria-pressed="${who === k}"><span class="row"><span><span class="soft">From</span> <b>${esc(nm(p))}</b></span><b>${mins(t.min)}</b></span><span class="range">${t.rides ? 'worst case ' + mins(s.other[k]) : ''}</span><span class="legs">${legs(t)}</span>
        <span class="soft">${t.km.toFixed(1)} km, ${t.rides > 1 ? (t.rides - 1) + ' change' + (t.rides > 2 ? 's' : '') : 'no changes'}, ${over ? `<span class="over">walks ${metres(t.walk)}, over the ${metres(lim || 1500)} limit</span>` : `walks ${metres(t.walk)}`}</span>${who === k ? steps(t) : ''}</button>${less(p, s.t, t, k)}`; }).join('') : ''}</article>`; }).join('');
}
$('spots').addEventListener('click', e => {
  const u = e.target.closest('[data-less]'); if (u) { const p = ready[+u.dataset.less]; if (p.mode === 'mrt') p.mode = 'both'; p.cap = +u.dataset.cap; drawPeople(); changed(true); return; }
  const s = e.target.closest('[data-spot]'), w = e.target.closest('[data-who]');
  if (s) { sel = +s.dataset.spot; who = null; } else if (w) who = who === +w.dataset.who ? null : +w.dataset.who; else return;
  drawSpots(); light(true); (s ? $('spots').querySelector(`[data-spot="${sel}"]`) : $('spots').querySelector(`[data-who="${w.dataset.who}"]`)).focus({ preventScroll: true });
});

// ---------- map
let map, base, lit, tags, ro;
const ll = p => [p[1], p[0]], div = (cls, text) => L.divIcon({ className: '', iconSize: [0, 0], html: `<span class="${cls}">${esc(text)}</span>` });
function drawBase() {
  base.clearLayers(); const o = { interactive: false };
  L.polygon(D.land.map(s => [WestieEngine.decode(s).map(ll)]), { ...o, stroke: false, fillColor: css('--land'), fillOpacity: 1 }).addTo(base);
  L.polyline(roads, { ...o, color: css('--road'), weight: 1.2, smoothFactor: 1.5 }).addTo(base);
  for (const [, k, ids] of D.rail) L.polyline(ids.map(i => ll(D.stations[i].p)), { ...o, color: COLOR[k], weight: k === 'LR' ? 2 : 3.5, opacity: .3 }).addTo(base);
  for (const s of D.stations) L.circleMarker(ll(s.p), { ...o, radius: 2, stroke: false, fillColor: css('--soft'), fillOpacity: .6 }).addTo(base);
}
let roads; const SG = [[1.205, 103.6], [1.475, 104.045]];
const wholeIsland = () => { if (!map.getSize().x) return; map.options.minZoom = 0; const z = map.options.minZoom = map.getBoundsZoom(SG); map.fire('zoomlevelschange'); if (map.getZoom() < z) map.setZoom(z, { animate: false }); };   // furthest out: all of Singapore just fits
// One finger on a touch screen always scrolls the page; two fingers move or zoom the map. In the phone layout the mouse wheel scrolls the page too.
const touch = matchMedia('(pointer:coarse)');
function grip() { map.dragging[touch.matches ? 'disable' : 'enable'](); map.scrollWheelZoom[phone.matches ? 'disable' : 'enable'](); }
function startMap() {
  map = L.map('map', { preferCanvas: true, trackResize: false, zoomSnap: .125, maxZoom: 17, zoomControl: false, maxBounds: SG, maxBoundsViscosity: 1 }).setView([1.345, 103.83], 11); grip(); touch.addEventListener('change', grip); phone.addEventListener('change', grip);
  L.control.zoom({ position: 'topright' }).addTo(map); map.attributionControl.setPrefix(false).addAttribution('Bus data © LTA');
  roads = D.segs.map(s => WestieEngine.decode(s[3]).map(ll)).filter((r, i) => r.length > 2 || D.segs[i][2] < 1500);
  base = L.layerGroup().addTo(map); lit = L.layerGroup().addTo(map); tags = L.layerGroup().addTo(map); drawBase();
  map.on('moveend', names); let wide = map.getSize().x; ro = new ResizeObserver(() => { map.setMaxBounds(null);   // no nudging back inside Singapore halfway through a resize
    map.stop(); map.invalidateSize({ animate: false }); wholeIsland(); if (Math.abs(map.getSize().x - wide) > 40) { wide = map.getSize().x; light(true, true); } map.setMaxBounds(SG); }); wholeIsland(); ro.observe($('map'));
  const re = () => { drawBase(); light(false); }; new MutationObserver(re).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', re);
}
function names() { tags.clearLayers(); if (map.getZoom() < 13) return; const b = map.getBounds(), goal = out?.spots[sel]?.t, starts = ready.map(p => p.place.station); D.stations.forEach((s, i) => { if (i !== goal && !starts.includes(i) && b.contains(ll(s.p))) L.marker(ll(s.p), { icon: div('tag', s.n), interactive: false, keyboard: false }).addTo(tags); }); }
let opened = false;   // the first fit never glides: in a background tab the glide runs late and undoes a later fit
function light(fit, still) {
  if (!map) return; lit.clearLayers(); const spot = out?.spots[sel], all = [];
  if (spot) spot.trips.forEach((t, k) => { if (who !== null && who !== k) return;
    for (const l of t.legs) {
      const pts = M.path(l, ready[k].place.p).map(ll); all.push(...pts); const o = { interactive: false, lineCap: 'round', lineJoin: 'round' };
      if (l.kind === 'walk') { L.polyline(pts, { ...o, color: css('--ink'), weight: 4, dashArray: '1 7' }).addTo(lit); continue; }
      const i = M.info(l), bus = i.kind === 'bus';
      L.polyline(pts, { ...o, color: css('--case'), weight: 10 }).addTo(lit); L.polyline(pts, { ...o, color: bus ? css('--bus') : COLOR[i.key], weight: 6 }).addTo(lit);
      for (const e of [pts[0], pts[pts.length - 1]]) L.circleMarker(e, { interactive: false, radius: 4.5, color: css('--ink'), weight: 2, fillColor: css('--land'), fillOpacity: 1 }).addTo(lit);
      if (bus) L.marker(pts[pts.length >> 1], { icon: div('num', i.name), interactive: false, keyboard: false }).addTo(lit);
    } });
  ready.forEach((p, k) => { all.push(...(who === null || who === k ? [ll(p.place.p)] : [])); L.marker(ll(p.place.p), { icon: div('pin' + (who !== null && who !== k ? ' dim' : ''), nm(p)), interactive: false, keyboard: false }).addTo(lit); });
  if (spot) { const p = ll(D.stations[spot.t].p); all.push(p); L.marker(p, { icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<span class="pin goal"><small>Meet here</small>${esc(D.stations[spot.t].n)}</span>` }), interactive: false, keyboard: false, zIndexOffset: 1000 }).addTo(lit); }
  if (fit && all.length && map.getSize().x) { map.fitBounds(L.latLngBounds(all), { paddingTopLeft: [80, phone.matches ? 100 : 64], paddingBottomRight: [76, 26], maxZoom: 15, animate: opened && !still && !document.hidden && !matchMedia('(prefers-reduced-motion:reduce)').matches }); opened = true; } names();
}

// ---------- start
async function start() {
  try {
    const r = await fetch('data.json'); if (!r.ok) throw Error(r.status);
    const rd = r.body.getReader(), parts = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; $('status').textContent = `Loading the bus and MRT network… ${Math.round(n / 1024)} KB`; }
    D = JSON.parse(await new Blob(parts).text()); M = WestieEngine.create(D);
    load(); dress(); drawPeople(); drawBias(); $('go').disabled = false; pose(); $('status').textContent = 'Finds where friends in Singapore should meet, by MRT, bus or both.';
    if (self.L) startMap(); else $('map').textContent = 'The map couldn\'t load. The results below still work.';
    phone.matches ? wait() : find();
  } catch (e) { console.error(e); $('status').textContent = 'The bus and MRT data didn\'t load. Check your connection and reopen the page.'; $('bubble').innerHTML = '<p class="joke">Aiyo, Westie lost the map.</p><p class="fact">The bus and MRT data didn\'t load. Check your connection and reopen the page.</p>'; }
}
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start();
}
