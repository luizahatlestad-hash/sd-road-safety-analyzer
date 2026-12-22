// San Diego County Road Safety Analyzer, web version.
// safety_data.json is exported from traffic_models.py, so every number uses the Python tool's definitions.
const $ = id => document.getElementById(id);
const PDO = 18100, FIRST = 2014, LAST = 2022;
const NOT_PLACES = ['Missing location', 'San Diego County'];
const USERS = [['ped', 'People walking'], ['bike', 'People biking'], ['mc', 'People on motorcycles'], ['occ', 'People in vehicles and others']];
const num = v => Math.round(v).toLocaleString('en-US');
const pct = v => (v * 100).toFixed(1) + '%';
const cost = v => v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : `$${(v / 1e6).toFixed(1)}M`;
const change = (c, p) => p == null ? '' : p === 0 ? 'n/a' : `${c >= p ? '+' : '−'}${Math.abs((c - p) / p * 100).toFixed(1)}%`;
const title = s => s.toLowerCase().replace(/\b(\w)/g, m => m.toUpperCase()).replace(/\b(Av|Bl|Rd|St|Dr|Pkwy|Wy|Hwy)\b/g, m => m);
const causeLabel = c => /influence/i.test(c) ? 'DUI (alcohol or drugs)' : c;
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

let D, S = {view: 'county', year: LAST, city: 'Imperial Beach', scope: 'all', topn: 10}, map, dots, shapes;

// ---------- Selecting data ----------
const C = {y: 0, l: 1, crashes: 2, epdo: 3, ksiC: 4, ksiP: 5, killed: 6, ped: 7, bike: 8, mc: 9};
function rows() {
  const li = D.locations.indexOf(S.city);
  return D.cells[S.scope].filter(r => S.view === 'year' ? r[0] === S.year : S.view === 'city' ? r[1] === li : true);
}
function sum(rs) {
  const t = {crashes: 0, epdo: 0, ksiC: 0, ksiP: 0, killed: 0, ped: 0, bike: 0, mc: 0};
  rs.forEach(r => { for (const k in t) t[k] += r[C[k]]; });
  t.occ = t.killed - t.ped - t.bike - t.mc;
  return t;
}
const byKey = (rs, i) => { const m = new Map(); rs.forEach(r => m.set(r[i], [...(m.get(r[i]) || []), r])); return m; };
const place = () => S.view === 'city' ? S.city : 'San Diego County';
const period = () => S.view === 'year' ? `${S.year}` : `${FIRST}–${LAST}`;
const scopeName = () => S.scope === 'local' ? 'local roads' : 'all roads';

// ---------- Report builders (return data, so the page and the saved report agree) ----------
function topLocations(rs) {
  const total = sum(rs).epdo;
  return [...byKey(rs, 1)].map(([l, g]) => [D.locations[l], sum(g).epdo]).filter(x => !NOT_PLACES.includes(x[0]))
    .sort((a, b) => b[1] - a[1]).slice(0, S.topn).map(([n, v]) => ({name: n, value: v, share: v / total}));
}
function per1000(rs) {
  const years = new Set(rs.map(r => r[0])).size;
  return [...byKey(rs, 1)].map(([l, g]) => [D.locations[l], sum(g).epdo]).filter(x => D.population[x[0]])
    .map(([n, v]) => ({name: n, value: v / D.population[n] * 1000 / years, pop: D.population[n]})).sort((a, b) => b.value - a.value);
}
function topRoads() {
  const list = D.roads[S.scope][S.city] || [], total = sum(rows()).epdo;
  return list.slice(0, S.topn).map(([n, v]) => ({name: n, value: v, share: v / total}));
}
function ksiByYear() {
  const li = D.locations.indexOf(S.city), base = D.cells[S.scope].filter(r => S.view !== 'city' || r[1] === li);
  const m = byKey(base, 0), out = [];
  for (let y = FIRST; y <= LAST; y++) { const t = sum(m.get(y) || []); out.push({year: y, crashes: t.ksiC, people: t.ksiP, epdo: t.epdo}); }
  return out;
}
function causes() {
  const li = D.locations.indexOf(S.city), m = new Map();
  D.causeCells[S.scope].forEach(([y, l, c, n, k]) => {
    if (S.view === 'year' && y !== S.year) return; if (S.view === 'city' && l !== li) return;
    const v = m.get(c) || [0, 0]; v[0] += n; v[1] += k; m.set(c, v);
  });
  const ksiTotal = [...m.values()].reduce((t, v) => t + v[1], 0);
  return [...m].map(([c, [n, k]]) => ({cause: causeLabel(D.causes[c]), crashes: n, ksi: k, share: ksiTotal ? k / ksiTotal : 0}))
    .sort((a, b) => b.ksi - a.ksi || b.crashes - a.crashes).slice(0, S.topn);
}

