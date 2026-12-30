/**
 * How the roads are drawn: like an old printed road atlas, faded and folded (paper.js), the kind that Trunkline's own map takes after. The tiles come from VersaTiles
 * and follow the Shortbread schema, which says what the layers and their `kind`s are called.
 */

import { printed } from './paper.js';

export const DAY = {
  land: '#ecdfbd', built: '#e3d3ac', works: '#d8cbb0', park: '#ccd09b', forest: '#b7c48b', farm: '#ebe0b2', sand: '#edd596', water: '#a3c4c1', shore: '#56838c', building: '#d2bd92', wall: '#957b50', rail: '#5f564b', path: '#94794c', border: '#8a566a',
  roads: { motorway: ['#d8622c', '#66250d'], trunk: ['#df8638', '#6b3b0f'], primary: ['#eab84a', '#73531a'], secondary: ['#f4dc8b', '#84703c'], tertiary: ['#fbf4de', '#857758'], street: ['#f9f2dd', '#a18f6e'], service: ['#f3e9cd', '#b6a582'] },
  text: '#2a2016', halo: '#f4ebd2', town: '#1d150d', wet: '#24586b', arrow: '#6a5b45', ahead: '#1d56bb', edge: '#0b2763', behind: '#98917d',
};
export const NIGHT = {
  land: '#2b2317', built: '#33291b', works: '#352c1f', park: '#2e3220', forest: '#28301c', farm: '#2e2718', sand: '#41371f', water: '#1a2f36', shore: '#3b5f67', building: '#3d3221', wall: '#5a4a31', rail: '#80705a', path: '#5e4f37', border: '#8f6c7b',
  roads: { motorway: ['#b75f2a', '#1a0c03'], trunk: ['#a5702d', '#1a1104'], primary: ['#96793b', '#181206'], secondary: ['#7c6c4a', '#161109'], tertiary: ['#6d6049', '#150f08'], street: ['#5b4f3b', '#18120a'], service: ['#4b4130', '#19130b'] },
  text: '#f2e7cd', halo: '#1a130a', town: '#fff5dc', wet: '#97c6cd', arrow: '#bba988', ahead: '#5aa4ff', edge: '#08182f', behind: '#6f6a5a',
};

/** Which of the seven widths and colours a road gets. */
export const KINDS = { motorway: ['motorway'], trunk: ['trunk'], primary: ['primary'], secondary: ['secondary'], tertiary: ['tertiary'], street: ['residential', 'unclassified', 'living_street', 'busway'], service: ['service', 'track'] };
export const ORDER = Object.keys(KINDS);
/** What the land is, by its colour above, and which of it has a pattern printed on it. */
export const LAND = {
  farm: ['farmland', 'orchard', 'vineyard', 'plant_nursery', 'greenhouse_horticulture', 'farmyard'], built: ['residential', 'commercial', 'retail', 'garages', 'brownfield', 'greenfield'], works: ['industrial', 'railway', 'quarry', 'landfill'],
  park: ['park', 'grass', 'grassland', 'meadow', 'garden', 'village_green', 'recreation_ground', 'golf_course', 'cemetery', 'grave_yard', 'allotments', 'playground', 'heath', 'scrub', 'miniature_golf', 'wet_meadow'], forest: ['forest', 'swamp', 'bog', 'marsh', 'string_bog'], sand: ['sand', 'beach', 'shingle', 'bare_rock', 'scree'],
};
export const PRINTS = { park: 'old-grass', forest: 'old-woods', sand: 'old-sand' };
/** How wide each is, in pixels, at zoom 6, 10, 14, 17 and 20. A minor road that is 0 wide is not drawn yet. */
export const WIDE = { motorway: [1, 2.8, 8, 26, 130], trunk: [.8, 2.4, 7.2, 23, 118], primary: [.5, 2, 6.4, 21, 108], secondary: [0, 1.3, 5.4, 19, 98], tertiary: [0, .7, 4.4, 17, 88], street: [0, 0, 2.6, 13, 72], service: [0, 0, 1.1, 7, 40] };
export const ZOOMS = [6, 10, 14, 17, 20];

