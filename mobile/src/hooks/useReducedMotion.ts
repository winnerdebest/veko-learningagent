import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * Honors the OS-level Reduce Motion accessibility setting on both iOS and Android.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduced(Boolean(enabled));
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      if (active) setReduced(Boolean(enabled));
    });

    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  return reduced;
}
