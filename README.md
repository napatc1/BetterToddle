# BetterToddle

An unofficial Chrome extension (Manifest V3) that restyles [Toddle](https://toddleapp.com) (web.toddleapp.com). It is not made by or affiliated with Toddle.

It only changes how pages look and load. It does not read, store or send your login details.

## Features
- **Modern look:** a dark navy theme with a blue accent, rounded rows and softer borders.
- **List layouts:** the home tiles and the class lists are shown as tidy single-column rows.
- **Dark mode:** turns light panels navy and adjusts text colour for contrast.
- **Loading line:** replaces the loading ball with a thin sliding line.
- **Page animations:** a short fade when you open another section.
- **Paste images:** paste an image into a message box to attach it.
- **Speed options:** block trackers, skip drawing off-screen rows, lazy-load images.

Every option can be switched on or off in the extension's popup.

## Install
1. Download this repository (**Code → Download ZIP**) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the unzipped folder (the one with `manifest.json`).
4. Reload Toddle.

Chrome may show a notice about developer-mode extensions at startup. That is normal for extensions installed this way.

## Notes
Toddle's page structure isn't public, so the styling works by detecting colours and common patterns. Some parts of the site may look off; switch **Modern look** off in the popup to go back to the normal style.

## Automatic Chrome Web Store uploads
Pushing a higher `version` in `manifest.json` to `main` builds a store zip and submits it to the Chrome Web Store for review (`.github/workflows/publish-cws.yml`).
Repository secrets needed: `CWS_EXTENSION_ID`, `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN`.
