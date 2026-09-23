// Sentry's Metro config, not Expo's default.
//
// `getSentryExpoConfig` wraps `expo/metro-config`'s `getDefaultConfig` and adds the
// serializer that stamps a **debug ID** into the JS bundle. Without that stamp an
// uploaded source map has nothing to match against, so every release stack trace stays
// minified — the build still succeeds and Sentry still receives events, which is what
// makes the omission so easy to miss.
//
// This was found by pulling the shipped bundle out of build 21's IPA and finding no
// debug ID in it: `SENTRY_DISABLE_AUTO_UPLOAD` had been removed from the production
// profile and `SENTRY_AUTH_TOKEN` was present, but with no metro.config.js the repo was
// using Expo's default config and no debug ID was ever injected.
// See context/decisions/023-report-handled-errors-to-sentry.md.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

const config = getSentryExpoConfig(__dirname);

module.exports = config;
