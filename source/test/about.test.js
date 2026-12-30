/** What a project says about itself, read from its own files. */
import test from 'node:test'; import assert from 'node:assert/strict'; import { about, opening, plain, shorten } from '../core/about.js'; import { analyse } from '../core/analyse.js'; import { toEntry } from '../core/entry.js';
const file = (p, t) => toEntry(p, t.length, Buffer.from(t), ''), said = (...f) => about(f.map(([p, t]) => file(p, t)));
test('A project is described in the first sentence of its README, without its badges', () => {
  assert.deepEqual(said(['README.md', '# Parcel\n\n[![build](https://x.y/z.svg)](https://x.y)\n\nSends **parcels** between [islands](https://a.b). More here.\n\n## Install\n\nnpm i']), ['Sends parcels between islands. More here.', 'README.md']);
  assert.equal(opening('# Name\n\n## Installation\n\nRun the thing with npm.'), '', 'instructions are not a description'); assert.equal(said(['README.md', '# Only a name\n']), null);
});
test('Without a README the package file, then the page itself, may speak', () => {
  assert.deepEqual(said(['package.json', '{"name":"a","description":"Counts sheep"}']), ['Counts sheep', 'package.json']); assert.deepEqual(said(['index.html', '<html><head><meta name="description" content="A page of tides"><title>Tides</title></head>']), ['A page of tides', 'index.html']); assert.equal(said(['src/app.js', 'let a = 1']), null, 'nothing is made up');
});
test('Words from a repository lose their tags, hidden characters and tricks', () => { assert.equal(opening('<div><img src=x onerror=alert(1)></div>\n\nHello <b>there</b>\u202e, dear\u200b reader of this.'), 'Hello there , dear reader of this.'); assert.ok(!/[\u0000-\u001f\u202a-\u202e]/.test(plain('a\u0000b\u202ec'))); assert.ok(shorten('word '.repeat(100), 60).length <= 61); });
test('The description travels with the repository, and gists have none', () => { const e = [file('README.md', '# A\n\nKeeps the lights on.\n')], make = kind => analyse({ kind, id: 'me/a', meta: {} }, e); assert.deepEqual(make('repo').about, ['Keeps the lights on.', 'README.md']); assert.equal(make('gist').about, undefined); });
