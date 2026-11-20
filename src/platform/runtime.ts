import type { AlarmApi, BiometricsApi, CryptoApi, DatabaseApi, DiagnosticsApi, FileSystemApi, NotificationsApi, PrivacyApi } from './index';
import {
  CapacitorAlarm,
  CapacitorBiometrics,
  CapacitorCrypto,
  CapacitorDatabase,
  CapacitorDiagnostics,
  CapacitorFileSystem,
  CapacitorNotifications,
  CapacitorPrivacy,
} from './capacitor';
import { TauriAlarm, TauriBiometrics, TauriCrypto, TauriDatabase, TauriDiagnostics, TauriFileSystem, TauriNotifications, TauriPrivacy } from './tauri';
import { WebAlarm, WebBiometrics, WebCryptoApi, WebDatabase, WebDiagnostics, WebFileSystem, WebNotifications, WebPrivacy } from './web';

export type PlatformKind = 'web' | 'capacitor' | 'tauri';

export interface PlatformAdapter {
  kind: PlatformKind;
  filesystem: FileSystemApi;
  database: DatabaseApi;
  crypto: CryptoApi;
  biometrics: BiometricsApi;
  notifications: NotificationsApi;
  alarm: AlarmApi;
  privacy: PrivacyApi;
  diagnostics: DiagnosticsApi;
}

interface CapacitorGlobal {
  Capacitor?: { isNativePlatform?: () => boolean };
}

interface TauriGlobal {
  __TAURI_INTERNALS__?: unknown;
  __TAURI__?: unknown;
}

export function detectPlatform(): PlatformKind {
  const globals = window as Window & CapacitorGlobal & TauriGlobal;
  if (globals.Capacitor?.isNativePlatform?.()) return 'capacitor';
  // NOTE: every Tauri adapter in src/platform/tauri/ is currently a throwing
  // stub. Detecting 'tauri' here would crash the app at first DB/crypto call.
  // Until those adapters are implemented, run Tauri WebViews on the web
  // adapters (IndexedDB + WebCrypto), which work inside a Tauri WebView.
  // if (globals.__TAURI_INTERNALS__ || globals.__TAURI__) return 'tauri';
  void globals;
  return 'web';
}

const adapters: Record<PlatformKind, PlatformAdapter> = {
  web: {
    kind: 'web',
    filesystem: new WebFileSystem(),
    database: new WebDatabase(),
    crypto: new WebCryptoApi(),
    biometrics: new WebBiometrics(),
    notifications: new WebNotifications(),
    alarm: new WebAlarm(),
    privacy: new WebPrivacy(),
    diagnostics: new WebDiagnostics(),
  },
  capacitor: {
    kind: 'capacitor',
    filesystem: new CapacitorFileSystem(),
    database: new CapacitorDatabase(),
    crypto: new CapacitorCrypto(),
    biometrics: new CapacitorBiometrics(),
    notifications: new CapacitorNotifications(),
    alarm: new CapacitorAlarm(),
    privacy: new CapacitorPrivacy(),
    diagnostics: new CapacitorDiagnostics(),
  },
  tauri: {
    kind: 'tauri',
    filesystem: new TauriFileSystem(),
    database: new TauriDatabase(),
    crypto: new TauriCrypto(),
    biometrics: new TauriBiometrics(),
    notifications: new TauriNotifications(),
    alarm: new TauriAlarm(),
    privacy: new TauriPrivacy(),
    diagnostics: new TauriDiagnostics(),
  },
};

let current: PlatformAdapter | null = null;

export function getPlatform(): PlatformAdapter {
  const adapter = current ?? adapters[detectPlatform()];
  current = adapter;
  return adapter;
}