// ---------- Drawing ----------
function bars(items, fmt, opts = {}) {
  const max = Math.max(...items.map(i => i.value), 1e-9);
  return `<div class="bars${opts.tone ? ' ' + opts.tone : ''}" role="table"><div class="br h" role="row"><span role="columnheader">${opts.label || 'Name'}</span><span></span><span class="n" role="columnheader">${opts.unit || ''}</span></div>${items.map((i, k) =>
    `<div class="br${opts.go ? ' go' : ''}" role="row"${opts.go ? ` tabindex="0" data-go="${esc(opts.go(i))}"` : ''}${i.tip ? ` data-tip="${esc(i.tip)}"` : ''}><span role="cell">${opts.rank ? `${k + 1}. ` : ''}${esc(i.name)}${i.extra ? `<small class="small">${i.extra}</small>` : ''}</span><span class="track"><i class="bar" style="width:${i.value / max * 100}%"></i></span><span class="n" role="cell">${fmt(i)}</span></div>`).join('')}</div>`;
}
function draw() {
  const rs = rows(), t = sum(rs);
  $('title').textContent = `${place()}, ${period()}, ${scopeName()}`;
  $('scopenote').textContent = S.scope === 'local' ? 'Local roads only: state highways and freeways, which Caltrans manages, are left out. These are the streets cities and the County can change directly.' : 'All roads, including state highways and freeways.';
  $('summary').innerHTML = [['Reported crashes', num(t.crashes)], ['People killed or seriously injured', num(t.ksiP), `in ${num(t.ksiC)} crashes`], ['People killed', num(t.killed)], ['Estimated cost', cost(t.epdo * PDO), 'societal cost, 2024 dollars']]
    .map(([a, b, c]) => `<div><dt>${a}</dt><dd>${b}${c ? `<small>${c}</small>` : ''}</dd></div>`).join('');

  // rankings
  if (S.view === 'city') {
    const r = topRoads();
    $('ranks').innerHTML = `<h2>Most dangerous roads in ${esc(S.city)}</h2><p class="note">Ranked by harm (EPDO) over ${FIRST}–${LAST}. Road names are as recorded in crash reports, so one road may appear under more than one name.</p>` +
      (r.length ? bars(r.map(x => ({...x, name: title(x.name), tip: `${title(x.name)}: ${num(x.value)} EPDO, ${pct(x.share)} of harm in ${S.city}`})), x => `${pct(x.share)} of harm`, {rank: true, label: 'Road', unit: 'Share', tone: 'ink'}) : '<p>No crashes found for this selection.</p>');
  } else {
    const a = topLocations(rs), b = per1000(rs).slice(0, S.topn);
    $('ranks').innerHTML = `<h2>Where harm is concentrated</h2><p class="note">Harm is measured in EPDO: crashes weighted by severity, where a fatal crash counts about 883 times a property-damage-only crash. The left list is total harm. The right list adjusts for population, so smaller places can be compared fairly. Select a place to see its roads.</p>
      <div class="two"><div><h3>Total harm</h3>${bars(a.map(x => ({...x, tip: `${x.name}: ${num(x.value)} EPDO, ${pct(x.share)} of harm`})), x => pct(x.share), {rank: true, label: 'Location', unit: 'Share', tone: 'ink', go: x => x.name})}</div>
      <div><h3>Harm per 1,000 residents, per year</h3>${bars(b.map(x => ({...x, extra: `${num(x.pop)} residents`, tip: `${x.name}: ${x.value.toFixed(1)} EPDO per 1,000 residents a year`})), x => x.value.toFixed(1), {rank: true, label: 'Location', unit: 'EPDO', tone: 'gray', go: x => x.name})}</div></div>`;
  }

  // KSI by year
  const k = ksiByYear(), km = Math.max(...k.map(x => x.people));
  $('ksi').innerHTML = `<div class="cols" style="--n:${k.length}" role="img" aria-label="${k.map(x => `${x.year}: ${x.people} people`).join(', ')}">${k.map(x =>
    `<div class="col${S.view !== 'year' || x.year === S.year ? ' on' : ''}" tabindex="0" data-year="${x.year}" data-tip="${x.year}: ${num(x.people)} people killed or seriously injured, in ${num(x.crashes)} crashes"><b>${num(x.people)}</b><i style="height:${x.people / km * 85}%"></i></div>`).join('')}</div>
    <div class="colx" style="--n:${k.length}">${k.map(x => `<span>${x.year}</span>`).join('')}</div>
    <p class="small">People killed or seriously injured each year${S.view === 'city' ? ` in ${esc(S.city)}` : ' in the county'}${S.view === 'year' ? `. ${S.year} is highlighted` : ''}. Select a year to see that year’s reports.</p>`;

  // causes
  const c = causes();
  $('causes').innerHTML = `<thead><tr><th>Rank</th><th>Cause</th><th class="r">All crashes</th><th class="r">KSI crashes</th><th class="r">Share of KSI</th></tr></thead><tbody>${c.map((x, i) =>
    `<tr><td>${i + 1}</td><td>${esc(x.cause)}</td><td class="r">${num(x.crashes)}</td><td class="r">${num(x.ksi)}</td><td class="r">${pct(x.share)}</td></tr>`).join('')}</tbody>`;

  // cost by year
  const ky = S.view === 'year' ? k.filter(x => x.year === S.year) : k;
  $('cost').innerHTML = bars(ky.map((x, i) => ({tip: `${x.year}: ${cost(x.epdo * PDO)} estimated cost`, name: String(x.year), value: x.epdo * PDO, prev: i ? ky[i - 1].epdo * PDO : (S.view === 'year' && x.year > FIRST ? k[k.indexOf(x) - 1].epdo * PDO : null)})),
    x => `${cost(x.value)}${x.prev != null ? `<small class="small">${change(x.value, x.prev)} vs year before</small>` : ''}`, {label: 'Year', unit: 'Cost', tone: 'gray', go: x => 'y' + x.name});

  // deaths
  const dd = USERS.map(([key, name]) => ({name, value: t[key], share: t.killed ? t[key] / t.killed : 0, tip: `${name}: ${num(t[key])} killed, ${t.killed ? pct(t[key] / t.killed) : ''} of all deaths`}));
  $('deaths').innerHTML = t.killed ? bars(dd, x => `${num(x.value)} · ${pct(x.share)}`, {label: 'How they were traveling', unit: 'Deaths'}) +
    `<p class="small">${num(t.killed)} people killed in total. Percentages may not add to 100 because of rounding. People walking and biking are the vulnerable road users defined in federal law.${t.killed < 20 ? ' Small numbers: one more or one fewer death changes these shares a lot.' : ''}</p>` : '<p>No traffic deaths recorded for this selection.</p>';

  drawMap();
  history.replaceState(null, '', '?' + new URLSearchParams({view: S.view, ...(S.view === 'year' ? {year: S.year} : {}), ...(S.view === 'city' ? {city: S.city} : {}), roads: S.scope}));
}

