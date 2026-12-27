/**
 * File types: how each is named, coloured, drawn and scanned.
 * `scan` names the scanner in scan.mjs; types without one are mapped but not read for links.
 * `icon` is a file in public/img/silk.
 */
const T = (name, color, icon, scan = '', text = true) => ({ name, color, icon, scan, text });

export const TYPES = {
  js:     T('JavaScript',      '#e3b428', 'script_code', 'js'),
  ts:     T('TypeScript',      '#3b78b8', 'page_white_code', 'js'),
  vue:    T('Vue component',   '#4f9d5a', 'page_white_code', 'sfc'),
  svelte: T('Svelte component','#d2602b', 'page_white_code', 'sfc'),
  html:   T('HTML page',       '#dd6b2f', 'html', 'html'),
  css:    T('Stylesheet',      '#6b8fc9', 'css', 'css'),
  py:     T('Python',          '#4f7fa8', 'page_white_text', 'py'),
  lua:    T('Lua and Luau',    '#5a63a6', 'page_white_gear', 'lua'),
  java:   T('Java',            '#b5762a', 'page_white_cup', 'java'),
  kt:     T('Kotlin',          '#a8744f', 'page_white_cup', 'java'),
  cs:     T('C#',              '#5e8f4a', 'page_white_csharp', 'cs'),
  c:      T('C and C++',       '#7c8794', 'page_white_c', 'c'),
  go:     T('Go',              '#4fa3b5', 'page_white_code', 'go'),
  rust:   T('Rust',            '#a5633f', 'page_white_gear', 'rust'),
  ruby:   T('Ruby',            '#b23a3a', 'page_white_ruby', 'ruby'),
  php:    T('PHP',             '#7a80b0', 'page_white_php', 'php'),
  swift:  T('Swift',           '#d97b3f', 'page_white_code', 'swift'),
  dart:   T('Dart',            '#3f9aa8', 'page_white_code', 'dart'),
  shell:  T('Script or batch', '#5f6b58', 'application_xp_terminal', 'sh'),
  sql:    T('SQL',             '#8a7a4d', 'page_white_database', ''),
  json:   T('JSON and config', '#9aa37a', 'page_white_wrench', 'json'),
  yaml:   T('YAML and TOML',   '#8f9a86', 'page_white_wrench', 'yaml'),
  xml:    T('XML',             '#a58d6c', 'page_white_code_red', 'xml'),
  doc:    T('Document',        '#8d9bb0', 'page_white_text', 'md'),
  image:  T('Image',           '#7fae4e', 'picture', '', false),
  media:  T('Audio or video',  '#a0557a', 'film', '', false),
  font:   T('Font',            '#8c8c8c', 'font', '', false),
  binary: T('Binary file',     '#a7a39c', 'page_white', '', false),
  other:  T('Other text',      '#b3b7ba', 'page_white', ''),
};
export const TYPE_IDS = Object.keys(TYPES);

const EXT = {
  js: 'js mjs cjs jsx es6 gs', ts: 'ts tsx mts cts', vue: 'vue', svelte: 'svelte astro',
  html: 'html htm xhtml ejs hbs handlebars njk liquid', css: 'css scss sass less styl pcss',
  py: 'py pyw pyi', lua: 'lua luau', java: 'java', kt: 'kt kts scala groovy gradle', cs: 'cs',
  c: 'c h cc cpp cxx hpp hh hxx m mm ino glsl hlsl metal', go: 'go', rust: 'rs', ruby: 'rb rake gemspec',
  php: 'php phtml', swift: 'swift', dart: 'dart', shell: 'sh bash zsh fish ps1 psm1 bat cmd', sql: 'sql prisma',
  json: 'json jsonc json5 webmanifest lock map', yaml: 'yml yaml toml ini cfg conf env properties editorconfig',
  xml: 'xml csproj vbproj fsproj sln props targets plist xaml resx rbxlx rbxmx storyboard',
  doc: 'md markdown mdx txt rst adoc tex csv tsv log',
  image: 'png jpg jpeg gif webp bmp ico icns tif tiff avif psd ai svg',
  media: 'mp3 wav ogg flac m4a aac mp4 webm mov avi mkv',
  font: 'ttf otf woff woff2 eot',
  binary: 'exe dll so dylib a o class jar war zip gz tar tgz bz2 7z rar pdf doc docx xls xlsx ppt pptx bin dat db sqlite rbxl rbxm wasm pyc node apk dmg iso pack idx blend fbx glb',
};
const byExt = new Map();
for (const [id, list] of Object.entries(EXT)) for (const e of list.split(' ')) byExt.set(e, id);

const BY_NAME = {
  dockerfile: 'shell', makefile: 'shell', gemfile: 'ruby', rakefile: 'ruby', procfile: 'yaml', cname: 'yaml',
  license: 'doc', readme: 'doc', 'go.mod': 'yaml', 'go.sum': 'yaml', 'cargo.lock': 'yaml',
  '.gitignore': 'yaml', '.gitattributes': 'yaml', '.gitmodules': 'yaml', '.npmrc': 'yaml', '.prettierrc': 'json', '.babelrc': 'json', '.eslintrc': 'json',
};

export function extOf(name) {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i + 1).toLowerCase() : '';
}
export function typeOf(name) {
  const lower = name.toLowerCase();
  return BY_NAME[lower] || byExt.get(extOf(lower)) || (extOf(lower) ? 'other' : 'other');
}

/** The kinds of link the map can draw, in legend order. */
export const LINKS = [
  { id: 'code',    name: 'Code imports',           hint: 'One source file imports, requires or includes another',             color: '#2f62a8' },
  { id: 'asset',   name: 'Page and asset loads',   hint: 'A page or script loads a script, stylesheet, image or data file',    color: '#c9611a' },
  { id: 'doc',     name: 'Document links',         hint: 'A page or document links to another file',                           color: '#7d8a99' },
  { id: 'package', name: 'Package use',            hint: 'A file uses a package from npm, PyPI, Go, Cargo and so on',          color: '#8a6a2c' },
  { id: 'repodep', name: 'Repository dependencies',hint: 'A repository uses a package that another mapped repository publishes', color: '#b8860b' },
  { id: 'web',     name: 'Web links between sites',hint: 'A file points at the address of another mapped repository or gist',  color: '#2e7f86' },
  { id: 'copy',    name: 'Identical files',        hint: 'The same file, byte for byte, sits in two repositories',             color: '#8b4a78' },
  { id: 'fork',    name: 'Forks and submodules',   hint: 'One repository is a fork of, or contains, another',                  color: '#a83232' },
];
export const LINK_ID = Object.fromEntries(LINKS.map((l, i) => [l.id, i]));
