# Trunkline

One map of a whole GitHub account. Every repository and gist is an island, folders are districts, files are tiles, and the roads between them are the links Trunkline finds in the code: imports, page and asset loads, shared packages, repositories that depend on each other, sites that link to each other, and files copied from one place to another.

It is one page, https://trunkline.moe.page/index.html. Visitors press **Sign in with GitHub** to map their own account and choose on GitHub which private repositories it may read. They can also paste a read-only token, or type any account name to map its public work. Code goes from GitHub straight to the visitor's browser.

The button needs one small service, `../login`, which runs on Cloudflare. Everything else works without it.

## Changing it

1. Change the files in this folder. Never edit `../index.html`, `../navigator/index.html` or the pages in `../app` by hand, because the next build writes over them.
2. `npm install` once, then `npm test`.
3. `npm run build`. This puts the page together and gives it a new build number.
4. Commit each change on its own, with a message that says what changed. GitHub Pages puts the main branch online within a few minutes.

### The address

The page's address is written once, as `SITE` in `../login/wrangler.jsonc`. The build and the login service both read it there. The build passes it on to the visit counter, in `../tracker/src/site.js`. To move the page, change it, build, and push. Then change the homepage in the GitHub App's settings, and the site's address in Clarity, PostHog and Google Analytics. The app's callback addresses are the login service's own and stay.

### The version number

The corner of the page shows **Version 1.0 beta, build** and a random number. Both come from `version.json`, the only place they are kept.

- **The number** looks after itself. `npm run build` picks a new random one whenever anything on the page has changed since the last build, and never one from the `used` list, so no two versions share a number. If nothing changed, the number stays.
- **The name** is `name` in `version.json`. Change "1.0 beta" there, then build.

## The GitHub login

GitHub finishes a sign-in only for somebody who holds the app's secret, and a page cannot keep one. So `../login/index.js`, a Cloudflare Worker, holds the secret and does that one step.

1. The button opens a small window at the service. It shows the two steps and asks for a press on **Continue to GitHub**.
2. Step 1 is GitHub's install page, where the visitor chooses repositories. Without it GitHub lists nothing private. Step 2 is GitHub's approval page, which GitHub passes over by itself for anybody who has approved before.
3. GitHub sends the visitor back to the service with a code. The service seals it in a ticket and sends the window to `signed-in.html` here, and nowhere else. That page passes the ticket to the open Trunkline page and closes.
4. The Trunkline page swaps the ticket for a read-only key that ends after 8 hours. The ticket only works together with a word that never left that page.

Somebody who has done step 1 in the same browser goes straight to step 2, and the second button in the window does the same for everybody else. What GitHub sends back after step 1, a code included, is never used. It only leads on to step 2, which asks for a code of its own, so that every key is tied to the page that asked for it and always ends after 8 hours.

**Settings.** `../login/wrangler.jsonc` tells Cloudflare what to run: a Worker called `blocksco`, on Nicholas-Tritsaris's Cloudflare account, rebuilt on every push to main. The name is from when Trunkline was part of the Block's Co repository. It stays, because the GitHub App and the page know the service by its address. `login.json` holds the service's address for the page. Leave the address empty and the button is gone.

**The GitHub App.** The service's own front page makes it, in one press, and keeps its secret in a private store on Cloudflare. Only the GitHub account in `OWNER_ID` can do that. If the app is ever deleted, open the front page and choose "set it up again". Its setting **Request user authorization (OAuth) during installation** makes both steps one press on GitHub. The service works with it on or off. With it on, GitHub returns people to `/back` after step 1, and with it off to the setup address, `/chosen`. The first callback address has to be `/back`.

**What the service keeps.** The app's details and nothing about visitors. One cookie, half an hour at most, ties the person who comes back from GitHub to the one who left. A second, kept for a year, says only that step 1 has been done in that browser. Request logs are off.

If the service is down or not switched on, the page shows no button and works with tokens.

## Counting visits

`visits.html` holds the visit counters of other companies, Microsoft Clarity, PostHog and Google Tag Manager, and `visits.json` their names for this page. These names are made to be public. The build puts them on the outer page, `index.html`, and only there. That page holds nothing but the sealed frame, so Clarity records an empty page and none of them can see a token, a name, a repository or any code.

- The sealed page may say that one of five things was done, like "Made a map". The outer page passes on those five phrases and nothing else.
- They get no cookies or storage, and do not run at all for a browser that asks not to be tracked. The page's address is cut down to its `utm_` words before they start, and the page somebody came from to its site.
- PostHog's recording, clicks, heatmaps, errors and surveys are off in the code, and the rules at the top of `index.html` keep out the scripts they need. Switching them on at PostHog changes nothing here.
- Google Tag Manager can load other scripts whenever its container is changed at Google. So it runs in `google.html`, an empty hidden frame that cannot reach the outer page, the sealed frame or the sign-in window, and the rules there let it load and send to Google Analytics only. Another kind of tag added in the container will not run. To allow one, add its addresses to `GOOGLE` in `build.mjs` and describe it on the privacy page. Google's advertising features are off.
- Never add them to `app.html`, `signed-in.html`, `navigator.html` or `../login`. A test checks that. The road map shows where somebody is and where they go, and Clarity records what a page shows.
- The privacy page and the line at the foot of the start page describe all three. Change them together. Empty the names in `visits.json` and the counters and those words are gone.

