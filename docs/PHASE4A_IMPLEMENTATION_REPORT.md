# Phase 4A — Departure feasibility, personal items, history, battery report and shortcut links

**Scope:** `P4-01`, `P4-02`, `P4-03`, `P4-04` in [PHASED_IMPLEMENTATION_CHECKLIST.md](PHASED_IMPLEMENTATION_CHECKLIST.md). Based on merged `main` (`6d504fa`, after PR #12). One reviewable PR, not a deployment. Stranded assistance (`P4-05`, `P4-06`) is left for Phase 4B.

**Nothing in this phase detects a departure automatically.** No geofence, background location, Bluetooth, push notification, server or cloud connection is introduced.

## 1. Feasibility findings (`P4-01`, `P4-03`, `P4-04`)

Investigated for the owner's Android phone running this app as an installed PWA in Chrome. Findings reflect platform documentation checked on 2026-12-13; re-check before relying on them, because browser capabilities change.

### P4-01 · Automatic departure checks (geofence + notification) — **not feasible as a PWA**

| Capability needed | What the web platform offers | Consequence |
| --- | --- | --- |
| Know that the user left the office | The Geolocation API works only while the page is open and in use. There is no web Geofencing API. Service workers cannot read location. | The app cannot notice a departure while closed or in the background. |
| Wake up in the background on a schedule | Periodic Background Sync exists only in Chromium for installed apps. The browser decides the frequency from engagement (typically hours apart, not guaranteed), and it has no location access. | Unsuitable for “you just left the office”. |
| Show a local reminder at a time or place | Notifications need the page open, or a **server** sending Web Push. Chrome's Notification Triggers API (scheduled local notifications) was **discontinued** without launching. | No local scheduled or location-triggered reminder. A push server would still not know where the user is. |

**Decision:** keep the **manual check as the guaranteed path** and make it faster to open, without claiming automation:

1. **Home-screen shortcuts** (Web App Manifest `shortcuts`): after installing, long-pressing the app icon on Android offers *Departure check*, *Emergency guide* and *Stranded options*.
2. **A plain link** `…/?open=departure` (copy button on the Departure screen). A phone automation app that the owner already trusts (for example Samsung Modes & Routines, Tasker or MacroDroid) may be able to open a URL when leaving a place. **The phone's automation handles the location; this app never receives it.** Whether a particular automation app supports a “leave place → open URL” routine on the owner's phone is **unverified** and must be tested on the device.
3. A **native Android wrapper** (for example a Trusted Web Activity plus a native geofence) is the only route to true automatic checks. It would add Play Services location permissions, background-location review and a separate build. Out of scope; recorded as a future option.

### P4-03 · Bluetooth item tags — **not supported in this PWA**

- Web Bluetooth (Chrome on Android) requires a user gesture and a device chooser, connects to devices exposing standard GATT services, and cannot scan in the background. The scanning API (`requestLEScan`) is only a draft Community Group report and is not generally available.
- AirTag (Apple Find My), Tile and Galaxy SmartTag (SmartThings Find) use proprietary, encrypted protocols tied to their vendors' apps and networks. A web page cannot read their “last seen” state.

**Decision:** no tag integration. The app must never show “tag last seen” or infer that an item is missing. Revisit only with a native app and a vendor-supported SDK.

### P4-04 · Battery / charging context — **implemented where the browser reports it**

- The Battery Status API (`navigator.getBattery()`) is available in Chromium-based browsers, including Chrome on Android. It is **not** available in Safari or Firefox.
- The Phone tile shows “Browser reports 64% · not charging” when supplied, or “Battery not reported by this browser” otherwise. It is never estimated. Some browsers and privacy settings may report a fixed or rounded value, so it is labelled as the browser's report.
- At or below 20% and not charging, a calm reminder suggests charging or bringing a power bank. It never blocks the check.

### Sources

- Chrome for Developers — [Notification Triggers API](https://developer.chrome.com/docs/web-platform/notification-triggers) (“development … has ended”).
- MDN — [Web Periodic Background Synchronization API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Periodic_Background_Synchronization_API), [Geolocation API](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API), [Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API).
- MDN — [Web Bluetooth API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API); Web Bluetooth CG — [Web Bluetooth Scanning (draft)](https://webbluetoothcg.github.io/web-bluetooth/scanning).
- MDN — [Battery Status API](https://developer.mozilla.org/en-US/docs/Web/API/Battery_Status_API).
- MDN — [Web app manifest `shortcuts`](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/shortcuts).

## 2. What is visible (`P4-02`, `P4-04`)

- **Edit my items** on the Departure screen: hide or show the four original items (wallet, transit pass, phone, keys) and add up to **6 personal items** (for example an office ID card). At least one item always stays in the check. Duplicate or blank names are refused.
- **Three outcomes, each saved to Departure history:** *All with me* (confirmed), *Something's missing* (records which visible items were not confirmed, then opens Stranded options) and *Not relevant · Dismiss* (previously only navigated away; now recorded).
- **Departure history** panel: the latest 8 of up to 60 saved checks, with JST time, outcome, items not confirmed, the browser battery report at the time (if any) and an *Opened from shortcut link* tag. *Clear history* asks for confirmation and does not touch the Activity log.
- **Activity log:** confirmations are logged as before (now listing the actual items). *Something's missing* adds a log entry naming the unconfirmed items. Dismissals are kept in departure history only, to avoid filling the log.
- **Shortcut launch band:** when opened through `?open=departure`, the screen says so and states that the app does not know where the user is or why the link was opened. The `open` parameter is removed from the address so a reload is not mistaken for another launch.
- Only `departure`, `incident` and `stranded` can be opened this way. The emergency guide still opens from a shortcut even if stored records are quarantined; the original bytes are never overwritten.

## 3. Compatibility and privacy

- The `disaster-management:v1` key and version are unchanged. The original `departure: {wallet,pass,phone,keys}` booleans are kept exactly. New **optional** fields:
  - `departureSetup: {hidden: [...core ids], custom: [{id:'d-N', title, checked}], nextId}`
  - `departureHistory: [{at, outcome: confirmed|missing|dismissed, source: in-app|shortcut, confirmed: [...titles], unconfirmed: [...titles], battery: {level, charging}|null}]`
- Old records open with the four original items and an empty history. Nothing is inferred about past departures.
- Malformed optional entries (bad IDs, blank titles, unknown outcomes, invalid dates or battery values) are dropped during load; the rest of the record is kept. If every item would be hidden, the original four are shown again.
- History stores item **titles**, not locations. The battery snapshot is only stored inside an entry the user saves. Plain JSON export, encrypted export, import and erase cover the new fields automatically because they are part of the same record.
- Offline shell revision `disaster-management-app-v13` → `v14` to cache `phase4a.css`. Cleanup still removes only this app's older caches. Shortcut URLs (`./?open=…`) resolve to the cached shell offline.

## 4. Tests

- `tests/phase4a.test.mjs` (Node, 12 checks): old v1 records; adding, checking and confirming personal items across reload; duplicate, blank and limit handling; never hiding every item; hidden items excluded from outcomes; dismissal recorded only in history; 60-entry cap and confirmed clearing; damaged optional fields; battery shown only when supplied (low, charging and malformed reports); shortcut allow-list, history labelling, URL clean-up and incident resume; quarantined storage; copied link; manifest, shell and touch-target CSS; no geolocation-watch or Bluetooth calls.
- `tests/phase4a-browser.test.mjs` (Chromium): real keyboard item editing, hide and toggle, reload persistence, *Something's missing* history, copied link, shortcut launch labelling and URL clean-up, manifest shortcuts, offline cold launch of `?open=incident` and `?open=departure` with another app's cache preserved, no horizontal overflow at 320/375/412/768 px, no page errors and no external requests. Screenshots are uploaded as the `phase4a-mobile-reference` CI artifact.
- Existing suites were updated only for the `v14` cache name, the extra shell file and the 18-file precache count.

## 5. Release gates still open

- Owner review of the Departure screen on the physical Android phone: editor, history, battery text and Japanese wrapping.
- Install the updated PWA and confirm that long-pressing the icon shows the three shortcuts and that each opens offline.
- Optional: test whether the owner's automation app can open the copied link on leaving a place. Record the result; do not promise it in the UI.
- Merge does not deploy by itself; Pages deployment and the v13 → v14 upgrade on the phone remain to be verified (same as `P1S-02`).

## Next step

Phase 4B: stranded assistance (`P4-05`, `P4-06`) — reviewed operator/ATM/police-box/contact guidance with explicit uncertainty, and the owner's own ordering of fallbacks (a personal Plan A/B/C) with user-entered time and cost labelled as estimates.