const kind = ['get', 'kind'], pick = f => ['match', kind, ...ORDER.flatMap(o => [KINDS[o], f(o)]), f('street')];
/** A slip road is thinner than the road it leaves. */
const wide = (more = () => 0) => ['interpolate', ['exponential', 1.55], ['zoom'], ...ZOOMS.flatMap((z, i) => [z, ['*', ['case', ['==', ['get', 'link'], true], .68, 1], pick(o => WIDE[o][i] && WIDE[o][i] + more(o, i))]])];
const edge = (o, i) => [.6, 1.2, 1.9, 3, 5][i], isRoad = ['match', kind, Object.values(KINDS).flat(), true, false], on = (name, yes = true) => yes ? ['==', ['get', name], true] : ['!=', ['get', name], true];

/** Places and water are set in the serifs of an old atlas, streets in the letters of road signs. The first name only says how: bold, or italic. */
export const TOWN = ['Georgia Bold', 'Georgia', 'Palatino Linotype', 'Noto Serif', 'serif'], WET = ['Georgia Italic', 'Georgia', 'Palatino Linotype', 'Noto Serif', 'serif'];
export const BOLD = ['Overpass Bold', 'Trebuchet MS', 'Tahoma', 'Arial'], HEAVY = ['Overpass Heavy', 'Trebuchet MS', 'Tahoma', 'Arial'];

