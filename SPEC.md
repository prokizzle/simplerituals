# SimpleRituals production code readiness

## §G

Ship production-ready iOS code + Android-compatible build → Expo SDK 57, ⊥ user-data loss, complete account deletion, lifetime-only IAP, durable ritual state, recoverable startup, tested release paths.

## §C

C1: Expo SDK 57 stable only; React Native 0.86; React 19.2.3; Node ≥22.13.
C2: Upgrade SDK 56 → 57 in one step; use exact v57 docs before Expo API edits.
C3: CNG owns gitignored `ios/` + `android/`; regenerate via `npx expo prebuild --clean`; ⊥ hand-edit/commit generated files.
C4: Firebase + Firestore remain production backend; Supabase stays flag-off + ⊥ iOS release gate.
C5: Reminders 100% on-device via `src/notifications/scheduler.ts`; ⊥ shared backend push.
C6: `done` derives from per-day completion docs; ⊥ persist `done` on ritual docs.
C7: Anonymous auth first; Apple/Google link optional; account switch ! preserve anonymous data.
C8: Pro = non-consumable lifetime purchase; ⊥ subscription products/copy/actions.
C9: iOS production ! `EXPO_PUBLIC_RC_IOS_KEY`; Android production ! `EXPO_PUBLIC_RC_ANDROID_KEY`; Google + Sentry optional/self-disable; Firebase public prod config fallback allowed; private secrets ⊥ client.
C10: 200 lines of code per file and one component per file, enforced by `src/sourceShape.test.ts`; Biome lints (root `biome.json`); tests use Vitest + React Native Web aliases.
C11: Website + ASC metadata ⊥ scope; app code, build config, backend deletion endpoint, tests in scope.
C12: Existing user changes preserved; `.superpowers/` untouched.
C13: First release = iPhone; iPad unsupported; Android export/type compatibility required; Android production build/QA deferred.
C14: Enabled production paths block release; hidden/flag-off feature debt ⊥ release gate.

## §I

I.expo: `package.json`, `package-lock.json`, `app.json`, `eas.json` → Expo SDK 57 / React Native 0.86; `ios/` + `android/` generated/gitignored.
I.native: `expo-apple-authentication`, `expo-auth-session`, `expo-notifications`, `expo-splash-screen`, `expo-store-review`, `@sentry/react-native`, `react-native-purchases`.
I.auth: `src/backend/accountLinking.ts` → `linked {uid}` \| `switched {uid}`.
I.merge: Firestore `/users/{uid}/{rituals,completions,profile}` → existing-first ritual union + completion-id union.
I.delete: `src/backend/dataReset.ts` → verified remote data + provider credential + auth-user deletion.
I.revoke: `simpleRitualsAppleRevoke` in `backend/firebase/functions/src/simple-rituals-apple-revoke.ts` (monorepo root) → `POST https://us-central1-<project>.cloudfunctions.net/simpleRitualsAppleRevoke`, `Authorization: Bearer <Firebase ID token>` + `{authorizationCode}`; `204`.
I.iap: RevenueCat current offering → product `com.feelingmindful.simplerituals.pro.lifetime` + `PRODUCT_CATEGORY.NON_SUBSCRIPTION`; entitlement `Simple Rituals Pro`.
I.state: `src/store/ritualStore.ts` → optimistic ritual/completion state + durable backend result.
I.startup: `App.tsx` → loading \| onboarding \| feed \| recoverable error.
I.test: `npm run typecheck`; `npm run lint`; `npm test`; `npx expo-doctor@latest`; `npx expo export --platform ios`; `npx expo export --platform android`.
I.e2e: `maestro/` → one enabled-path smoke: onboarding, custom ritual CRUD, relaunch persistence, startup retry.
I.release: EAS iOS development + production builds → physical iPhone QA; Android export compatibility.

## §R

R1: Expo SDK 57 → React Native 0.86, React 19.2.3, Node ≥22.13; iOS ≥16.4, Android ≥7. https://docs.expo.dev/versions/v57.0.0/
R2: Upgrade → `npx expo install expo@^57.0.0 --fix`, `npx expo-doctor@latest`, regenerate CNG projects, rebuild dev client. https://expo.dev/changelog/sdk-57
R3: SDK 57 `expo prebuild` cleans/regenerates native projects by default. https://expo.dev/changelog/sdk-57
R4: Apple-linked deletion → reauthenticate, obtain authorization code, revoke token, delete account. https://firebase.google.com/docs/auth/ios/apple
R5: Sign in with Apple deletion ! revoke tokens; manual revoke fallback only when token/code unavailable. https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple

## §V

