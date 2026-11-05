# iOS store builds on this Mac: signing with the EAS certificate

Written for goodparts-5ftl (2026-11-05). Nick's rule since 2026-11-04 is to build locally and keep
EAS cloud builds for emergencies, and the first two local store builds of Simple Rituals 1.0.5 both
died in export with:

```
error: exportArchive Provisioning profile "*[expo] com.feelingmindful.simplerituals AppStore …" doesn't include signing certificate "Apple Distribution: Example Team (ABCDE12345)".
```

## The command

From the repo root, one build at a time, never alongside an EAS cloud build:

```bash
node scripts/eas-build-local-ios.mjs simplerituals                      # production profile
node scripts/eas-build-local-ios.mjs simplerituals -- --non-interactive  # extra arguments go to eas build
EAS_LOCAL_BUILD_ARTIFACT_PATH=~/Desktop/sr.ipa node scripts/eas-build-local-ios.mjs simplerituals
```

The same script serves every app under `apps/` with an `eas.json` (`becomingone`, `shanks-awareness`,
`goodparts`, `roster`); the certificate is the team's, not the app's. It is not an npm script: an
app's `package.json` `scripts` field is a fingerprint input, and so is `eas.json`, which is why the
fix lives in the environment rather than in either file.

The build prints the usual EAS phases. Two lines matter:

- `[PREPARE_CREDENTIALS] Fingerprint = "<SHA-1>", common name = <CN>` names the certificate EAS
  imported. The script's default identity must match that common name.
- `[RUN_FASTLANE] | export_options.signingCertificate | …` shows the export is pinned too. If that
  row is missing, the environment did not reach fastlane.

## Why the builds failed

`eas build --local` imports EAS's distribution certificate (SHA-1
`59F9E8EC5A24A11041D1377779ABD998B5A0891B`, common name
`iPhone Distribution: Example Team (ABCDE12345)`) into a temporary keychain and
installs the matching App Store profile. It then configures the Xcode project for manual signing
with `CODE_SIGN_IDENTITY = "iPhone Distribution"`: the generic family name, not the certificate.
`@expo/build-tools` passes the exact common name only for development (`internal`) builds.

Xcode resolves the family name across every keychain in the search list. Nick's login keychain
holds other valid distribution certificates for the same team and for his personal team
(`Apple Distribution: Example Team`, `Apple Distribution: Example Person`). Xcode
picks one of those, the EAS profile does not list it, and signing fails. The archive step and the
export step make this choice independently: the export reads `signingCertificate` from the
exportOptionsPlist, and EAS's generated Gymfile leaves that key unset, so Xcode again chooses by
family and picks the login-keychain certificate even when the archive was signed correctly.

An EAS cloud builder has an empty login keychain, which is why the same job succeeds there.

## The fix

fastlane gym reads its options in this order: command line, then environment, then the Gymfile,
then defaults. EAS writes a Gymfile, so anything the Gymfile does not set can come from the
environment, and anything it does set can be overridden there. The script sets two variables:

- `GYM_XCARGS='CODE_SIGN_IDENTITY="iPhone Distribution: Example Team (ABCDE12345)"'`
  pins the archive. The Gymfile sets no `xcargs`, so this adds to it.
- `GYM_EXPORT_OPTIONS=<plist>` replaces the Gymfile's `export_options` with a plist carrying
  `method`, `signingStyle: manual` and `signingCertificate` set to the same common name. gym then
  detects `provisioningProfiles` from the project's build settings itself (the log line
  `Detected provisioning profile mapping`), so the profile's UUID, which changes whenever EAS
  regenerates the profile, is never written down.

The Gymfile's `export_xcargs` (`OTHER_CODE_SIGN_FLAGS="--keychain <temp keychain>"`) is left in
place; the script refuses to run if `GYM_EXPORT_XCARGS` is set, because that would drop the
keychain flag.

Nothing changes in any keychain, search list or certificate. Nothing changes in `eas.json`,
`package.json` or `app.json`, so the runtime version of shipped builds is untouched.

