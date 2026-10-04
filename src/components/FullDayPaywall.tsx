import { Modal } from 'react-native';
import { useReducedMotion, getModalAnimationType } from '../hooks/useReducedMotion';
import type { PaywallTrigger } from '../revenuecat/purchaseFunnel';
import { PaywallView } from './PaywallView';

interface FullDayPaywallProps {
  visible: boolean;
  trigger: PaywallTrigger;
  onDismiss: () => void;
}

export function FullDayPaywall({ visible, trigger, onDismiss }: FullDayPaywallProps) {
  const reducedMotion = useReducedMotion();

  return (
    <Modal
      visible={visible}
      animationType={getModalAnimationType(reducedMotion)}
      presentationStyle="fullScreen"
      onRequestClose={onDismiss}
    >
      <PaywallView
        visible={visible}
        trigger={trigger}
        headline="Unlock your full day"
        subcopy="Morning is always free. Open the afternoon and evening windows with a one-time purchase."
        features={['Afternoon window, unlocked', 'Evening window, unlocked', 'Pay once, yours to keep']}
        onDismiss={onDismiss}
      />
    </Modal>
  );
}
