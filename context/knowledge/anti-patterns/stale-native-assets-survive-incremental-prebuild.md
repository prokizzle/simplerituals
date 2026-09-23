# Anti-pattern: Stale native assets survive an incremental prebuild

## The Anti-pattern

Changing `assets/splash.png`, `assets/app-icon.icon/`, or the icon/splash keys in
`app.json`, then running `npx expo run:ios` and treating what launches as proof the new
asset works.

## Why It Looks Reasonable

`expo run:ios` runs prebuild. The build succeeds, the app installs, the app launches. Every
signal says the change shipped.

It did not. Icons and splash images are **baked into the native project at prebuild time** —
the splash into `ios/SimpleRituals/Images.xcassets/SplashScreenLogo`, the icon into
`ios/SimpleRituals/app-icon.icon` and `Assets.car`. `expo run:ios` reuses an existing
`ios/` rather than regenerating it, so the assets it compiles are whatever was there before.
Nothing errors, because nothing is wrong from the build's point of view.

The result reads as "my asset is wrong" when the binary simply never received it.

## What Actually Breaks

A new launch image was written to `assets/splash.png` and the app rebuilt and relaunched.
The launch screen still showed Expo's concentric-circles placeholder. The native copy told
the story:

```
ios/.../SplashScreenLogo.imageset/image.png   dated 24 Jul, 200x200
assets/splash.png                             1200x720
```

The native asset predated the change by weeks. Everything downstream — including a launch
screenshot captured off the simulator — had been verifying a binary that never contained
the new art.

**EAS is unaffected.** It builds from a clean checkout and always prebuilds. That is exactly
why this survives: the thing you are about to submit is fine, while the thing you are
looking at is not.

Two traps sit around the fix:

- **`prebuild` rewrites `package.json`**, changing the `ios`/`android` scripts from
  `expo start --ios` to `expo run:ios`. Unrelated to your change; revert it with
  `git checkout package.json` unless you want it.
- **DerivedData keeps files the build no longer produces.** After all of the above, the app
  bundle still contained an `AppIcon60x60@2x.png` showing art from a long-dead build — Xcode
  does not prune removed resources from the product directory. It is unreferenced
  (`Info.plist` names `CFBundleIconName = app-icon`, which resolves through `Assets.car`) and
  therefore harmless, but it will mislead anyone inspecting the bundle to verify an icon.

## Do This Instead

Regenerate the native project whenever an icon or splash asset changes, then confirm the
generated asset is actually yours *before* spending a build on it:

```bash
npx expo prebuild --clean --platform ios
git checkout package.json   # undo prebuild's script rewrite

magick identify -format "%wx%h\n" \
  ios/SimpleRituals/Images.xcassets/SplashScreenLogo.imageset/*.png
shasum -a 256 \
  ios/SimpleRituals/app-icon.icon/Assets/icon.png \
  assets/app-icon.icon/Assets/icon.png    # the two hashes must match
```

When inspecting a built bundle, check mtimes against the binary before trusting a loose
file:

```bash
stat -f "%Sm %N" -t "%H:%M:%S" \
  "$APP/AppIcon60x60@2x.png" "$APP/Assets.car" "$APP/SimpleRituals"
```

Then verify against a **real launch screen and a real home-screen tile**. For anything whose
only correct output is visual, a rendered preview is not evidence. Both defects behind
[Decision: Brand mark and launch screen as native assets](../../decisions/022-brand-mark-and-launch-screen.md)
— the stale splash above, and an icon whose `cream` glyph vanished into an automatic light
background — passed `npm run typecheck`, `npm run lint`, 518 tests and `expo-doctor`. Only
looking at the device caught either.

## How It Is Enforced

Nothing automated can catch this: the build is legitimately successful, and no lint rule or
test can see inside a native asset catalogue. Enforcement is documentary and procedural:

- The Gotchas section of `AGENTS.md` carries it, worded around the symptom ("builds,
  installs, and launches **showing the old art, with no warning**") so it is findable by
  someone experiencing it rather than only by someone looking for it.
- The hash and `identify` checks above are the gate — they cost two seconds and fail loudly,
  where the build stays silent.

## Related

- [Decision: Brand mark and launch screen as native assets](../../decisions/022-brand-mark-and-launch-screen.md)
- [Decision: Design tokens and a single light theme](../../decisions/017-design-tokens-and-single-light-theme.md)
- [Project Intent](../../intent/project-intent.md)

## Status
- **Created**: 2026-08-05 (Phase: Learn)
- **Status**: Active
- **Note**: Discovered while replacing the scaffold splash and icon for SIM-182. The stale
  splash was found by comparing the native asset's date and dimensions against the source
  after a launch screenshot showed placeholder art.