V1: installed Expo graph → SDK 57-compatible versions + React Native 0.86 + React 19.2.3 + single native-module copy.
V2: `npx expo-doctor@latest` → 0 failed checks.
V3: §I.test commands → exit 0; lint errors 0; enabled-path tests ⊥ todo/skip.
V4: generated iOS development/production builds → iPhone boot without native-module/config crash; Android export → exit 0.
V5: existing-account collision → snapshot anonymous rituals/completions/profile before session switch.
V6: migration merge → existing ritual order retained; anon-only rituals appended; ritual-id collision existing wins; completion ids union by date/window; custom merge → `activePackId=null`.
V7: migration journal persisted before source delete; switch failure → restore source or retain journal + visible retry; ⊥ success copy.
V8: migration order → prove destination sign-in on a detached in-memory Auth; settle any pending journal (⊥ start while one remains); snapshot+journal (destination recorded, server reads only); delete source Firestore while old session active; adopt destination session; merge, verify destination, rebind RevenueCat, clear journal. ⊥ delete before destination sign-in succeeds; ⊥ re-send a nonce-bound credential (switch with the conflict's pendingToken).
V9: account deletion success → all app data deleted + auth user deleted + local state/reminders cleared.
V10: linked-account deletion → provider reauthentication before destructive work; cancellation/failure preserves retry path.
V11: Apple-linked deletion → fresh authorization code + Firebase ID token; endpoint verifies uid/provider, rejects replay, keeps Apple secret server-only, idempotently revokes before auth-user deletion; failure ⊥ success.
V12: deletion failure → actionable UI; ⊥ “Data deleted”; local session remains recoverable.
V13: paywall purchasable packages ∀ → `product.identifier === "com.feelingmindful.simplerituals.pro.lifetime"` + `product.productCategory === PRODUCT_CATEGORY.NON_SUBSCRIPTION`.
V14: non-allowlisted RevenueCat package → filtered + diagnostic; ⊥ render/purchase.
V15: paywall/settings copy/actions ∀ → lifetime/non-consumable semantics; restore retained; manage-subscription removed.
V16: ritual `done` ∀ → today completion doc only.
V17: completion write success → optimistic state retained; failure → rollback or explicit retry; rapid writes serialize latest state.
V18: postpone success → order persisted atomically; any failure → local rollback + visible retry; ⊥ partial remote order.
V19: startup auth/read failure → error screen + retry; retry success → normal onboarding/feed without restart.
V20: iOS production missing `EXPO_PUBLIC_RC_IOS_KEY` or Android production missing `EXPO_PUBLIC_RC_ANDROID_KEY` → preflight/build failure; Google/Sentry optional; Firebase public prod fallback accepted.
V21: physical iPhone QA → configured provider link-switch, deletion/revocation, local notifications, lifetime purchase/restore pass.
V22: `npm audit --omit=dev` critical/high finding → fixed or documented unreachable with owner + follow-up.
V23: production iOS archive → expected `PrivacyInfo.xcprivacy`, Sign in with Apple entitlement, bundle id, version/build, ⊥ unexpected permissions.

## §T

id|status|task|cites
T1|x|upgrade Expo SDK 57 + React Native 0.86 via `npx expo install expo@^57.0.0 --fix`; update lockfile + Node engine|V1,I.expo
T2|x|review SDK 57 + package changelogs; fix app API/type changes; update `AGENTS.md` + Settings SDK label|V1,I.expo,I.native
T3|x|run clean prebuild without committing native output; resolve duplicate `expo-constants`; run Expo Doctor|V1,V2,I.expo
T4|x|add SDK 57 regression tests for auth-session, Apple auth, DAILY notifications, splash, store review, Sentry, RevenueCat|V3,V4,I.native
T5|x|add Firebase account snapshot + merge + durable migration journal|V5,V6,V7,I.auth,I.merge
T6|x|fix Firebase switch order: journal, source delete, switch, merge, verify, RevenueCat rebind, journal clear|V7,V8,I.auth,I.merge
T7|x|hard-disable Supabase production flag; parity deferred until backend flip|V8,I.auth
T8|x|add provider-aware reauthentication + deletion state machine|V9,V10,V12,I.delete
T9|x|add backend Apple revoke endpoint: Firebase token auth, uid/provider bind, one-use code, idempotency, server-only secret; add client call|V11,I.revoke
T10|x|complete Firebase auth-user deletion; production preflight rejects Supabase backend|V9,V12,I.delete
T11|x|add deletion tests: anonymous, Apple, Google, cancel, reauth failure, revoke failure, data failure, auth failure|V9,V10,V11,V12,I.delete,I.revoke
T12|x|allowlist lifetime product id + non-subscription category at offering and purchase boundaries|V13,V14,I.iap
T13|x|remove subscription rendering/actions/copy; retain lifetime restore UX|V15,I.iap
T14|x|serialize completion writes; rollback/queue retry + user feedback on failure|V16,V17,I.state
T15|x|persist Firebase postpone order atomically; rollback + retry on failure|V18,I.state
T16|x|add startup error view + retry; cover auth/read/offline recovery|V19,I.startup
T17|x|replace enabled-path `it.todo`; add account, IAP, sync, startup integration coverage; flag-off debt deferred|V3,V5,V9,V13,V17,V18,V19,I.test
T18|x|add one Maestro enabled-path smoke flow|V3,V19,I.e2e
T19|x|add iOS RevenueCat preflight + complete `.env.example` without values|V20,I.release
T20|x|triage production dependency audit after SDK upgrade|V22,I.expo
T21|~|run §I.test; build iOS development client; physical iPhone QA|V2,V3,V4,V21,I.test,I.release
T22|x|build fresh iPhone-only production candidate; inspect privacy manifest/entitlements/config; release only after blocking invariants pass|V1,V2,V3,V4,V21,V22,V23,I.release

## §B

id|date|cause|fix
SIM-218|2026-09-24|Apple sign-in to an existing account: the link sent no `returnIdpCredential`, so the conflict carried no credential; the switch re-sent the spent Apple token (`auth/missing-or-invalid-nonce`) after deleting the source; the source was restored; the failure was unreported|link asks for the IdP credential, switch with the pendingToken, prove the destination before any delete, report sanitized sign-in failures (decision 029, V8)
