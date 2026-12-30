/** The sums and the words of a route. Nothing in here touches the page, so the tests can run all of it. */

const RAD = Math.PI / 180, EARTH = 6371008.8;
/** Points are [longitude, latitude], distances are metres and directions are degrees from north. */
export function apart([x1, y1], [x2, y2]) {
  const a = Math.sin((y2 - y1) * RAD / 2) ** 2 + Math.cos(y1 * RAD) * Math.cos(y2 * RAD) * Math.sin((x2 - x1) * RAD / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(a)));
}
export function towards([x1, y1], [x2, y2]) {
  const d = (x2 - x1) * RAD, y = Math.sin(d) * Math.cos(y2 * RAD), x = Math.cos(y1 * RAD) * Math.sin(y2 * RAD) - Math.sin(y1 * RAD) * Math.cos(y2 * RAD) * Math.cos(d);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}
/** How far to turn from one direction to another, from -180 to 180. */
export const turnBetween = (from, to) => ((to - from) % 360 + 540) % 360 - 180;

/* ---------- the route ---------- */

/** A change of street name, or a road that carries on, needs no sign of its own. The list of directions still shows it. */
const isQuiet = (type, side) => type === 'depart' || (/^(new name|continue|notification)$/.test(type) && (!side || side === 'straight'));

/** Where people drive on the left: by the country of a place, or by the clock here when there is none. The directions service says "right" even in Sydney. */
const LEFT = 'AG AI AU BB BD BM BN BS BT BW CC CK CX CY DM FJ FK GB GD GG GY HK ID IE IM IN JE JM JP KE KI KN KY LC LK LS MO MS MT MU MV MW MY MZ NA NF NP NR NU NZ PG PK PN SB SC SG SH SR SZ TC TH TK TL TO TT TV TZ UG VC VG VI WS ZA ZM ZW'.split(' ');
const LEFT_ZONES = /^(Australia|Europe\/(London|Dublin|Malta|Guernsey|Jersey|Isle_of_Man)|Asia\/(Tokyo|Kolkata|Calcutta|Singapore|Bangkok|Jakarta|Hong_Kong|Macau|Kuala_Lumpur|Brunei|Colombo|Karachi|Dhaka|Kathmandu|Katmandu|Nicosia)|Pacific\/(Auckland|Fiji|Port_Moresby)|Africa\/(Johannesburg|Nairobi|Harare|Maputo|Lusaka|Kampala|Dar_es_Salaam|Windhoek|Gaborone|Blantyre)|America\/(Jamaica|Nassau|Barbados|Port_of_Spain)|Indian\/Mauritius)(\/|$)/;
export const drivesLeft = (country, zone) => (country ? LEFT.includes(country.toUpperCase()) : LEFT_ZONES.test(zone || ''));
/** A roundabout shows it by itself: where people drive on the left they go round clockwise. Null when the piece is too short to tell. */
function clockwise(s) {
  if (!/^(roundabout|rotary)$/.test(s.maneuver.type)) return null; const c = s.geometry.coordinates; let sum = 0;
  for (let i = 2; i < c.length; i++) sum += turnBetween(towards(c[i - 2], c[i - 1]), towards(c[i - 1], c[i])); return Math.abs(sum) < 25 ? null : sum > 0;
}

/**
 * Turns the answer of the directions service (OSRM) into one line with a distance at every point, and a list of steps
 * that each know where on that line they start. Leaving a roundabout is part of going round it, so those two are one step.
 */
export function makeRoute(answer, left = false) {
  const line = [], at = [], steps = [];
  for (const leg of answer.legs) for (const s of leg.steps) {
    const m = s.maneuver;
    for (const p of s.geometry.coordinates) {
      const last = line[line.length - 1]; if (last && last[0] === p[0] && last[1] === p[1]) continue;
      at.push(last ? at[at.length - 1] + apart(last, p) : 0); line.push(p);
    }
    const before = steps[steps.length - 1];
    if (/^exit (roundabout|rotary)$/.test(m.type) && before && /^(roundabout|rotary)$/.test(before.type)) {
      before.length += s.distance; before.time += s.duration; before.name = s.name || before.name; before.ref = s.ref || before.ref; before.to = s.destinations || before.to; before.after = m.bearing_after;
      continue;
    }
    steps.push({
      type: m.type, side: m.modifier || '', exit: m.exit || 0, place: m.location, before: m.bearing_before, after: m.bearing_after,
      name: s.name || '', ref: s.ref || '', to: s.destinations || '', exits: s.exits || '', left: clockwise(s) ?? (left || s.driving_side === 'left'), length: s.distance, time: s.duration,
      lanes: s.intersections?.[0]?.lanes || [], quiet: isQuiet(m.type, m.modifier),
    });
  }
  // The service measures along the road and this line is measured straight from point to point, so each step is looked up on the line.
  let from = 0; const end = at[at.length - 1] || 0;
  steps.forEach((s, i) => { if (i === steps.length - 1) { s.start = end; return; } let best = Infinity; for (let j = from; j < line.length; j++) { const d = apart(line[j], s.place); if (d < best) { best = d; from = j; } if (best < 1 && d > best) break; } s.start = at[from]; });
  return { line, at, steps, length: end, time: answer.duration };
}

