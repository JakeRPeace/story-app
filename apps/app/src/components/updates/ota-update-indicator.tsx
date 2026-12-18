import { reportClientFailure } from '@/data/client-failure-reporting';
import * as Updates from 'expo-updates';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FontFamily, Palette, Radii, Shadows, SpacingScale } from '@/constants/theme';
import { isHostedPreviewEnabled } from '@/data/hosted-preview';

const AUTO_CHECK_INTERVAL_MS = 60_000;
const AUTO_RELOAD_DELAY_MS = 650;
const FEEDBACK_DISMISS_MS = 3_000;

export type OtaBannerState = {
  tone: 'info' | 'ready' | 'error';
  message: string;
  showSpinner: boolean;
  showReloadButton: boolean;
};

export function formatPreviewBuildLabel(currentlyRunning: {
  channel?: string | null;
  updateId?: string | null;
  isEmbeddedLaunch: boolean;
}): string {
  const channelLabel = currentlyRunning.channel === 'testflight'
    ? 'TestFlight'
    : currentlyRunning.channel === 'preview'
      ? 'Preview'
      : 'Preview';
  if (!currentlyRunning.isEmbeddedLaunch && currentlyRunning.updateId) {
    return `${channelLabel} · OTA ${currentlyRunning.updateId.slice(-7)}`;
  }
  return `${channelLabel} · Built-in`;
}

export function resolveOtaBannerState(input: {
  isChecking: boolean;
  isDownloading: boolean;
  isUpdatePending: boolean;
  isRestarting: boolean;
  downloadProgress?: number;
  manualCheckActive: boolean;
  reloadQueued: boolean;
  reloadFailed: boolean;
  manualFeedback: { tone: 'info' | 'error'; message: string } | null;
}): OtaBannerState | null {
  if (input.isRestarting || ((input.isUpdatePending || input.reloadQueued) && !input.reloadFailed)) {
    return {
      tone: 'ready',
      message: 'Update ready — reloading…',
      showSpinner: true,
      showReloadButton: false,
    };
  }
  if (input.reloadFailed && (input.isUpdatePending || input.reloadQueued)) {
    return {
      tone: 'ready',
      message: 'Update ready to apply',
      showSpinner: false,
      showReloadButton: true,
    };
  }
  if (input.isDownloading) {
    const pct = typeof input.downloadProgress === 'number' && input.downloadProgress > 0 && input.downloadProgress < 1
      ? ` ${Math.round(input.downloadProgress * 100)}%`
      : '';
    return {
      tone: 'info',
      message: `Downloading update…${pct}`,
      showSpinner: true,
      showReloadButton: false,
    };
  }
  if (input.manualCheckActive && input.isChecking) {
    return {
      tone: 'info',
      message: 'Checking for update…',
      showSpinner: true,
      showReloadButton: false,
    };
  }
  if (input.manualFeedback) {
    return {
      tone: input.manualFeedback.tone,
      message: input.manualFeedback.message,
      showSpinner: false,
      showReloadButton: false,
    };
  }
  return null;
}