// ---------- Map ----------
const RAMP = [[60, '#f7dcd4'], [100, '#eeb1a3'], [150, '#dd7867'], [200, '#bd3f30'], [Infinity, '#7d1a12']];
function drawMap() {
  if (!map) return;
  const li = D.locations.indexOf(S.city), local = S.scope === 'local';
  dots.clearLayers();
  let n = 0;
  D.ksiPoints.forEach(([la, lo, y, fatal, isLocal, l]) => {
    if (local && !isLocal) return; if (S.view === 'year' && y !== S.year) return; if (S.view === 'city' && l !== li) return;
    n++; L.circleMarker([la, lo], {bubblingMouseEvents: false, radius: (fatal ? 3.4 : 2.1) * (S.view === 'city' ? 1 : .55), stroke: false, fillColor: fatal ? '#1e262b' : '#c8402f', fillOpacity: fatal ? .9 : .5}).bindTooltip(`${fatal ? 'Fatal' : 'Severe injury'} crash, ${y}<br>${esc(D.locations[l])}${isLocal ? ', local road' : ', state highway'}`).addTo(dots);
  });
  const rates = S.view === 'city' ? {} : Object.fromEntries(per1000(rows()).map(x => [x.name, x.value]));
  shapes.setStyle(f => {
    const name = f.properties.name, on = S.view === 'city' && name === S.city;
    return S.view === 'city' ? {fillOpacity: on ? .06 : 0, color: on ? '#1e262b' : '#9aa5ac', weight: on ? 2.5 : .8}
      : {fillColor: RAMP.find(r => (rates[name] || 0) < r[0])[1], fillOpacity: f.properties.name === 'Unincorporated' ? .18 : .6, color: '#fff', weight: 1};
  });
  shapes.eachLayer(l => l.setTooltipContent(`<b>${esc(l.feature.properties.name)}</b>${rates[l.feature.properties.name] != null && S.view !== 'city' ? `<br>${rates[l.feature.properties.name].toFixed(1)} EPDO per 1,000 residents a year` : ''}`));
  if (S.view === 'city') { const f = []; shapes.eachLayer(l => { if (l.feature.properties.name === S.city) f.push(l); }); if (f.length) map.fitBounds(f[0].getBounds(), {padding: [20, 20]}); }
  else map.fitBounds(shapes.getBounds(), {padding: [10, 10]});
  $('mapnote').textContent = `${num(n)} fatal and severe-injury crashes with a location${S.view === 'city' ? '' : '. Cities are shaded by harm per 1,000 residents'}. Click a city to see its roads.`;
  $('maplegend').innerHTML = `<h3>Crashes</h3><p><span class="sw dot" style="background:#1e262b"></span>Fatal</p><p><span class="sw dot" style="background:#c8402f;opacity:.7"></span>Severe injury</p>` +
    (S.view === 'city' ? '' : `<h3 style="margin-top:1rem">Harm per 1,000 residents a year</h3>${RAMP.map((r, i) => `<p><span class="sw" style="background:${r[1]}"></span>${i ? RAMP[i - 1][0] : 0}${r[0] === Infinity ? ' or more' : ` to ${r[0]}`}</p>`).join('')}<p class="small">Unincorporated areas are shaded as one, more lightly, because they cover most of the county’s land. Reservations have no population figure.</p>`);
}
function initMap(geo) {
  if (!window.L) { $('map').innerHTML = '<p style="padding:20px">The map library did not load. Everything else on the page still works.</p>'; return; }
  map = L.map('map', {preferCanvas: true, scrollWheelZoom: false});
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom: 17, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
  shapes = L.geoJSON(geo, {onEachFeature: (f, l) => { l.bindTooltip('', {sticky: true}); l.on('click', () => { if (D.locations.includes(f.properties.name)) { S.view = 'city'; S.city = f.properties.name; sync(); draw(); } }); }}).addTo(map);
  dots = L.layerGroup().addTo(map);
}

