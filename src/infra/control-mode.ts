import * as Brightness from 'expo-brightness';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Platform } from 'react-native';

const TAG = 'control-mode';
let previous: number | null = null;
/** Last requested state; all native calls run one after another in a chain. */
let wanted = false;
let applied = false;
let chain: Promise<void> = Promise.resolve();

async function apply(): Promise<void> {
  if (wanted === applied) return;
  if (wanted) {
    if (Platform.OS === 'ios' && previous === null) previous = await Brightness.getBrightnessAsync();
    await Brightness.setBrightnessAsync(1);
    await activateKeepAwakeAsync(TAG);
  } else {
    await deactivateKeepAwake(TAG);
    if (Platform.OS === 'android') {
      await Brightness.restoreSystemBrightnessAsync();
    } else if (previous !== null) {
      await Brightness.setBrightnessAsync(previous);
      previous = null;
    }
  }
  applied = !applied;
  // If the requested state changed in the meantime, follow up right away.
  return apply();
}

function request(on: boolean): Promise<void> {
  wanted = on;
  chain = chain.then(apply, apply);
  return chain;
}

/** App window brightness to maximum, screen stays on. */
export const enterControlMode = (): Promise<void> => request(true);

/** Back to system brightness (Android) or the previous value (iOS); screen may turn off again. */
export const leaveControlMode = (): Promise<void> => request(false);