/** The point this far along the line, and which way the road goes there. */
export function pointAt(route, along) {
  const { line, at } = route; let a = 0, b = at.length - 1; if (b < 1) return { p: line[0], way: 0 };
  while (b - a > 1) { const m = (a + b) >> 1; if (at[m] <= along) a = m; else b = m; }
  const t = Math.max(0, Math.min(1, (along - at[a]) / (at[b] - at[a] || 1))), [x1, y1] = line[a], [x2, y2] = line[b];
  return { p: [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t], way: towards(line[a], line[b]) };
}

/**
 * Where on the line somebody is. `near` is where they were a moment ago: a road that is used twice, or a bridge over the
 * route, should not throw them kilometres ahead, so the piece just around there is looked at first.
 */
export function onRoute(route, p, near = null) {
  const { line, at } = route, k = Math.cos(p[1] * RAD), look = (a, b) => {
    let best = { off: Infinity, along: 0 };
    for (let i = a; i < b; i++) {
      const ax = (line[i][0] - p[0]) * k, ay = line[i][1] - p[1], bx = (line[i + 1][0] - p[0]) * k, by = line[i + 1][1] - p[1], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1))), off = Math.hypot(ax + dx * t, ay + dy * t) * RAD * EARTH;
      if (off < best.off) best = { off, along: at[i] + (at[i + 1] - at[i]) * t };
    }
    return best;
  };
  if (near !== null) {
    let a = 0, b = at.length - 1; while (a < b && at[a + 1] < near - 60) a++; let c = a; while (c < b && at[c] < near + 600) c++;
    const here = look(a, c); if (here.off < 40) return here;
  }
  return look(0, line.length - 1);
}

/** What comes next: the first step with a sign that is still ahead, how far it is, and the one that follows. */
export function ahead(route, along) {
  const { steps } = route; let now = 0; while (now < steps.length - 1 && steps[now + 1].start <= along + 1) now++;
  let i = now + 1; while (i < steps.length - 1 && steps[i].quiet) i++; i = Math.min(i, steps.length - 1);
  let j = i + 1; while (j < steps.length - 1 && steps[j].quiet) j++;
  const s = steps[now], end = steps[now + 1]?.start ?? route.length, part = end > s.start ? Math.max(0, Math.min(1, (end - along) / (end - s.start))) : 0;
  return { now, next: i, step: steps[i], away: Math.max(0, steps[i].start - along), then: steps[j] || null, thenAway: steps[j] ? steps[j].start - steps[i].start : 0, left: Math.max(0, route.length - along), time: s.time * part + steps.slice(now + 1).reduce((t, x) => t + x.time, 0) };
}

/* ---------- words ---------- */

const NTH = ['', '1st', '2nd', '3rd'], WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const nth = n => NTH[n] || `${n}th`;
/** Road numbers as they stand on signs. A road can have several, and the first one is enough. */
export const number = s => s.ref.split(/\s*;\s*/)[0].trim();
export const road = s => s.name || number(s);
/** Where a sign says the road goes, like "Wollongong, Canberra". Two places are enough to read in time. */
export const goesTo = s => s.to.replace(/^[^:]*:\s*/, '').split(/\s*[,;]\s*/).filter(Boolean).slice(0, 2).join(', ');
const hand = side => /left/.test(side) ? 'left' : /right/.test(side) ? 'right' : '';

const TURN = { left: 'Turn left', right: 'Turn right', 'slight left': 'Bear left', 'slight right': 'Bear right', 'sharp left': 'Turn sharp left', 'sharp right': 'Turn sharp right', uturn: 'Make a U-turn', straight: 'Go straight on' };

