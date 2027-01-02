# Riha Notes

Riha Notes is a free, open source Android note app for writing by hand. The repo is public, so never commit keys or personal details. The writing feel comes first; everything else serves it.

## What makes it special?

1. **Ink never waits.** Touch, drawing and saving happen in Kotlin. JavaScript sends settings and receives events, and is never in the path of a stroke.
2. **Notes are never lost.** Pages save themselves within a second of each change and when the app leaves the screen. Deleting goes through the trash.
3. **Offline.** The only downloads are the handwriting model, once per language, and app updates (GitHub Releases, plus the update manifest endpoint on `rihanotes.nexzen.sh`). The only upload is the optional backup to the user's own Google Drive.

## Monorepo

A Bun workspace with two apps and no shared package until something is actually shared:

- `apps/mobile` is the Expo app. Everything below is about it, with paths relative to it, unless it says otherwise.
- `apps/web` is the Astro site at rihanotes.nexzen.sh. It has its own `AGENTS.md`; read it before working there.

Run `bun install` at the root. Root scripts call into the apps (`bun run apk`, `bun run dev:web`, `bun run verify`), or use `bun run --cwd apps/<app> <script>`. The signing key stays at the root in `.keys/`.

## Branches and releases

- Branch from `dev` and open pull requests into `dev`. `main` only gets merges from `dev`.
- **A merge to `main` is a release.** If `apps/mobile` changed (tests, docs and lint rules do not count), `.github/workflows/release.yml` publishes a new version that installed apps update to. If `apps/web` changed, Vercel publishes the site. Never merge to `main` without the user's word.
- Versions count up by themselves from the last tag. Raise `version` in `app.json` only for a bigger jump.

## Expo has changed, do not trust your training data

Read the `expo` major version in `package.json` and use the matching docs at `https://docs.expo.dev/versions/v<major>.0.0/`.

## Easy ways to break things here

1. **Hermes is behind TypeScript.** `toSorted`, `toSpliced` and `Array.with` pass the type check and crash on the device. Use `src/lib/arrays.ts`.
2. **Changing the ink file format.** `PageStore.kt` writes a version number. Old files must keep opening. `PageFile.swift` reads and writes the same bytes, and both platforms' tests open the pages in `modules/riha-ink/fixtures`.
3. **Changing the signing key.** Updates stop installing, and removing the app deletes the notes. Never regenerate `.keys/`. The Google Drive login (Cloud project `rune-note`, whose ID and the key's alias `rune` still have the app's first name) is tied to this key and the package name too. If the key is ever lost, follow "If the signing key is lost" in `README.md`. Backups must never depend on the key.
4. **Hand-editing `android/` or `ios/`.** They are generated. Use `app.json`, or `modules/riha-ink` for native code.
5. **Drifting tokens.** Colours live in `src/global.css` with JS copies in `src/lib/design-tokens.ts`. Change both.
6. **Updating without a backup.** An automatic update must finish a Google Drive backup first, unless the user chose to go without. A failed backup stops the update.
7. **Deleting shared backup files.** Several backups use the same file in Drive. `DriveBackup.tidy` may only remove files that no kept backup of this install lists, and never those of another install.
8. **Prop order.** `InkEditorView` collects props and applies them together in `applyProps()`. Do not apply one in its setter.

## Verifying

- `bun run verify` at the root, plus `./gradlew :riha-ink:testDebugUnitTest` in `android/` after Kotlin changes.
- Debug and test the app only on the phone connected to T3 Code. Do not install or start an emulator, or use another device. If the phone is not connected, ask the user to connect it and wait.
- The iPad app is tested on the user's own iPad. After Swift changes, run `swift test` in `modules/riha-ink/ios`.
- Try ink changes there with a finger and, if possible, a stylus.
- Install packages with `bunx expo install <package>` inside `apps/mobile`.
- When permissions, network use or backups change, update the privacy policy in `apps/web` too.

## Where code lives

- `src/app/`: Expo Router screens only.
- `src/components/ui/`: base kit. `library/` and `editor/` hold the two halves of the app. Every icon comes through `ui/icons.ts` (Solar, bold duotone), which `bun run icons` writes from the list in `scripts/icons.ts`.
- `src/lib/editor-layout.ts`: decides where the editor's bars go for a screen size and the layout picked in the eye menu (docked, floating, focus). It also works out `barTop` and `barBottom`, which tell the canvas how much the floating bars cover.
- `src/stores/`: Zustand. `library-store` owns notebooks and folders, `tool-store` the pens, `settings-store` the rest.
- `src/services/`: `db` (SQLite), `indexer` (reads pages in the background for search), `files` (import, export, backup), `drive` (automatic Google Drive backup), `updates` (new versions from GitHub).
- `modules/riha-ink/`: `InkEditorView` is the canvas, `Actions` one class per gesture, `StrokeBuilder` the stabilizer and pressure, `Pencil` the graphite look, `ShapeRecognizer` and `ShapeTemplates` draw-and-hold shapes (one outline per template), `Layers` the cached bitmaps, `Recognizer` handwriting (one language model in memory at a time) and picture text, `Backup` the zip and the snapshot format, `DriveBackup` the daily upload of what changed, `Updates` installs new versions.
- `modules/riha-ink/ios/`: the engine for iPad, in Swift. `Core/` ports the Kotlin files of the same names, so change both. It must build without UIKit, as its tests run on the Mac. Still Android only: reading handwriting, search inside notes and Google Drive backup. Android only for good: installing updates.
- Page units are PDF points (1/72 inch), everywhere.

## Taste

- `bun`, `bun check`, `oxlint`, `oxfmt`. No `any`.
- Uniwind `className` with theme tokens. No raw colours, no `StyleSheet`.
- Avoid `useEffect` unless syncing with something outside React, and say why.
- Covers, app icon and artwork are our own. Keep it that way. Interface icons are Solar, credited in `README.md`.
