/** Control mode: bright and on while the screen is visible and the app is in the foreground. */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { enterControlMode, leaveControlMode } from '../infra/control-mode';

export function useControlMode(): void {
  useEffect(() => {
    void enterControlMode();
    const sub = AppState.addEventListener('change', (s) => {
      void (s === 'active' ? enterControlMode() : leaveControlMode());
    });
    return () => {
      sub.remove();
      void leaveControlMode();
    };
  }, []);
}
