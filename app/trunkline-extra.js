// The part of Trunkline's own visit counter that describes the device. Made by source/build.mjs from source/trunkline-extra.js.
// It runs on the outer page and never in app.html, so it cannot see a token, a repository or a map. Loading it does nothing: it waits
// until tracker.html calls it, which happens only after somebody pressed Agree. It asks for no camera, microphone, motion or payment.
// What a browser does not tell is sent as null. The privacy page lists all of this (js/site.js) and workers/tracker saves it. Change the three together.
(() => {
    const TO = 'https://blocksco-tracker.nicholas-tritsaris13.workers.dev/collect';
    // visits.html hides this page's cookies and most of its referrer from the other counters. This reads the real ones.
    const real = name => Reflect.get(Document.prototype, name, document);
    const refused = () => navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1';
    const agreed = () => !refused() && /(?:^|;\s*)trunkline_consent=yes(?:;|$)/.test(real('cookie'));

    /** What a browser answers, or null when it does not know the question. */
    const tell = f => { try { const x = f(); return x === undefined || x === '' ? null : x; } catch { return null; } };
    const is = q => matchMedia(q).matches, which = (name, ...all) => all.find(x => is(`(${name}: ${x})`)), either = (name, yes, no) => is(`(${name}: ${yes})`) || (is(`(${name}: ${no})`) ? false : undefined);
    const two = n => String(Math.floor(n)).padStart(2, '0');

    function browser() {
        const names = (navigator.userAgentData?.brands || []).filter(b => !/not.*brand/i.test(b.brand)), own = names.find(b => b.brand !== 'Chromium') || names[0]; if (own) return `${own.brand} ${own.version}`;
        for (const [name, word] of [['Edge', 'Edg(?:e|A|iOS)?'], ['Opera', 'OPR|OPiOS|OPT'], ['Samsung Internet', 'SamsungBrowser'], ['Firefox', 'Firefox|FxiOS'], ['Chrome', 'Chrome|CriOS'], ['Safari', 'Version']]) { const m = navigator.userAgent.match(new RegExp(`(?:${word})/(\\d+)`)); if (m) return `${name} ${m[1]}`; }
    }
    /** A small picture nobody sees. Graphics cards, drivers and fonts draw it a little differently, and this makes 7 letters and digits of the result (FNV-1a). The picture itself is not sent. */
    function fingerprint() {
        const c = document.createElement('canvas'); c.width = 260; c.height = 64; const x = c.getContext('2d'); if (!x) return null;
        x.fillStyle = '#f60'; x.fillRect(118, 6, 74, 40); x.fillStyle = '#069'; x.font = '15px Arial, sans-serif'; x.fillText('Trunkline maps \u{1F5FA} @#é', 4, 22); x.fillStyle = 'rgba(28, 110, 64, .7)'; x.font = 'italic 19px Georgia, serif'; x.fillText('Trunkline maps \u{1F5FA} @#é', 7, 47);
        x.globalCompositeOperation = 'multiply'; for (const [colour, at] of [['#f2f', 196], ['#2ff', 216], ['#ff2', 206]]) { x.fillStyle = colour; x.beginPath(); x.arc(at, at === 206 ? 42 : 26, 17, 0, Math.PI * 2); x.fill(); }
        let n = 0x811c9dc5; for (const b of new TextEncoder().encode(c.toDataURL())) n = Math.imul(n ^ b, 0x01000193) >>> 0; return n.toString(36).padStart(7, '0');
    }

    /** Everything a browser says at once, under the names the counter keeps. The rest is filled in by `later`, and stays null where nothing comes. */
    function now() {
        const n = navigator, line = n.connection, d = new Date(), away = -d.getTimezoneOffset(), from = tell(() => /^https?:\/\/[^/?#]+/.exec(real('referrer')));
        return {
            page: location.pathname, referer: from && from[0] + '/', useragent: tell(() => n.userAgent), browser: tell(browser), language: tell(() => n.language), languages: tell(() => n.languages.join(', ')), timezone: tell(() => Intl.DateTimeFormat().resolvedOptions().timeZone), offset: `${away < 0 ? '-' : '+'}${two(Math.abs(away) / 60)}:${two(Math.abs(away) % 60)}`,
            screen: tell(() => `${screen.width}x${screen.height}`), colorgamut: tell(() => which('color-gamut', 'rec2020', 'p3', 'srgb')), pixelratio: tell(() => devicePixelRatio), platform: tell(() => n.userAgentData?.platform || n.platform), vendor: tell(() => n.vendor), 'CPU Threads': tell(() => n.hardwareConcurrency), RAM: tell(() => n.deviceMemory), touchsupport: tell(() => n.maxTouchPoints > 0),
            cookiesenabled: tell(() => n.cookieEnabled), localstorage: null, sessionstorage: null, indexeddb: tell(() => !!window.indexedDB), opendatabase: tell(() => 'openDatabase' in window), darkmode: tell(() => either('prefers-color-scheme', 'dark', 'light')), reducedmotion: tell(() => either('prefers-reduced-motion', 'reduce', 'no-preference')), contrast: tell(() => which('prefers-contrast', 'no-preference', 'more', 'less', 'custom')), forcedcolors: tell(() => either('forced-colors', 'active', 'none')), monochrome: tell(() => is('(monochrome)')), hdr: tell(() => either('dynamic-range', 'high', 'standard')),
            datetime: d.toISOString(), date: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, bot: tell(() => n.webdriver === true || /bot|crawl|spider|headless/i.test(n.userAgent)), RTT: tell(() => line.rtt), downlink: tell(() => line.downlink), ECT: tell(() => line.effectiveType),
            audiodevices: null, audioinput: null, videoinput: null, audiooutput: null, battery: null, accelerometer: null, gyroscope: null, adblock: null,
            // Asking about Google Pay sends a request to Google, and no browser says whether a window is private. So these two are never known.
            applepay: tell(() => !!window.ApplePaySession && ApplePaySession.canMakePayments()), googlepay: null, incognito: null, fingerprint: tell(fingerprint),
        };
    }

    const later = [
        /** visits.html takes this page's storage away from the other counters, so an empty frame is asked whether there is any. Nothing is read from it or written. */
        async info => { const empty = document.createElement('iframe'); empty.hidden = true; document.body.append(empty); try { const w = empty.contentWindow, has = name => { try { return !!w[name]; } catch { return false; } }; info.localstorage = has('localStorage'); info.sessionstorage = has('sessionStorage'); } finally { empty.remove(); } },
        /** Before somebody lets a site use the camera or microphone, which this never asks for, browsers say only that there is one, never how many. Many leave out speakers, so none of those means unknown. */
        async info => { const all = await navigator.mediaDevices.enumerateDevices(), count = kind => all.filter(d => d.kind === kind).length; info.audioinput = count('audioinput'); info.videoinput = count('videoinput'); info.audiooutput = count('audiooutput') || null; info.audiodevices = info.audioinput + info.audiooutput; },
        async info => { const b = await navigator.getBattery(); info.battery = `${Math.round(b.level * 100)}%${b.charging ? ', charging' : ''}`; },
        /** Most phones and computers say how they move without asking anybody. iPhones and iPads stay silent until a page asks their owner, which this one never does. */
        info => new Promise(done => { setTimeout(done, 400); const has = o => !!o && ['x', 'y', 'z', 'alpha', 'beta', 'gamma'].some(k => typeof o[k] === 'number'); addEventListener('devicemotion', e => { info.accelerometer = has(e.acceleration) || has(e.accelerationIncludingGravity); info.gyroscope = has(e.rotationRate); done(); }, { once: true }); }),
        /** Many ad blockers hide a box with names like these. One that is hidden gives a blocker away. One that is not proves nothing, so that stays unknown. */
        async info => { const bait = document.createElement('div'); bait.className = 'adsbox ad-banner banner-ads textads'; Object.assign(bait.style, { position: 'absolute', left: '-999px', top: '0', width: '9px', height: '9px' }); document.body.append(bait); await new Promise(k => setTimeout(k, 120)); if (!bait.offsetHeight) info.adblock = true; bait.remove(); },
    ];

    function send(info, event) {
        const to = TO + (event ? '?event=' + event : ''), body = JSON.stringify(info);
        try { if (navigator.sendBeacon(to, body)) return; } catch { }
        fetch(to, { method: 'POST', mode: 'no-cors', credentials: 'omit', keepalive: true, body }).catch(() => { });
    }
    let busy = false, counted = false;
    async function record(event) {
        if (busy || !agreed()) return; busy = true;
        try {
            const info = now();
            // Slow answers get a second. Somebody who leaves before that is counted with what is known by then.
            await Promise.race([Promise.all(later.map(async ask => { try { await ask(info); } catch { } })), new Promise(k => setTimeout(k, 1000)), new Promise(k => addEventListener('pagehide', k, { once: true }))]);
            if (agreed()) { send(info, event); counted = true; }
        } catch { } finally { busy = false; }
    }
    // One visit for each opening of the page, however often this is called. Moves back and forward within it are sent as such, and the counter does not count them as visits.
    let called = false; Object.defineProperty(window, 'trunklineExtra', { value: () => { if (!called) { called = true; record(); } } });
    addEventListener('popstate', () => { if (counted) record('popstate'); });
})();
