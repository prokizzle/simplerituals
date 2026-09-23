# Production dependency audit

Last reviewed: 2026-07-24  
Owner: mobile

`npm audit --omit=dev --audit-level=high` reports zero high or critical
findings after lockfile-only updates to `brace-expansion`, `js-yaml`, `postcss`,
`protobufjs`, `shell-quote`, and `websocket-driver`.

Twelve moderate findings remain in Expo 57's build/prebuild toolchain through
`@expo/config-plugins` → `xcode` → `uuid`. npm's suggested forced fix downgrades
Expo-era packages and is not compatible with this SDK 57 app. Recheck when Expo
57 publishes patched tooling and during the next SDK upgrade.