/** The whole map as MapLibre wants it. `services` holds the addresses from navigator.json, `fonts` the folder with the typefaces. */
export function roadStyle(night, services, fonts) {
  const c = night ? NIGHT : DAY, road = i => pick(o => c.roads[o][i]), from = (id, layer, type, rest) => ({ id, type, source: 'roads', 'source-layer': layer, ...rest }), land = (id, kinds, color, minzoom = 0) => from(id, 'land', 'fill', { minzoom, filter: ['match', kind, kinds, true, false], paint: { 'fill-color': color, 'fill-antialias': false } });
  const streets = (id, which, i, extra) => from(id, 'streets', 'line', { filter: ['all', isRoad, ['match', ['get', 'service'], ['parking_aisle', 'driveway'], ['>=', ['zoom'], 16], true], ...which], layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['+', pick(o => 10 - ORDER.indexOf(o)), ['case', on('link'), -.5, 0]] }, paint: { 'line-color': road(i), 'line-width': i ? wide(edge) : wide(), ...extra } });
  const text = (color = c.text, width = 1.6) => ({ 'text-color': color, 'text-halo-color': c.halo, 'text-halo-width': width }), ink = { 'line-translate': [.7, .6] }, /* the colours were printed a hair beside the lines, as they always were */ bridge = [on('bridge')], ground = [on('bridge', false), on('tunnel', false)], face = f => [{ url: `${fonts}overpass-latin-${f}.woff2`, 'unicode-range': ['U+20-7E', 'U+A0-FF', 'U+131', 'U+152-153', 'U+2013-2014', 'U+2018-201E', 'U+2022', 'U+2026', 'U+20AC'] }, { url: `${fonts}overpass-latin-ext-${f}.woff2`, 'unicode-range': ['U+100-130', 'U+132-151', 'U+154-17F', 'U+218-21B', 'U+1E80-1E85', 'U+1E9E', 'U+1EF2-1EF9'] }];
  const place = (id, kinds, minzoom, maxzoom, sizes, more = {}) => from(id, 'place_labels', 'symbol', { minzoom, maxzoom, filter: ['match', kind, kinds, true, false], layout: { 'text-field': ['get', 'name'], 'text-font': TOWN, 'text-size': ['interpolate', ['linear'], ['zoom'], ...sizes], 'text-max-width': 8, 'text-padding': 6, 'symbol-sort-key': ['-', 0, ['coalesce', ['get', 'population'], 0]], ...more }, paint: text(c.town, 2) });
  const sign = (id, filter, image) => from(id, 'pois', 'symbol', { minzoom: 14.5, filter, layout: { 'icon-image': image, 'icon-size': ['interpolate', ['linear'], ['zoom'], 14.5, .75, 18, 1.15], 'icon-padding': 8 } });
  /** What is printed on a kind of land, over its colour. */
  const print = (id, layer, image, minzoom, filter) => from(id, layer, 'fill', { minzoom, ...(filter ? { filter } : {}), paint: { 'fill-pattern': image, 'fill-antialias': false } }), paper = (id, image) => ({ id, type: 'background', paint: { 'background-pattern': image } });
  return {
    version: 8, name: night ? 'Trunkline roads, night' : 'Trunkline roads, day',
    'font-faces': { 'Overpass Bold': face(600), 'Overpass Heavy': face(800) },
    sources: {
      roads: { type: 'vector', tiles: [`${services.tiles}/tiles/osm/{z}/{x}/{y}`], minzoom: 0, maxzoom: 14, attribution: '' },
      route: { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, lineMetrics: true, tolerance: .2 }, me: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': c.land } },
      ...Object.keys(LAND).map(k => land(k, LAND[k], c[k])), ...Object.keys(PRINTS).map(k => print(k + '-print', 'land', PRINTS[k], 11, ['match', kind, LAND[k], true, false])),
      from('ocean', 'ocean', 'fill', { paint: { 'fill-color': c.water } }), from('water', 'water_polygons', 'fill', { filter: ['match', kind, ['glacier'], false, true], paint: { 'fill-color': c.water, 'fill-outline-color': c.shore } }),
      print('ocean-print', 'ocean', 'old-water', 0), print('water-print', 'water_polygons', 'old-water', 8, ['match', kind, ['glacier'], false, true]),
      from('rivers', 'water_lines', 'line', { filter: on('tunnel', false), paint: { 'line-color': c.water, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 6, .6, 12, ['match', kind, ['river', 'canal'], 2.4, .4], 18, ['match', kind, ['river', 'canal'], 16, 4]] } }),
      from('piers', 'pier_polygons', 'fill', { paint: { 'fill-color': c.land } }),
      from('buildings', 'buildings', 'fill', { minzoom: 14.6, paint: { 'fill-color': c.building, 'fill-outline-color': c.wall, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14.6, 0, 15.4, 1] } }), print('buildings-print', 'buildings', 'old-hatch', 15.4),
      from('squares', 'street_polygons', 'fill', { minzoom: 14, paint: { 'fill-color': c.roads.service[0], 'fill-outline-color': c.roads.service[1] } }),
      from('ferries', 'ferries', 'line', { paint: { 'line-color': c.shore, 'line-width': 1.4, 'line-dasharray': [5, 4] } }),
      from('paths', 'streets', 'line', { minzoom: 15.5, filter: ['match', kind, ['footway', 'path', 'cycleway', 'steps', 'pedestrian'], true, false], paint: { 'line-color': c.path, 'line-width': 1.2, 'line-dasharray': [3, 2] } }),
      streets('tunnel-edge', [on('tunnel')], 1, { 'line-dasharray': [1.2, .8], 'line-opacity': .8 }), streets('tunnel', [on('tunnel')], 0, { 'line-opacity': .55 }),
      streets('road-edge', ground, 1), streets('road', ground, 0, ink),
      from('rail', 'streets', 'line', { minzoom: 9, filter: ['all', ['match', kind, ['rail', 'light_rail', 'narrow_gauge', 'monorail'], true, false], on('tunnel', false)], paint: { 'line-color': c.rail, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, .6, 14, 1.4, 18, 4] } }),
      from('sleepers', 'streets', 'line', { minzoom: 13, filter: ['all', ['match', kind, ['rail', 'light_rail', 'narrow_gauge'], true, false], on('tunnel', false)], paint: { 'line-color': c.land, 'line-width': ['interpolate', ['linear'], ['zoom'], 13, .5, 18, 2.4], 'line-dasharray': [4, 4] } }),
      streets('bridge-edge', bridge, 1), streets('bridge', bridge, 0, ink), paper('folds', 'old-folds'),
      { id: 'rough', type: 'fill', source: 'me', paint: { 'fill-color': c.ahead, 'fill-opacity': .13 } }, { id: 'rough-edge', type: 'line', source: 'me', paint: { 'line-color': c.ahead, 'line-opacity': .55, 'line-width': 1.5 } },
      { id: 'route-edge', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.edge, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 5, 5, 12, 9, 16, 17, 19, 40] } },
      { id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 5, 3, 12, 6, 16, 12, 19, 32], 'line-gradient': driven(0, night) } }, paper('grain', 'old-grain'),
      from('one-way', 'streets', 'symbol', { minzoom: 16, filter: ['all', isRoad, ['any', on('oneway'), on('oneway_reverse')]], layout: { 'symbol-placement': 'line', 'symbol-spacing': 170, 'icon-image': 'one-way', 'icon-rotate': ['case', on('oneway_reverse'), 180, 0], 'icon-rotation-alignment': 'map', 'icon-size': ['interpolate', ['linear'], ['zoom'], 16, .6, 19, 1.2] }, paint: { 'icon-opacity': .75 } }),
      from('borders', 'boundaries', 'line', { filter: ['all', ['<=', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], true]], paint: { 'line-color': c.border, 'line-width': ['match', ['get', 'admin_level'], 2, 1.8, 1], 'line-dasharray': [5, 2], 'line-opacity': .7 } }),
      from('water-names', 'water_polygons_labels', 'symbol', { minzoom: 13, layout: { 'text-field': ['get', 'name'], 'text-font': WET, 'text-size': 15, 'text-letter-spacing': .06, 'text-max-width': 7 }, paint: text(c.wet) }), from('river-names', 'water_lines_labels', 'symbol', { minzoom: 12, layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': WET, 'text-size': 15, 'text-letter-spacing': .08 }, paint: text(c.wet) }),
      from('street-names', 'street_labels', 'symbol', { minzoom: 11, filter: ['all', isRoad, ['has', 'name']], layout: { 'symbol-placement': 'line', 'symbol-spacing': 340, 'text-field': ['get', 'name'], 'text-font': BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 14, 13, 17, 18, 19, 22], 'text-max-angle': 32, 'text-padding': 4, 'text-pitch-alignment': 'viewport' }, paint: text(c.text, 2) }),
      sign('fuel', ['==', ['get', 'amenity'], 'fuel'], 'sign-fuel'), sign('hospital', ['==', ['get', 'amenity'], 'hospital'], 'sign-hospital'), sign('parking', ['==', ['get', 'amenity'], 'parking'], 'sign-parking'), sign('charging', ['==', ['get', 'amenity'], 'charging_station'], 'sign-charge'),
      from('road-numbers', 'street_labels', 'symbol', { minzoom: 7, filter: ['all', ['match', kind, ['motorway', 'trunk', 'primary', 'secondary'], true, false], ['has', 'ref'], ['!=', ['get', 'ref'], '']], layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': ['get', 'ref'], 'text-font': HEAVY, 'text-size': 12, 'text-rotation-alignment': 'viewport', 'text-pitch-alignment': 'viewport', 'icon-image': ['match', kind, ['motorway', 'trunk'], 'plate-green', 'plate-white'], 'icon-text-fit': 'both', 'icon-text-fit-padding': [4, 7, 2, 7], 'icon-rotation-alignment': 'viewport', 'icon-pitch-alignment': 'viewport', 'symbol-sort-key': ['match', kind, 'motorway', 0, 'trunk', 1, 'primary', 2, 3] }, paint: { 'text-color': ['match', kind, ['motorway', 'trunk'], '#fbf5e4', '#241b11'] } }),
      from('exits', 'street_labels_points', 'symbol', { minzoom: 13.5, filter: ['all', ['==', kind, 'motorway_junction'], ['has', 'ref']], layout: { 'text-field': ['concat', 'Exit ', ['get', 'ref']], 'text-font': HEAVY, 'text-size': 12, 'icon-image': 'plate-green', 'icon-text-fit': 'both', 'icon-text-fit-padding': [4, 7, 2, 7] }, paint: { 'text-color': '#ffffff' } }),
      place('quarters', ['suburb', 'quarter', 'neighbourhood'], 12.5, 16, [12.5, 12, 16, 17]), place('villages', ['village', 'hamlet'], 10.5, 16, [10.5, 12, 15, 18]), place('towns', ['town'], 7.5, 15, [7.5, 12, 13, 20]), place('cities', ['city', 'state_capital', 'capital'], 3.5, 14, [3.5, 12, 12, 26]),
      from('states', 'boundary_labels', 'symbol', { minzoom: 4, maxzoom: 7, filter: ['==', ['get', 'admin_level'], 4], layout: { 'text-field': ['get', 'name'], 'text-font': WET, 'text-size': 14, 'text-letter-spacing': .14, 'text-max-width': 7 }, paint: text(c.border) }), from('countries', 'boundary_labels', 'symbol', { maxzoom: 6, filter: ['==', ['get', 'admin_level'], 2], layout: { 'text-field': ['coalesce', ['get', 'name_en'], ['get', 'name']], 'text-font': TOWN, 'text-size': ['interpolate', ['linear'], ['zoom'], 2, 11, 6, 19], 'text-max-width': 7 }, paint: text(c.town, 2) }),
    ],
  };
}



