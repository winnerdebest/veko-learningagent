import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * Tracks whether VoiceOver (iOS) or TalkBack (Android) is active.
 * Used in onboarding to disable auto-advance and keep explicit Continue controls visible.
 */
export function useScreenReader(): boolean {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isScreenReaderEnabled()
      .then((val) => {
        if (mounted) setEnabled(Boolean(val));
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', (val) => {
      setEnabled(Boolean(val));
    });

    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  return enabled;
}
