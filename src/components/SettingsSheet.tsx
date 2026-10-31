import { Modal } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SettingsView } from './SettingsView';
import { getModalAnimationType, useReducedMotion } from '../hooks/useReducedMotion';

interface SettingsSheetProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * Settings in single-page mode (no tab bar). It used to be a state switch that replaced
 * Today, which left iOS with no dismiss gesture: the only way back was the on-screen
 * chevron. As a page sheet over Today the platform supplies the gesture, and both it and
 * Android's Back arrive through `onRequestClose`. `allowSwipeDismissal` is what lets the
 * sheet move at all: without it React Native pins the sheet (`isModalInPresentation`).
 *
 * The sheet is its own window, so Settings reads insets from a provider measured for it
 * rather than inheriting the screen's (whose top inset would pad for a status bar the
 * sheet sits below). In tab mode Settings stays a sibling screen and this is not used.
 */
export function SettingsSheet({ visible, onClose }: SettingsSheetProps) {
  const reducedMotion = useReducedMotion();
  return (
    <Modal
      visible={visible}
      animationType={getModalAnimationType(reducedMotion)}
      presentationStyle="pageSheet"
      allowSwipeDismissal
      onRequestClose={onClose}
    >
      <SafeAreaProvider>
        <SettingsView onBack={onClose} />
      </SafeAreaProvider>
    </Modal>
  );
}
