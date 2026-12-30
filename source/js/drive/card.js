/** The paper card about a project: what it does, where those words come from, and what it is made of. */
import { h, silk, n, plural, day } from '../dom.js';
import { TYPES } from '../../core/langs.js';
import { iconOf, kindOf, labelOf, webAddress } from '../panels.js';
import { pathOf } from '../../core/unify.js';
import { factsOf, list, size } from './facts.js';

const line = (icon, ...text) => h('li', null, silk(icon), h('span', null, text));
export function projectCard(app, roads, q, { show, close }) {
  const f = factsOf(roads, q), i = q.root, web = webAddress(app, i), swatch = f.mix.slice(0, 5);
  return [
    h('header', null, silk(iconOf(app.G, i)), h('h2', null, f.name), f.secret ? silk('lock', 'Private') : null, h('button', { type: 'button', class: 'dr-x', 'aria-label': 'Put the card away', onclick: close })), h('p', { class: 'dr-by' }, [f.kind, f.owner && ` by ${f.owner}`, f.fork && `, a fork of ${f.fork}`, f.archived && ', archived']),
    h('div', { class: 'dr-body', tabindex: '0', role: 'group', 'aria-label': `About ${f.name}` }, f.what ? [h('p', { class: 'dr-what' }, f.what), h('p', { class: 'dr-src' }, `In its own words, from ${f.source}`)] : [h('p', { class: 'dr-what none' }, f.blank || f.made), h('p', { class: 'dr-src' }, f.blank ? f.made : 'It has not said what it is for.')],
      f.more ? [h('p', { class: 'dr-more' }, f.more.text), h('p', { class: 'dr-src' }, `From ${f.more.from}`)] : null,
      swatch.length ? [h('div', { class: 'dr-mix', role: 'img', 'aria-label': `Written in ${swatch.map(([t, w]) => `${TYPES[t].name} ${Math.round(w * 100)}%`).join(', ')}` }, swatch.map(([t, w]) => h('i', { style: `width:${(w * 100).toFixed(1)}%;background-color:${TYPES[t].color}` }))), h('p', { class: 'dr-key' }, swatch.slice(0, 3).map(([t, w]) => h('span', null, h('i', { style: `background:${TYPES[t].color}` }), `${TYPES[t].name} ${w < 0.01 ? 'under 1' : Math.round(w * 100)}%`)))] : null,
      h('ul', { class: 'dr-facts' }, line('page_white_text', size(f)), f.friends.length ? line('link', `Linked to ${list([...f.friends.slice(0, 3).map(x => x.name), ...(q.friends.length > 3 ? [plural(q.friends.length - 3, 'other')] : [])])}`) : line('link', 'No links to other projects here'), f.hub ? line('chart_organisation', `${f.hub.name} is used ${n(f.hub.n)} times`) : null, f.packs ? line('package', `Uses ${plural(f.packs, 'package')}`) : null, f.topics.length ? line('style', f.topics.join(', ')) : null, f.stars || f.pushed ? line('information', [f.stars ? plural(f.stars, 'star') : '', f.stars && f.pushed ? ', ' : '', f.pushed && day(f.pushed) ? `last change ${day(f.pushed)}` : '']) : null)),
    h('div', { class: 'dr-acts' }, h('button', { type: 'button', class: 'btn', onclick: () => show(i) }, silk('map'), 'Show on the map'), web ? h('a', { class: 'btn', href: web, target: '_blank', rel: 'noopener noreferrer' }, silk('world_go'), 'GitHub') : null)];
}
/** The same card for one file or package, when its building is pressed. */
export function houseCard(app, i, { show, close }) {
  const { G } = app, web = webAddress(app, i), pack = G.pkgAt?.get(i), uses = G.outAt[i + 1] - G.outAt[i], used = G.inAt[i + 1] - G.inAt[i];
  return [h('header', null, silk(iconOf(G, i)), h('h2', null, labelOf(G, i)), h('button', { type: 'button', class: 'dr-x', 'aria-label': 'Put the card away', onclick: close })), h('p', { class: 'dr-by' }, pack ? 'Package' : kindOf(G, i)), h('div', { class: 'dr-body' }, pack ? null : h('p', { class: 'dr-path' }, pathOf(G, i)), h('ul', { class: 'dr-facts' }, !pack && G.lines[i] ? line('page_white_text', plural(G.lines[i], 'line')) : null, pack ? null : line('link', uses ? `Uses ${plural(uses, 'other thing')}` : 'Uses nothing else here'), line('chart_organisation', used ? `Used by ${plural(used, 'file')}` : 'Not used by other files here'))), h('div', { class: 'dr-acts' }, h('button', { type: 'button', class: 'btn', onclick: () => show(i) }, silk('map'), 'Show on the map'), web ? h('a', { class: 'btn', href: web, target: '_blank', rel: 'noopener noreferrer' }, silk('world_go'), pack ? 'Package page' : 'GitHub') : null)];
}