/** One step as a short sentence, for the list and for the voice. */
export function words(s) {
  const r = road(s), to = goesTo(s), onto = r ? ` onto ${r}` : to ? ` towards ${to}` : '', aim = to ? ` towards ${to}` : onto, h = hand(s.side), turn = TURN[s.side] || 'Go on';
  switch (s.type) {
    case 'depart': return `Head ${WINDS[Math.round(s.after / 45) % 8]}${r ? ` on ${r}` : ''}`;
    case 'arrive': return h ? `Arrive. Your destination is on the ${h}` : 'Arrive at your destination';
    case 'merge': return `Merge${h ? ' ' + h : ''}${onto}`;
    case 'on ramp': return `Take the ramp${h ? ` on the ${h}` : ''}${aim}`;
    case 'off ramp': return `Take ${s.exits ? `exit ${s.exits.split(';')[0]}` : 'the exit'}${h ? ` on the ${h}` : ''}${aim}`;
    case 'fork': return `Keep ${h || 'straight on'}${aim}`;
    case 'end of road': return `At the end of the road, ${turn[0].toLowerCase()}${turn.slice(1)}${onto}`;
    case 'roundabout': case 'rotary': case 'exit roundabout': case 'exit rotary': return `At the roundabout, ${s.exit ? `take the ${nth(s.exit)} exit` : 'leave'}${onto}`;
    case 'roundabout turn': return `At the roundabout, ${turn[0].toLowerCase()}${turn.slice(1)}${onto}`;
    case 'new name': case 'continue': case 'notification': return !s.side || s.side === 'straight' ? `Go on${r ? ` along ${r}` : ''}` : `${turn}${r ? ` to stay on ${r}` : ''}`;
    default: return `${turn}${s.side === 'straight' ? onto.replace(' onto', ' along') : onto}`;
  }
}

/** Distances as they stand on road signs: rounded more, the further away it is. `miles` is for places that use them. */
export function far(m, miles = false) {
  if (miles) { const f = m * 3.28084, mi = m / 1609.344; return mi < .19 ? [String(Math.max(0, Math.round(f / 50) * 50)), 'ft'] : [mi < 10 ? mi.toFixed(1) : String(Math.round(mi)), 'mi']; }
  return m < 995 ? [String(m < 300 ? Math.round(m / 10) * 10 : Math.round(m / 50) * 50), 'm'] : [m < 9950 ? (m / 1000).toFixed(1) : String(Math.round(m / 1000)), 'km'];
}
const LONG = { m: ['metre', 'metres'], km: ['kilometre', 'kilometres'], ft: ['foot', 'feet'], mi: ['mile', 'miles'] };
export function farWords(m, miles) { const [n, u] = far(m, miles), v = n.replace(/\.0$/, ''); return `${v} ${LONG[u][v === '1' ? 0 : 1]}`; }
export function lasts(seconds) { const m = Math.max(1, Math.round(seconds / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; }

/** The countries that sign their roads in miles. */
export const usesMiles = language => /-(US|GB|LR|MM)\b/i.test(language || '');

/* ---------- places ---------- */

/** One answer of the search service (Photon) as two lines: what it is called, and where that is. */
export function placeOf({ properties: p, geometry }) {
  const street = [p.housenumber, p.street].filter(Boolean).join(' '), name = p.name || street || p.city || p.county || p.state || p.country || 'Unnamed place';
  const where = [p.name ? street : '', p.district !== p.city ? p.district : '', p.city, p.state, p.country].filter((x, i, all) => x && x !== name && all.indexOf(x) === i);
  return { name, where: where.join(', '), p: geometry.coordinates.slice(0, 2), ...(p.countrycode ? { country: p.countrycode } : {}) };
}
/** Somebody may type a point on the map, latitude first, as phones and maps show it. */
export function pointOf(text) {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text); if (!m) return null;
  const y = Number(m[1]), x = Number(m[2]); return Math.abs(y) <= 90 && Math.abs(x) <= 180 ? { name: `${y.toFixed(4)}, ${x.toFixed(4)}`, where: 'A point on the map', p: [x, y] } : null;
}

/** Whether the sun is down at a place, so that the screen can go dark by itself. Good to a few minutes, which is all a lamp needs. */
export function isNight([x, y], when = new Date()) {
  const d = when / 864e5 - 10957.5, g = (357.529 + .98560028 * d) * RAD, l = (280.459 + .98564736 * d + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * RAD, tilt = 23.439 * RAD;
  const up = Math.asin(Math.sin(tilt) * Math.sin(l)), across = Math.atan2(Math.cos(tilt) * Math.sin(l), Math.cos(l)), hour = ((18.697374558 + 24.06570982441908 * d) * 15 + x) * RAD - across;
  return Math.asin(Math.sin(y * RAD) * Math.sin(up) + Math.cos(y * RAD) * Math.cos(up) * Math.cos(hour)) / RAD < -2;
}