function ActiveOtaUpdateIndicator() {
  const insets = useSafeAreaInsets();
  const {
    currentlyRunning,
    isChecking,
    isDownloading,
    isUpdatePending,
    isRestarting,
    downloadProgress,
  } = Updates.useUpdates();
  const [manualCheckActive, setManualCheckActive] = useState(false);
  const [reloadQueued, setReloadQueued] = useState(false);
  const [reloadFailed, setReloadFailed] = useState(false);
  const [manualFeedback, setManualFeedback] = useState<{ tone: 'info' | 'error'; message: string } | null>(null);

  const inFlightRef = useRef(false);
  const lastCheckAtRef = useRef(0);
  const reloadTriggeredRef = useRef(false);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showTransientFeedback = useCallback((tone: 'info' | 'error', message: string) => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    setManualFeedback({ tone, message });
    feedbackTimerRef.current = setTimeout(() => {
      setManualFeedback(null);
      feedbackTimerRef.current = null;
    }, FEEDBACK_DISMISS_MS);
  }, []);

  useEffect(() => () => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
  }, []);

  const triggerReload = useCallback(async () => {
    setReloadFailed(false);
    setReloadQueued(true);
    try {
      await Updates.reloadAsync({
        reloadScreenOptions: {
          backgroundColor: Palette.parchment,
          spinner: {
            enabled: true,
            color: Palette.moss,
            size: 'medium',
          },
        },
      });
    } catch (error) {
      reportClientFailure({ source: 'other', phase: 'reloadUpdate', error });
      setReloadFailed(true);
    }
  }, []);

  const checkAndFetchUpdate = useCallback(async (manual: boolean) => {
    if (inFlightRef.current) return;
    const now = Date.now();
    if (!manual && now - lastCheckAtRef.current < AUTO_CHECK_INTERVAL_MS) return;

    inFlightRef.current = true;
    lastCheckAtRef.current = now;
    if (manual) {
      setManualCheckActive(true);
      setManualFeedback(null);
    }

    try {
      const check = await Updates.checkForUpdateAsync();
      if (check.isAvailable) {
        const fetched = await Updates.fetchUpdateAsync();
        if (fetched.isNew) {
          setReloadQueued(true);
        } else if (manual) {
          showTransientFeedback('info', 'Already up to date');
        }
      } else if (manual) {
        showTransientFeedback('info', 'Already up to date');
      }
    } catch (error) {
      if (manual) {
        reportClientFailure({ source: 'other', phase: 'checkForUpdate', error });
        showTransientFeedback('error', 'Couldn’t check for updates');
      }
    } finally {
      inFlightRef.current = false;
      if (manual) setManualCheckActive(false);
    }
  }, [showTransientFeedback]);

  // Check after first paint and whenever returning to foreground.
  useEffect(() => {
    const initialTimer = setTimeout(() => {
      void checkAndFetchUpdate(false);
    }, 0);
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void checkAndFetchUpdate(false);
      }
    });
    return () => {
      clearTimeout(initialTimer);
      subscription.remove();
    };
  }, [checkAndFetchUpdate]);

  // Auto-reload cleanly once an update finishes downloading.
  useEffect(() => {
    if (!(isUpdatePending || reloadQueued) || reloadTriggeredRef.current) return;
    reloadTriggeredRef.current = true;
    const timer = setTimeout(() => {
      void triggerReload();
    }, AUTO_RELOAD_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isUpdatePending, reloadQueued, triggerReload]);

  const banner = resolveOtaBannerState({
    isChecking,
    isDownloading,
    isUpdatePending,
    isRestarting,
    downloadProgress,
    manualCheckActive,
    reloadQueued,
    reloadFailed,
    manualFeedback,
  });

  const showPreviewBadge = isHostedPreviewEnabled();
  const previewLabel = showPreviewBadge ? formatPreviewBuildLabel(currentlyRunning) : null;

  if (!banner && !previewLabel) return null;

  return (
    <View pointerEvents="box-none" style={styles.overlay}>
      {banner ? (
        <View
          testID="ota-update-banner"
          accessibilityLiveRegion="polite"
          style={[
            styles.banner,
            { marginTop: Math.max(insets.top, SpacingScale.sm) + SpacingScale.xs },
            banner.tone === 'ready' && styles.bannerReady,
            banner.tone === 'error' && styles.bannerError,
          ]}>
          {banner.showSpinner ? (
            <ActivityIndicator
              size="small"
              color={banner.tone === 'ready' ? Palette.meadowInk : Palette.moss}
            />
          ) : null}
          <Text
            style={[
              styles.bannerText,
              banner.tone === 'ready' && styles.bannerTextReady,
              banner.tone === 'error' && styles.bannerTextError,
            ]}>
            {banner.message}
          </Text>
          {banner.showReloadButton ? (
            <Pressable
              testID="ota-update-reload-button"
              accessibilityRole="button"
              accessibilityLabel="Reload Now"
              hitSlop={8}
              onPress={() => void triggerReload()}
              style={styles.reloadButton}>
              <Text style={styles.reloadButtonLabel}>Reload Now</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {previewLabel ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.badgeWrap,
            { bottom: Math.max(insets.bottom, SpacingScale.sm) + SpacingScale.xs },
          ]}>
          <Pressable
            testID="ota-preview-badge"
            accessibilityRole="button"
            accessibilityLabel={`${previewLabel}. Tap to check for updates.`}
            hitSlop={10}
            onPress={() => void checkAndFetchUpdate(true)}
            style={({ pressed }) => [styles.badge, pressed && styles.badgePressed]}>
            <Text style={styles.badgeText}>{previewLabel}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Native-only EAS Update listener and subtle TestFlight preview build badge.
 * Automatically downloads and reloads fresh OTA updates with a visible status banner.
 */
export function OtaUpdateIndicator() {
  if (Platform.OS === 'web' || !Updates.isEnabled) return null;
  return <ActiveOtaUpdateIndicator />;
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 100,
    alignItems: 'center',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SpacingScale.sm,
    paddingHorizontal: SpacingScale.md + 2,
    paddingVertical: SpacingScale.sm + 2,
    borderRadius: Radii.pill,
    backgroundColor: Palette.card,
    borderWidth: 1,
    borderColor: Palette.bevelEdge,
    maxWidth: '90%',
    ...Shadows.card,
  },
  bannerReady: {
    backgroundColor: Palette.meadowTint,
    borderColor: Palette.sage,
  },
  bannerError: {
    backgroundColor: Palette.errorTint,
    borderColor: Palette.errorRule,
  },
  bannerText: {
    fontFamily: FontFamily.bodySemiBold,
    fontSize: 13.5,
    lineHeight: 18,
    color: Palette.inkStrong,
  },
  bannerTextReady: {
    color: Palette.meadowInk,
  },
  bannerTextError: {
    color: Palette.errorInk,
  },
  reloadButton: {
    paddingHorizontal: SpacingScale.md,
    paddingVertical: SpacingScale.xs + 2,
    borderRadius: Radii.pill,
    backgroundColor: Palette.moss,
  },
  reloadButtonLabel: {
    fontFamily: FontFamily.bodySemiBold,
    fontSize: 12.5,
    color: Palette.card,
  },
  badgeWrap: {
    position: 'absolute',
    right: SpacingScale.md,
  },
  badge: {
    paddingHorizontal: SpacingScale.md,
    paddingVertical: SpacingScale.xs + 2,
    borderRadius: Radii.pill,
    backgroundColor: Palette.card,
    borderWidth: 1,
    borderColor: Palette.bevelEdge,
    ...Shadows.vellumButton,
  },
  badgePressed: {
    opacity: 0.72,
  },
  badgeText: {
    fontFamily: FontFamily.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: Palette.ink,
  },
});
