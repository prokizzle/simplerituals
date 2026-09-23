# Production candidate audit

Audited: 2026-07-25
EAS build: `da6833a2-41a4-4c47-a70d-90fbaeeba147`

- Signed IPA: valid designated requirement; arm64.
- App identity: `com.feelingmindful.simplerituals`, version `1.0.0`, build `18`.
- Deployment: iOS 16.4 minimum; iPhone device family only.
- Entitlements: Sign in with Apple, production notifications, distribution
  signing (`get-task-allow=false`); no app extensions or background modes.
- Privacy: root manifest plus 13 dependency manifests, all valid; root manifest
  declares no tracking or collected data. No sensitive usage-description keys.
- Configuration: valid RevenueCat iOS key embedded; current offering `pro`
  contains lifetime product `com.feelingmindful.simplerituals.pro.lifetime`;
  production Supabase flag is off; legal URLs and hidden feature flags are
  present.
- Packaging: no development-client launcher/menu artifacts.

Submitted to TestFlight; Apple processing state is `VALID`. Release remains
blocked on physical iPhone QA and deployment of the Apple token-revocation
endpoint.
