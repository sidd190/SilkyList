# SilkyList

Explore independent projects, draw a symmetrical silk cover, and publish a shareable project page. Browse and follow makers, filter their independent projects, or save individual projects. The studio includes undo, redo, local drafts, and PNG downloads.

## Run locally

With Node.js 24 or newer:

```sh
npm ci
npm start
```

Open http://127.0.0.1:3000. The server delivers local fonts and GSAP. No credentials are required. Remix a print on the gallery page or choose a starter in the studio. The server keeps projects, maker identities, follows and bookmarks in `data/silkylist.db`. Set `PORT` or `DATABASE_PATH` to override those defaults. Set `SEED_EXAMPLES=0` before starting an empty database to skip the four labeled example projects.

Projects are visible to anyone who can reach the server. Follows, bookmarks and edit access belong to the browser where they were created. Clearing its SilkyList cookie removes that browser’s access to its follows, bookmarks and edit controls. Unpublished project drafts are stored in the browser.

## Checks

```sh
npm ci
npm run check
npm test
CHROME_PATH=/path/to/google-chrome npm run test:browser
```

The browser runner starts a loopback server backed by an in-memory database. Set `SILKY_SCREENSHOTS` to an output folder to save desktop and mobile captures. It defaults to the NixOS Chrome binary if `CHROME_PATH` is omitted.

## Hosting boundary

This release defaults to loopback and is intended for a private local preview. A public deployment needs HTTPS, resource limits, content moderation, and a recovery-capable account system. The SQLite database should live on a persistent disk with backups.