### Why the common name rather than the SHA-1

Both `CODE_SIGN_IDENTITY` and `signingCertificate` accept a 40-digit SHA-1 as well as a name. The
common name is the default because it survives a certificate rotation on EAS (a renewed certificate
keeps its common name), and because no certificate in the login keychain shares it: the login
keychain's Feeling Mindful certificates are `Apple Distribution: …`, the EAS one is
`iPhone Distribution: …`, and codesign treats an exact common-name match as unambiguous. If a
certificate with that exact common name ever lands in the login keychain, pass the SHA-1 from the
`PREPARE_CREDENTIALS` line instead:

```bash
node scripts/eas-build-local-ios.mjs simplerituals --identity 59F9E8EC5A24A11041D1377779ABD998B5A0891B
```

### Alternatives not taken

- **A dedicated macOS user with an empty login keychain.** It works, which is why cloud builders
  work, but it means a second user account with its own Xcode command-line setup, Node (mise), npm
  cache, EAS login and App Store Connect key, and switching users for every build. Two environment
  variables do the same with none of that. If the environment approach ever stops working, the
  steps are: System Settings → Users & Groups → add a Standard user; log in as that user once; sign
  in to Xcode's command-line tools (`xcode-select`), install mise and Node 22, run `npx eas-cli
  login`; clone the repo under that user and run the same `eas build --local` there.
- **Moving certificates out of the login keychain.** Does not scale and touches Nick's credentials.
- **`ios/Gymfile` in the repo.** Managed workflow: `ios/` is generated during the build and is a
  fingerprint input when present.
- **An EAS build hook in `package.json`.** Fingerprint input.

## Verification (2026-11-05)

Two production-profile builds from `main` at 60895120c:

1. `GYM_XCARGS` alone: archive signed with the EAS certificate, export failed with the error above
   (the export still chose the login-keychain certificate).
2. `GYM_XCARGS` plus `GYM_EXPORT_OPTIONS`: `Successfully exported and signed the ipa file`.

On the resulting `.ipa`:

- `codesign -dvv Payload/SimpleRituals.app`: `Authority=iPhone Distribution: Example Team (ABCDE12345)`,
  `TeamIdentifier=ABCDE12345`; `codesign --verify --deep --strict` passes.
- The leaf certificate's SHA-1 is `59F9E8EC5A24A11041D1377779ABD998B5A0891B`, the same one the
  embedded `embedded.mobileprovision` (`*[expo] com.feelingmindful.simplerituals AppStore …`,
  no `ProvisionedDevices`, `get-task-allow` false) lists.
- `xcrun altool --validate-app -f <ipa> -t ios --apiKey … --apiIssuer …` reached App Store Connect
  and reported no signing, provisioning or entitlement error. Its two errors were about the version
  train (1.0.4 is already approved; a release build carries the next version), which the signing
  fix does not touch. `eas submit` has no validate-only mode; altool's validation is the same
  server-side check without the upload. altool looks for `AuthKey_<KEY_ID>.p8` in a fixed list of
  directories (`xcrun altool --help` names them, and the environment variable that adds one); a
  symlink to the real key in a `chmod 700` scratch directory, removed afterwards, satisfies it
  without copying the key.

## Side effects to know

- The production profile has `autoIncrement: true` with `appVersionSource: remote`, so every local
  build, including a throwaway verification, consumes one remote build number. The two builds above
  moved Simple Rituals from 36 to 38.
- `EAS_LOCAL_BUILD_SKIP_CLEANUP=1` keeps the working directory under `$TMPDIR/eas-build-local-nodejs/`
  but not the temporary keychain: EAS destroys that in `CLEAN_UP_CREDENTIALS` regardless, so a
  failed export cannot be retried without a new build.
- Submitting the `.ipa` (`eas submit --platform ios --profile production --path <ipa>`) is a separate,
  coordinator-owned step. This script never submits.
