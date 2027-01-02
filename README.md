# Riha Notes

A free, open source handwriting app for Android tablets and phones. No account, no subscription, no server: everything stays on the device, unless you turn on the daily backup to your own Google Drive.

## Build the APK

```sh
bun install
bun run apk    # apps/mobile/dist/RihaNotes-<version>.apk, for 64-bit devices
```

Needs JDK 17 (`JAVA_HOME`) and the Android SDK (`ANDROID_HOME`).

The version is the one after the last release tag, or the one in `app.json` if that is higher. Set `APP_VERSION=1.2.3` to choose one.

The first build creates the signing key in `.keys/`. **Back that folder up.** Android only installs an update over the old app when both are signed with the same key, and it is not in git.

### If the signing key is lost

Backups do not depend on the key, so notes can still move to an app signed with a new one:

1. **On the tablet, before removing the old app:** Settings, "Back up everything". Removing the app deletes its notes. Send the file somewhere else too.
2. Run `bun run apk`. It makes a new key when `.keys/` is missing.
3. Get the new key's SHA-1:
   ```sh
   "$JAVA_HOME/bin/keytool" -list -v -keystore .keys/release.keystore -storepass "$(cat .keys/password.txt)" | grep SHA1
   ```
4. In the Google Cloud project `rune-note`, under Clients, add an Android client with the package `com.nexzen.rihanotes` and that SHA-1. It has to be the same project, because Drive only shows the app files made by its own project.
5. Remove the old app, install the new one, then use "Restore a backup" or "Restore from Google Drive".

Without step 4 the Drive login fails. You can still download the whole "Riha Notes" folder from Google Drive as a zip and open that with "Restore a backup".

To publish with the new key, also update the two `SIGNING_` secrets and the certificate in `.github/workflows/release.yml`. Installed apps cannot update to a new key by themselves.

## Release a new version

1. Work on a branch, and open a pull request into `dev`. The checks run on it.
2. Open a pull request from `dev` into `main` and merge it.
3. If something in `apps/mobile` changed besides tests, docs and lint rules, GitHub checks the native fingerprint against the latest APK:
   - **Same fingerprint (JS/UI only):** GitHub exports and signs a small JS update and publishes it under an `ota-*` release. Installed apps pick it up quietly via `rihanotes.nexzen.sh/api/updates` and apply it once you leave the app.
   - **Different fingerprint (Kotlin, packages, saved-data schemas, or a higher `version` in `apps/mobile/app.json`):** GitHub builds, signs and publishes a full APK under `v<version>`. Installed apps offer it or install it after a Google Drive backup.

For a bigger jump than the next patch, raise `version` in `apps/mobile/app.json`. The website publishes on the same merge when something in `apps/web` changed.

Both the APK signing key (`.keys/release.keystore`) and the OTA signing key (`.keys/ota/private-key.pem`) live in the `release` environment on GitHub, which only opens for `main`. GitHub never shows secrets again, so keep `.keys/` backed up. To upload them:

```sh
base64 < .keys/release.keystore | gh secret set SIGNING_KEYSTORE --env release
gh secret set SIGNING_PASSWORD --env release < .keys/password.txt
gh secret set OTA_SIGNING_KEY --env release < .keys/ota/private-key.pem
```

### Revert a bad OTA update

Run the **Rollback OTA** workflow in GitHub Actions (no rebuild needed, takes seconds):

- `target: embedded` sends a signed `rollBackToEmbedded` directive so devices revert to the APK's built-in JS bundle.
- `target: previous` (or `target: tag` with a specific `ota-*` tag) re-timestamps and re-signs that earlier OTA release and points the channel back to it.

## Develop

```sh
bun run android   # development build on a connected device
bun run verify    # format, lint, types, unused code, tests
bun run dev:web   # the website, rihanotes.nexzen.sh
cd apps/mobile/android && ./gradlew :riha-ink:testDebugUnitTest   # ink maths
```

Expo Go does not work, because the drawing surface is native code.

### On an iPad

An early version for trying the UI with an Apple Pencil. It can do what the Android app does, except reading handwriting, searching inside notes and backing up to Google Drive. Until then, use "Back up everything" in Settings for notes you cannot lose. It does not update itself.

Needs a Mac with Xcode, signed in to an Apple ID under Settings, Accounts, and CocoaPods (`brew install cocoapods`).

```sh
cd apps/mobile
bunx expo run:ios --device --configuration Release
swift test --package-path modules/riha-ink/ios   # ink, shapes, page files, PDFs and backups
```

With a free Apple ID the app stops opening after 7 days. Run the command again to renew it. The notes stay, as long as you do not delete the app.

## How it fits together

| Part                                                      | Where                                          |
| --------------------------------------------------------- | ---------------------------------------------- |
| Drawing, zooming, selection, saving ink, recognition, PDF | `apps/mobile/modules/riha-ink` (Kotlin)        |
| Library, toolbar, menus, settings                         | `apps/mobile/src` (React Native)               |
| Website and privacy policy                                | `apps/web` (Astro)                             |
| Notebooks, folders, search index                          | SQLite, `apps/mobile/src/services/db.ts`       |
| Ink                                                       | One small binary file per page, `PageStore.kt` |

See `AGENTS.md` for the details.

## License

GPL-3.0

Icons are from the [Solar icon set](https://solar-icons.dev) by 480 Design, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The lasso and the app icon are our own.
