# Trunkline

One map of a whole GitHub account: every repository, folder, file and link, at https://trunkline.moe.page.

| Folder | What it is |
|---|---|
| `source/` | What Trunkline is made of. Change things here. Its [README](source/README.md) says how it works and how to change it |
| `index.html`, `app/` | The page itself, put together by `npm run build` in `source/`. GitHub Pages puts these online |
| `navigator/` | The road map with directions, at https://trunkline.moe.page/navigator/. Also put together by the build |
| `login/` | The service behind **Sign in with GitHub**. Cloudflare runs it as the Worker `blocksco` |
| `tracker/` | Trunkline's own visit counter and its dashboard. Cloudflare runs it as the Worker `blocksco-tracker`. Its [README](tracker/README.md) says more |

A push to `main` updates all of it: GitHub Pages the page, and Cloudflare the two Workers.

Trunkline was part of the Block's Co repository until December 2026, which is where the Workers got their names.