// ---------- Saved report (same layout idea as the Python tool's text report) ----------
function report() {
  const rs = rows(), t = sum(rs), line = '-'.repeat(64), pad = (s, n) => String(s).padEnd(n), lp = (s, n) => String(s).padStart(n);
  const out = [`${place()}, ${period()} (${scopeName()}): Full report`, '#'.repeat(64), '',
    `Reported crashes: ${num(t.crashes)}`, `People killed or seriously injured: ${num(t.ksiP)} (in ${num(t.ksiC)} crashes)`, `People killed: ${num(t.killed)}`, `Estimated cost: ${cost(t.epdo * PDO)}`, ''];
  if (S.view === 'city') {
    out.push('=== Most dangerous roads ===', line); topRoads().forEach((r, i) => out.push(pad(i + 1, 6) + pad(r.name, 30) + lp(num(r.value), 14) + lp(pct(r.share), 10)));
  } else {
    out.push('=== Top locations by total risk (EPDO) ===', line); topLocations(rs).forEach((r, i) => out.push(pad(i + 1, 6) + pad(r.name, 30) + lp(num(r.value), 14) + lp(pct(r.share), 10)));
    out.push('', '=== Top locations by risk per 1,000 residents (per year) ===', line); per1000(rs).slice(0, S.topn).forEach((r, i) => out.push(pad(i + 1, 6) + pad(r.name, 30) + lp(r.value.toFixed(1), 14)));
  }
  out.push('', '=== Killed or seriously injured (KSI) by year ===', line, pad('Year', 8) + lp('KSI crashes', 14) + lp('People KSI', 14));
  ksiByYear().filter(x => S.view !== 'year' || x.year === S.year).forEach(x => out.push(pad(x.year, 8) + lp(num(x.crashes), 14) + lp(num(x.people), 14)));
  out.push('', '=== Leading crash causes (ranked by KSI crashes) ===', line); causes().forEach((c, i) => out.push(pad(i + 1, 6) + pad(c.cause, 40) + lp(num(c.crashes), 10) + lp(num(c.ksi), 8)));
  out.push('', '=== Deaths by road user ===', line); USERS.forEach(([k, n]) => out.push(pad(n, 32) + lp(num(t[k]), 8) + lp(t.killed ? pct(t[k] / t.killed) : '', 10)));
  out.push(pad('Total deaths', 32) + lp(num(t.killed), 8), '', 'Source: SWITRS via SANDAG. Method: see the About section of the website.');
  return out.join('\n');
}