### Trunkline's own counter

`../tracker` is a counter of its own, with a private dashboard, and its README says how it works. The build picks the dashboard's look out of `css/trunkline.css` and `../app/img`, so it follows Trunkline's (`SHARED` and `PICTURES` in `build.mjs`). It counts only people who press **Agree** in the box that opens over the page on their first visit. `tracker.html` is that box, drawn like an iOS 6 alert, on the outer page and on the road map, and one answer counts for both. The dashboard lists the road map as `/navigator/`. Disagree, Escape and a phone's back button all mean no. Its Privacy link opens the privacy page inside the sealed frame, and the frame says when that page is closed, so the box can come back. The answer is `yes` or `no` in a cookie, `trunkline_consent`. Anybody with the older answer `granted` agreed to a shorter list and is asked again. If the list ever grows again, change the word once more.

`trunkline-extra.js` finds out what is sent about the device, after **Agree** and never before, and is loaded in the head of the outer page. One opening is one visit: that file sends it, and `tracker.html` sends a short one itself only if the file did not load. The box, `trunkline-extra.js`, `FIELDS` in the counter and the list both privacy pages show (`js/logged.js`) have to say the same. Change them together.

 `tracker.json` holds the counter's address, and with no address there is no box and no such file.

## How tokens are kept safe

- The outer page, `../index.html`, loads the visit counters of other companies. So all it holds is a frame with `sandbox` and **without** `allow-same-origin`. Trunkline then runs in an origin of its own, and nothing outside can read its memory, its contents or its storage. Never add `allow-same-origin`. Opened outside that frame, `app.html` refuses to start.
- The token, or the key from the GitHub button, is held in one variable. It is never written to storage, to an address or to the page, and it goes when the page is closed, reloaded or signed out of.
- The rules at the top of `app.html` let the page talk to `api.github.com`, `raw.githubusercontent.com` and the login service, and to nothing else. A pasted token goes to the first and nowhere else. The key from the GitHub button goes there too, and back to the login service once, to be cancelled when somebody signs out.
- The link on the start page opens GitHub's form for a fine-grained token with one permission filled in, Contents, read only, for 30 days.

## How it reads GitHub

| | |
|---|---|
| List of repositories | The account's public list, plus what the visitor chose for the app on GitHub, or what GitHub lists for the token |
| Files of a repository | One request to `git/trees`. A list too long for one answer is asked for folder by folder |
| Text, with a token | GraphQL, up to 100 files a request. If a page cannot reach it, one file at a time from `git/blobs` |
| Text, without a token | `raw.githubusercontent.com`, one file at a time, at most 4,000 files a repository |

Archives would be quicker, but GitHub's download host refuses pages on other sites.

GitHub allows 5,000 requests an hour with a token, counted separately for lists and for text, and 60 without one, which is enough for about 50 repositories.

A computer reads up to 120 MB of text and 100,000 files in one repository, a phone 40 MB and 30,000 files. Files over 1 MB, lock files, minified files and third-party folders are drawn but not read. Links are found by reading the text, not by running it, and only the default branch is mapped.

One token covers one owner. For an organisation's private repositories, make a token with the organisation as its Resource owner. Secret gists are listed for anybody who is signed in, as far as GitHub lists them, and are not ticked until the visitor ticks them. GitHub's guide does not promise that it lists them for the GitHub button or for a read-only token. The GitHub App asks for the account permission **Gists**, which GitHub has only as "read and write", and which has to be switched on by hand in the app's settings. Trunkline never writes: `ask` in `js/github.js` lets nothing but reading through. A secret gist can always be added by its address. An older token with the `gist` box ticked lists them too.

## Using the map

| | |
|---|---|
| Drag, wheel, pinch | Move and zoom |
| Click | Select. What it uses and what uses it stay lit, everything else fades |
| Double-click | Zoom to it |
| Find box, `Ctrl+F` | Files, folders, packages and symbols. `sym:login`, `repo:site type:css` and `path:src/app` narrow it down |
| Trace, `T` | Follow links one to five steps out or in |
| Route, `R` | The shortest chain of links between two things, across repositories |
| Test drive, `D` | Drive past every project |
| File menu | Save and reopen a map, save a picture, export GraphML for Gephi or yEd |

It reads JavaScript, TypeScript, Vue, Svelte, Astro, HTML, CSS and Sass, Python, Lua and Luau, Java, Kotlin, C#, C and C++, Go, Rust, Ruby, PHP, Swift, Dart, shell, Markdown, JSON and YAML, plus package lists for npm, PyPI, Cargo, Go, Composer, RubyGems, NuGet, pub, Wally and GitHub Actions. Every other file still gets its place on the map.

## The road map

`navigator.html`, `navigator/` and `css/navigator.css` are the Navigator, a road map with driving directions, at https://trunkline.moe.page/navigator/. It is a page of its own because it has to load from other services, and the page that takes tokens may not.

