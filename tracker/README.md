# Trunkline's visit counter

A small Cloudflare Worker, `blocksco-tracker`, with a database of its own. It counts visits to https://blocksco.moe.page/gitthingy.html by people who pressed **Agree** in the box there, and shows them on a private dashboard.

It is apart from the GitHub login of Trunkline, which is the Worker `blocksco` and is set up in the top folder's `wrangler.jsonc`. Never add this one to that file.

| Address | What it does |
|---|---|
| `/collect` | Takes one visit with the details of the device, as JSON. Only from Trunkline's own page, and the answer is always `ok` |
| `/log` | Takes one visit without those details, for a page where `trunkline-extra.js` did not load. Open to everybody, and the answer is always `ok` |
| `/dashboard` | Shows the visits to the people in `PEOPLE`, after they sign in with GitHub |
| `/dashboard/setup` | For the owner: makes the GitHub App that the sign-in needs |

## Setting it up from nothing

All of this has been done once. It is here in case it ever has to be done again.

1. `npx wrangler d1 create blocksco-visits`, then put the `database_id` it prints into `wrangler.jsonc`.
2. `cd gitthingy/workers/tracker && npx wrangler d1 migrations apply DB --remote`
3. Cloudflare dashboard: **Workers & Pages**, **Create**, **Connect to Git**, then `Nicholas-Tritsaris/blocksco`. Worker name `blocksco-tracker`, root directory `gitthingy/workers/tracker`, no build command, deploy command `npx wrangler deploy`, branch `main`, watch paths `gitthingy/workers/tracker/*` and `gitthingy/login/seal.js`.
4. Open `/dashboard/setup` on the Worker's address, signed in to GitHub as the account in `OWNER`, and press the button. GitHub shows its form filled in. Press **Create GitHub App** there.
5. Put the Worker's address into `gitthingy/source/tracker.json`, then `npm run build` in that folder. That puts the question on the page. Leave the address empty and the question, the counting and the words on the privacy page are all gone.

## Who can open the dashboard

`PEOPLE` in `wrangler.jsonc` lists GitHub account numbers, each with a name to show. The number is what counts, because a name can be given up and taken by somebody else. It is on `https://api.github.com/users/NAME`, beside `"id"`. Add a line, commit and push. Take a line out, and that person is shut out as soon as Cloudflare has the change.

The GitHub App has no permissions. It says who signed in, and GitHub's key is thrown away at once. A sign-in here lasts 8 hours, or until **Sign out**. The app's secret is in the Worker's own store on Cloudflare, not in this repository.

## What is written down

One row in `visits` for each opening of the page. `/log` fills the time, the internet address, the path of the page, the site the visitor came from, the browser, the screen size, the language and the time zone. `/collect` fills those and `browser`, `platform`, `fingerprint`, `country`, `city`, `state`, `isp`, `lat`, `lon` and `data`, which holds everything as JSON. The names it takes are in `FIELDS` in `src/index.js`. Anything else that is sent is dropped, and what a browser did not tell is `null`. The dashboard shows it when a visit is pressed.

- **The place** comes from Cloudflare (`request.cf`), out of the internet address. Cloudflare does not say how exact it is, so `accuracy` and `accuracy-radius` are always `null`.
- **`googlepay` and `incognito`** are always `null`. Asking about Google Pay sends a request to Google, and no browser says whether a window is private.
- **`adblock`** is `true` when a blocker hid a test box, and otherwise `null`, because not hiding it proves nothing.
- **Microphones, cameras and speakers:** browsers say only that there is one, not how many, until a site may use them, which this never asks for.
- **Memory, connection and battery** come only from Chrome, Edge, Opera and other browsers built on Chromium. A computer without a battery says "100%, charging".
- **`fingerprint`** is 32 bits of one hidden picture. Two devices of the same kind can share one, and Brave, Safari and Firefox can change it on purpose.
- **Going back or forward** within the page adds a row with `popstate` in `event`. The dashboard does not count or list those.

Nothing after `?` or `#` is kept, and nothing for a browser that sends Do Not Track or Global Privacy Control. Request logs are off, because they would hold the addresses of people who disagreed.

The privacy page of Trunkline (`gitthingy/source/js/site.js`) promises all of this. Change the two together.

- **12 months:** a clean-up runs every night and deletes what is older.
- **Somebody asks for theirs to be deleted:** `npx wrangler d1 execute blocksco-visits --remote --command "DELETE FROM visits WHERE ip = 'THEIR ADDRESS'"`
- **Backups:** Cloudflare can bring the database back as it was up to 7 days ago on the free plan, 30 days on the paid one.

Anybody can send made-up visits, as with any visit counter. They can only spoil the count.

The account's free plan allows 100,000 requests a day for all its Workers together. A flood of visits would use up what the GitHub login needs too, until midnight UTC. Pasted tokens and public names would still work.

## Changing it

`tracker.test.js` and `collect.test.js` in `gitthingy/source/test` run the Worker in Cloudflare's own runtime, with a stand-in for GitHub: `npm test` in `gitthingy/source`. Then `npm run build` there, commit and push. Two files here are written by that build and never by hand: `src/site.js`, the site's address, from `SITE` in the top folder's `wrangler.jsonc`, and `src/look.js`, Trunkline's own colours, buttons, window frames and pictures, from `gitthingy/source/css/trunkline.css` and `gitthingy/img`. So the dashboard changes its look when Trunkline does. What only the dashboard has is in `src/pages.js`.
