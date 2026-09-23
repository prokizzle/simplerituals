# Anti-pattern: `Platform.select` copy is unreachable under the RN-web test alias

## What happened

`PaywallView` built its legal line with:

```ts
const STORE_ACCOUNT = Platform.select({
  ios: 'Apple ID',            // the only branch that ships
  android: 'Google Play account',
  default: 'app store account',
});
```

`'Apple ID'` was wrong — Apple retired that name in favour of **Apple Account**, and the
App Store description states the purchase is "charged once to your Apple Account". A test
was added to catch exactly this:

```ts
render(<PaywallView onDismiss={vi.fn()} />);
expect(screen.getByText(/Apple Account/)).toBeInTheDocument();   // fails
```

It failed even after the source was corrected.

## Why

Component tests render through the `react-native` → `react-native-web` alias in
`vitest.config.ts`. Under that alias **`Platform.OS === 'web'`**, so `Platform.select`
returns the `default` branch every time. The `ios` branch — the only one users ever see —
is unreachable from any component test in this repo.

The dangerous part is that the negative assertion still passes:

```ts
expect(screen.queryByText(/Apple ID/)).toBeNull();   // passes, for the wrong reason
```

It passes because the rendered text was `app store account`, not because the iOS wording
was fixed. A suite written only that way reports green over shipping copy that was never
executed. This is the same shape as the `@expo/vector-icons` stub returning `null`: an
assertion that holds because the thing under test never ran.

## Instead

Keep platform-varying **copy** in a pure function that takes the OS, and let the component
pass `Platform.OS` in:

```ts
// paywallLegal.ts
export function storeAccountLabel(os: string): string {
  if (os === 'ios') return 'Apple Account';
  if (os === 'android') return 'Google Play account';
  return 'app store account';
}

// PaywallView.tsx
const DEFAULT_LEGAL = defaultLegalCopy(Platform.OS);
```

Every branch is then directly testable, and the component test is honest about its limits —
it guards the string generally and defers per-platform wording to the unit test.

`Platform.select` remains correct for *behaviour* that genuinely cannot run under jsdom.
The rule is narrower: **do not hide user-visible strings behind it**, because those are
precisely what a test should be able to assert.

## Smell test

Any `Platform.select` whose branches are strings a person reads. If a component test is the
only thing covering it, the shipping branch is unverified.

## Related
- [Decision: vitest + jsdom testing strategy](../../decisions/020-vitest-jsdom-testing-strategy.md)
- [Pattern: RN-web component test](../patterns/rn-web-component-test.md)