| | Who runs it | What it asks for |
|---|---|---|
| Map | [VersaTiles](https://versatiles.org/terms/), `tiles` in `navigator.json` | Any site may use it, for free and without a key. Requests are limited per visitor and there is no promise that it is up. No proxy in front of it. |
| Places | VersaTiles, `search` | The same terms. 5 requests a second for each visitor. |
| Directions | [FOSSGIS](https://routing.openstreetmap.de/about.html), `routes` | One request a second at most, no heavy use, the credit on the map and a link to "Fix the map". The page waits at least 1.1 seconds between requests, and 20 or more between new routes on the way. |

All three are meant for modest use. A page that gets busy needs servers of its own or a paid service: put the new addresses in `navigator.json` and build. The map has to follow the Shortbread schema, the search has to be Photon and the directions OSRM, and all of these can be run by anybody.

- **The exact position** is asked for only after a press, and stays in `navigator/main.js`. It leaves the device only as the start of a route. Never give it, a search or a route to a visit counter, to storage or to the page's address. A log of where people drive could put them in danger.
- **The credit** at the foot of the map is required by OpenStreetMap, VersaTiles and FOSSGIS. Keep it in sight.
- **Which side people drive on** comes from the way a roundabout is drawn, then from the country. The directions service says "right" even in Sydney.
- **The old paper** is drawn by `navigator/paper.js` when the page opens, so no picture has to be fetched: the grain, the creases, the worn ink and the patterns for woods, water, sand and buildings. Creases lie under the route, and every name lies on top of the paper. The creases are fainter at night, so that nobody takes one for a road.
- **Without WebGL 2** `navigator/flat.js` draws the same map on a plain canvas, with the same tiles, colours and paper. It turns but does not tilt. It has the few calls of MapLibre that `main.js` makes, so a new call there needs one here too.
- **The voice** uses only voices that are on the device, because the others send the text away.
- `navigator/route.js` has the sums and the words, `style.js` how the roads look by day and by night, `paper.js` the old paper, `flat.js` the map without WebGL 2, `parts.js` the signs and dials, `privacy.js` what people are told, and `main.js` puts it together.
- `../app/maplibre/` is [MapLibre GL JS](https://maplibre.org) 6.23.1 as published (BSD licence), without the source map lines. To update it, copy `maplibre-gl.mjs`, `maplibre-gl-worker.mjs` and `maplibre-gl.css` from the `dist` folder of the npm package. `../app/fonts/` is [Overpass](https://github.com/RedHatOfficial/Overpass), the typeface of road signs (SIL Open Font License).

## The test drive

Test drive turns the open map into a place to drive through. Every island gets a ring road, and bridges join the rings so that every project can be reached, with a bridge for each real link where there is room. Buildings are files, coloured by type and as tall as they are long. It is drawn from the map that is already open. It asks nobody for anything, and a test checks that.

- **What the boards say** comes from the project: its description on GitHub, or else the opening of its README, its package list or its start page (`core/about.js`). Nothing is guessed. A project that says nothing gets a board that says so. A saved map leaves the README's words out, because the page promises that it holds names and links only.
- **`js/drive/`**: `roads.js` lays the roads and finds the way, `world.js` gathers what stands near the car, `gl.js` draws it with plain WebGL, `signs.js` paints the signs and `facts.js` says what is on them, `dash.js` paints the inside of the car, `nav.js` is the satnav, `card.js` the paper card, `car.js` moves the car and the traffic, `sound.js` makes the sounds, and `sim.js` joins them and takes the keys, the wheel and the pedals.
- **On a slow machine** it lowers the sharpness, then the distance, then the mirror (`LEVELS` in `sim.js`). Without WebGL the car drives over the map seen from above. For people who ask for less movement nothing sways, and self-drive goes from stop to stop without driving.
- It is a picture of the code and has nothing to do with real roads.

## What is where

- `shell.html` and `app.html` are the outer page and the sealed one. `build.mjs` puts everything together.
- `core/` finds the links: `scan.js` reads one file, `analyse.js` resolves links inside one repository, `unify.js` joins all repositories into one graph, `layout.js` places it.
- `js/github.js` is everything said to GitHub. `js/login.js` is the page's side of the GitHub button, `signed-in.html` is where its small window ends, and `../login/` is the service on Cloudflare. `js/reader.js` runs in the background and reads one repository at a time. `js/map/` draws the map on a canvas, `js/drive/` is the test drive, and the rest of `js/` holds the panels, menus and dialogs. `css/trunkline.css` holds the whole look.
- `../app/img/` has the pictures. `data/sample.json` is the map on the start page, made by `tools/make-sample.mjs`.
- `test/github.js` stands in for GitHub, and `test/service.js` runs the login service in Cloudflare's own runtime, so the tests need no account at either.

## Credits

Icons: Silk by Mark James, http://www.famfamfam.com/lab/icons/silk/, Creative Commons Attribution 2.5.

Ideas: GitVizz for graphs of a repository, Sourcetrail for reading code through its links, CodeCharta and Gource for code as a place. No code is shared with any of them. Not made by or connected with GitHub.
