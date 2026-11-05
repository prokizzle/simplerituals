# Decision: Local store builds pin the EAS certificate through fastlane's environment

## Context
Since 2026-11-04 store binaries are built on Nick's Mac with `eas build --local`; EAS cloud builds
are an exception. The first two local production builds of Simple Rituals 1.0.5 failed in export:
`Provisioning profile "*[expo] com.feelingmindful.simplerituals AppStore …" doesn't include signing
certificate "Apple Distribution: Example Team (ABCDE12345)"`. 1.0.5 went out as a cloud
build (444b98fd) under that exception. goodparts-5ftl asked for a fix that does not change keychain
search lists or certificates.

The cause is in `@expo/build-tools`: for a `store` distribution it configures the Xcode project with
the generic `CODE_SIGN_IDENTITY = "iPhone Distribution"` (the exact common name is passed only for
`internal` builds), and its generated Gymfile sets no `signingCertificate` in the export options.
Xcode resolves the family name across the whole keychain search list and, on a Mac whose login
keychain holds other valid distribution certificates, picks one the EAS profile does not include.
Archive and export each make that choice; fixing the archive alone still failed in export.

## Decision
`scripts/eas-build-local-ios.mjs <app>` (repo root, tested by `scripts/eas-build-local-ios.test.mjs`
in the required `ci` job) wraps `eas build --local --platform ios` and sets two fastlane gym
variables, which gym reads before the Gymfile EAS writes:

- `GYM_XCARGS='CODE_SIGN_IDENTITY="iPhone Distribution: Example Team (ABCDE12345)"'`
  for the archive;
- `GYM_EXPORT_OPTIONS=<temporary plist>` with `method`, `signingStyle: manual` and
  `signingCertificate` set to the same common name for the export. gym merges the detected
  `provisioningProfiles` into it, so the profile UUID is never hard-coded.

The Gymfile's `export_xcargs` (the `--keychain` flag for EAS's temporary keychain) stays; the script
refuses to run with `GYM_EXPORT_XCARGS` set. `--identity` takes the certificate's SHA-1 if a
certificate with the same common name ever reaches the login keychain.

The runbook is `docs/ios-local-store-build.md`.

## Rationale
- The fix is two environment variables: no keychain, certificate or search-list change, which were
  out of bounds, and no edit to `eas.json`, `package.json` or `app.json`, which are fingerprint
  inputs and would have moved the runtime version of every shipped build.
- The common name over the SHA-1: it survives a certificate rotation on EAS, and no login-keychain
  certificate shares it (those are `Apple Distribution: …`), so codesign's exact match is
  unambiguous. The SHA-1 is printed in every build's `PREPARE_CREDENTIALS` line for the fallback.
- A wrapper rather than a documented pair of exports: forgetting the second variable reproduces the
  original failure after a 20-minute archive, and the script is one command for all five apps.

## Alternatives considered
- **A dedicated macOS build user with an empty login keychain.** Works for the same reason cloud
  builders work, but duplicates Xcode command-line setup, Node, the npm cache, the EAS login and the
  App Store Connect key, and needs a user switch per build. Kept as the documented fallback.
- **Parking certificates outside the login keychain one at a time.** Does not scale; Nick's
  credentials.
- **Committing `ios/Gymfile`.** Managed workflow: `ios/` is generated per build and is a fingerprint
  input when present.
- **An `eas-build-post-install` hook writing the Gymfile.** `package.json` `scripts` is a
  fingerprint input, and the keychain path and profile UUID are not known when the hook runs.

## Verification
2026-11-05, `main` at 60895120c, production profile: build 1 (`GYM_XCARGS` only) signed the archive
with the EAS certificate and failed in export; build 2 (both variables) exported a signed `.ipa`.
`codesign -dvv` shows `Authority=iPhone Distribution: Example Team (ABCDE12345)`, the
leaf certificate's SHA-1 is `59F9E8EC5A24A11041D1377779ABD998B5A0891B`, the embedded App Store
profile lists that certificate, and `codesign --verify --deep --strict` passes.
`xcrun altool --validate-app` reached App Store Connect and reported no signing, provisioning or
entitlement error; its two errors concerned the closed 1.0.4 version train, not the binary's
signature. Each verification build consumed one remote build number (36 → 38).

## Consequences
- Local store builds for any app run through the script. `eas build --local` by hand reproduces the
  failure on this Mac.
- If EAS changes its Gymfile to set `xcargs` or `signingCertificate`, the environment no longer
  overrides those keys; the `export_options.signingCertificate` row in the gym options table is the
  check.
