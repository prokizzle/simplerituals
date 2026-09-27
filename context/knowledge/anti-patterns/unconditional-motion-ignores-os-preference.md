# Anti-pattern: Unconditional motion ignores the OS preference

## The Anti-pattern
Adding a `slide` sheet transition, a press-scale transform, or a custom
translate/opacity animation without checking the OS reduce-motion setting.

## Why It Looks Reasonable
The default motion often comes from a built-in prop (`animationType="slide"`) or a
shared primitive (`Touchable`'s pressed scale), so it can feel like the
accessibility work is already "handled elsewhere". And when the animation is small
or polished, it is easy to treat it as decoration rather than behavior.

## What Actually Breaks
SIM-198 found exactly that shape on the shipped Simple Rituals surfaces.
`PackPreviewSheet` always animated its translateY and scrim opacity, every shipped
sheet-style `Modal` always slid in, and the shared `Touchable` scaled on every
press. The app could truthfully claim screen-reader labels and touch-target sizes
while still ignoring a person's OS request for less motion.

## Do This Instead
Read the OS preference once through `useReducedMotion`, then gate transform-heavy
feedback and sheet transitions through it:

```typescript
const reducedMotion = useReducedMotion();

<Modal
  visible={visible}
  animationType={getModalAnimationType(reducedMotion)}
  presentationStyle="pageSheet"
/>

style={({ pressed }) => [
  styles.base,
  feedback === 'default' && pressed && !reducedMotion && { transform: [{ scale: 0.97 }] },
]}
```

`PackPreviewSheet` takes the same rule one step further: when reduced motion is on,
it swaps the spring/timing animation for an immediate visible/hidden state change.

## How It Is Enforced
- `src/hooks/useReducedMotion.test.ts` locks the AccessibilityInfo read, listener,
  cleanup, and the modal animation mapping.
- `src/components/PackPreviewSheet.test.tsx` proves the preview closes
  immediately when reduced motion is on.
- `src/components/Touchable.test.tsx` proves the shared press scale disappears
  when reduced motion is on.
- Decision 031 makes the hook-and-gate rule explicit for new motion work.

## Related
- [Decision: Reduced motion is read from the OS and gates transform-heavy feedback](../../decisions/031-reduced-motion-before-transforms.md)
- [Pattern: Accessible touchable declaration, doubling as the test selector](../patterns/accessible-touchable.md)

## Status
- **Created**: 2026-09-27 (Phase: Learn)
- **Status**: Active
- **Note**: Recorded after SIM-198 found that polished built-in sheet motion and shared
  pressed feedback still bypassed the OS accessibility preference.