/** The part of the route already driven goes grey, so that the way ahead stands out. `part` is from 0 to 1. */
export function driven(part, night) { const c = night ? NIGHT : DAY; return part <= 0 ? ['interpolate', ['linear'], ['line-progress'], 0, c.ahead, 1, c.ahead] : ['step', ['line-progress'], c.behind, Math.min(.9999, part), c.ahead]; }

/** The small pictures on the map, drawn here so that none has to be fetched. Each is drawn twice as large, for sharp screens. */
const drawn = [];
export function pictures(night) {
  if (drawn[+night]) return drawn[+night];
  const make = (w, h, draw, more) => { const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2; const x = c.getContext('2d'); x.scale(2, 2); draw(x); return [x.getImageData(0, 0, w * 2, h * 2), { pixelRatio: 2, ...more }]; };
  const box = (x, l, t, w, h, r) => { x.beginPath(); x.roundRect(l, t, w, h, r); };
  const plate = (back, line, rim) => make(24, 20, x => { x.fillStyle = rim; box(x, 0, 0, 24, 20, 4.5); x.fill(); x.fillStyle = line; box(x, 1, 1, 22, 18, 3.5); x.fill(); x.fillStyle = back; box(x, 2.5, 2.5, 19, 15, 2.2); x.fill(); }, { stretchX: [[16, 32]], stretchY: [[16, 24]], content: [8, 6, 40, 34] });
  const sign = (back, draw) => make(24, 24, x => { x.fillStyle = 'rgba(0,0,0,.35)'; box(x, 1, 2, 22, 22, 4); x.fill(); x.fillStyle = '#f6eed8'; box(x, 1, 0, 22, 22, 4); x.fill(); const g = x.createLinearGradient(0, 1, 0, 21); g.addColorStop(0, back[0]); g.addColorStop(1, back[1]); x.fillStyle = g; box(x, 2.2, 1.2, 19.6, 19.6, 3); x.fill(); x.fillStyle = x.strokeStyle = '#fff'; draw(x); });
  const letter = t => x => { x.font = '800 15px "Overpass Sign", "Trebuchet MS", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillText(t, 12, 16.4); }, BLUE = ['#4d7fae', '#2b5682'];
  return drawn[+night] = {
    ...printed(night, make),
    'plate-green': plate('#2c6a45', '#f6eed8', night ? '#0a2013' : '#1a472c'), 'plate-white': plate('#f8f0d9', '#3a2f22', night ? '#120d06' : '#f8f0d9'),
    'sign-parking': sign(BLUE, letter('P')), 'sign-hospital': sign(BLUE, letter('H')),
    'sign-fuel': sign(BLUE, x => { box(x, 6, 4.5, 7.6, 13, 1); x.fill(); x.fillStyle = BLUE[1]; x.fillRect(7.6, 6.2, 4.4, 3.6); x.lineWidth = 1.4; x.beginPath(); x.moveTo(13.6, 11); x.lineTo(15.2, 11); x.lineTo(15.2, 15); x.quadraticCurveTo(15.2, 16.4, 16.4, 16.4); x.quadraticCurveTo(17.6, 16.4, 17.6, 15); x.lineTo(17.6, 8.4); x.lineTo(15.4, 5.8); x.stroke(); }),
    'sign-charge': sign(['#4bab74', '#176b3b'], x => { x.beginPath(); x.moveTo(13.4, 3.6); x.lineTo(7, 12.2); x.lineTo(11, 12.2); x.lineTo(9.8, 18.4); x.lineTo(17, 9.4); x.lineTo(12.6, 9.4); x.closePath(); x.fill(); }),
    'one-way': make(22, 10, x => { x.strokeStyle = x.fillStyle = night ? NIGHT.arrow : DAY.arrow; x.lineWidth = 1.8; x.beginPath(); x.moveTo(2, 5); x.lineTo(14, 5); x.stroke(); x.beginPath(); x.moveTo(20, 5); x.lineTo(13, 1.4); x.lineTo(13, 8.6); x.closePath(); x.fill(); }),
  };
}
