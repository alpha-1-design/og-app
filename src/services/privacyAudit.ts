import type { ExposureWarnings } from '../platform';

export interface PermissionInfo {
  name: string;
  label: string;
  reason: string;
}

const PERMISSION_LABELS: Record<string, { label: string; reason: string }> = {
  'android.permission.POST_NOTIFICATIONS': { label: 'Notifications', reason: 'Reminder and alarm alerts you schedule inside OG.' },
  'android.permission.SCHEDULE_EXACT_ALARM': { label: 'Exact alarms', reason: 'Fires reminders at the exact minute you set.' },
  'android.permission.USE_FULL_SCREEN_INTENT': { label: 'Full-screen alerts', reason: 'Shows the alarm screen over the lock screen when it rings.' },
  'android.permission.RECEIVE_BOOT_COMPLETED': { label: 'Restart after reboot', reason: 'Restores scheduled reminders after the device reboots.' },
  'android.permission.READ_EXTERNAL_STORAGE': { label: 'Read media', reason: 'Reads photos, music and videos you choose to show in OG.' },
  'android.permission.WRITE_EXTERNAL_STORAGE': { label: 'Write media', reason: 'Exports items you explicitly share or save.' },
  'android.permission.WAKE_LOCK': { label: 'Keep CPU awake', reason: 'Lets the volume-boost alarm keep ringing and vibrating.' },
  'android.permission.VIBRATE': { label: 'Vibrate', reason: 'Haptic feedback for key presses and alarms.' },
  'android.permission.INTERNET': { label: 'Internet', reason: 'Only used for optional, explicit network features; nothing is uploaded automatically.' },
};

/** Curated, honest inventory of every network-capable path in the codebase. */
export const NETWORK_PATHS: WarningEntry[] = [
  { level: 'info', text: 'No telemetry, analytics, ads or crash reporting exist anywhere in OG.' },
  { level: 'info', text: 'Update checks are opt-in: tapping Check for updates reads the public GitHub release feed. No library, note or device data is sent.' },
  { level: 'info', text: 'F-Droid installs are sent to F-Droid, because F-Droid signs its own builds. OG never offers a GitHub APK as an in-place update.' },
  { level: 'info', text: 'PDF rendering, lyrics, artwork fallbacks and all assets are bundled or read from local storage.' },
  { level: 'info', text: 'Online enrichment (e.g. community lyrics lookup) is planned strictly as an opt-in feature; no such request exists in the current build.' },
];

export function describePermission(name: string): PermissionInfo {
  const known = PERMISSION_LABELS[name];
  return {
    name,
    label: known?.label ?? name.split('.').pop() ?? name,
    reason: known?.reason ?? 'Declared by a component OG uses. No other use.',
  };
}

export interface WarningEntry {
  level: 'caution' | 'info';
  text: string;
}

/** Honest, non-alarmist interpretation of what OG can observe on this device. */
export function buildExposureWarnings(warnings: ExposureWarnings): WarningEntry[] {
  const entries: WarningEntry[] = [];
  if (warnings.adbEnabled) {
    entries.push({ level: 'caution', text: 'USB debugging is enabled. A connected computer with this port can read app data while the device is unlocked.' });
  }
  if (warnings.debuggable) {
    entries.push({ level: 'caution', text: 'This build is debuggable, which widens what an attached debugger can inspect.' });
  }
  if (warnings.accessibilityServices.length > 0) {
    entries.push({
      level: 'caution',
      text: `${warnings.accessibilityServices.length} accessibility service(s) are enabled: ${warnings.accessibilityServices.join(', ')}. Services with these rights can observe screen content.`,
    });
  }
  if (warnings.overlaysGranted) {
    entries.push({ level: 'info', text: 'OG is allowed to draw overlays. This permission is not currently requested; shown for completeness.' });
  }
  if (entries.length === 0) {
    entries.push({ level: 'info', text: 'No exposure signals detected from what OG can honestly observe.' });
  }
  return entries;
}