// ---------- Controls ----------
function sync() {
  document.querySelector(`[name=view][value=${S.view}]`).checked = true; document.querySelector(`[name=scope][value=${S.scope}]`).checked = true;
  $('yearpick').hidden = S.view !== 'year'; $('citypick').hidden = S.view !== 'city'; $('year').value = S.year; $('city').value = S.city; $('topn').value = S.topn;
}
fetch('safety_data.json').then(r => { if (!r.ok) throw Error('safety_data.json was not found next to index.html.'); return r.json(); }).then(d => {
  D = d;
  for (let y = LAST; y >= FIRST; y--) $('year').add(new Option(y, y));
  D.locations.filter(n => !NOT_PLACES.includes(n)).forEach(n => $('city').add(new Option(n, n)));
  $('weights').innerHTML = `<thead><tr><th>Severity</th><th class="r">Cost</th><th class="r">Weight</th></tr></thead><tbody>${Object.entries(D.crashCosts).reverse().map(([k, v]) => `<tr><td>${k}</td><td class="r">$${num(v)}</td><td class="r">${v === PDO ? 1 : '≈ ' + num(v / PDO)}</td></tr>`).join('')}</tbody>`;
  const q = new URLSearchParams(location.search);
  if (['county', 'year', 'city'].includes(q.get('view'))) S.view = q.get('view');
  if (+q.get('year') >= FIRST && +q.get('year') <= LAST) S.year = +q.get('year');
  if (D.locations.includes(q.get('city')) && !NOT_PLACES.includes(q.get('city'))) S.city = q.get('city');
  if (q.get('roads') === 'local') S.scope = 'local';
  $('controls').addEventListener('change', e => {
    const n = e.target.name || e.target.id;
    if (n === 'view') S.view = e.target.value; else if (n === 'scope') S.scope = e.target.value;
    else if (n === 'year') S.year = +e.target.value; else if (n === 'city') S.city = e.target.value; else if (n === 'topn') S.topn = +e.target.value;
    sync(); draw();
  });
  $('save').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([report()], {type: 'text/plain'}));
    Object.assign(document.createElement('a'), {href: url, download: `${place()}_${period()}_${scopeName()}.txt`.replace(/[ ,–]+/g, '_')}).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  // Selecting a row or bar opens that place or year
  const go = el => { const v = el.dataset.go, y = el.dataset.year; if (y || (v && v[0] === 'y')) { S.view = 'year'; S.year = +(y || v.slice(1)); } else if (D.locations.includes(v)) { S.view = 'city'; S.city = v; } else return; sync(); draw(); document.getElementById('title').scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'}); };
  document.addEventListener('click', e => { const el = e.target.closest('[data-go],[data-year]'); if (el) go(el); });
  document.addEventListener('keydown', e => { const el = e.target.closest && e.target.closest('[data-go],[data-year]'); if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go(el); } });
  // Tooltip for bars and rows
  const tip = $('tip'), show = (el, x, y) => { tip.textContent = el.dataset.tip; tip.hidden = false; const w = tip.offsetWidth; tip.style.left = Math.min(x + 14, innerWidth - w - 8) + 'px'; tip.style.top = (y + 16) + 'px'; };
  document.addEventListener('mousemove', e => { const el = e.target.closest && e.target.closest('[data-tip]'); if (el) show(el, e.clientX, e.clientY); else tip.hidden = true; });
  document.addEventListener('focusin', e => { const el = e.target.closest('[data-tip]'); if (el) { const r = el.getBoundingClientRect(); show(el, r.left, r.bottom - 10); } });
  document.addEventListener('focusout', () => tip.hidden = true);
  addEventListener('scroll', () => tip.hidden = true, {passive: true});
  sync();
  return fetch('cities.geojson').then(r => r.json()).then(initMap).catch(() => initMap(null)).finally(draw);
}).catch(e => { $('title').textContent = `The data did not load. ${e.message}`; });
