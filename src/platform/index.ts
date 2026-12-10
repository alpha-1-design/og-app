export interface FileSystemApi {
  readFile(key: string): Promise<Uint8Array>;
  writeFile(key: string, data: Uint8Array): Promise<void>;
  deleteFile(key: string): Promise<void>;
  stat(key: string): Promise<{ size: number; modifiedAt: number }>;
  /** Reads a device URI (content:// on Android) or http(s)/blob URL into bytes. */
  readUriBytes(uri: string): Promise<Uint8Array>;
}

export interface DatabaseApi {
  get<T>(store: string, id: string): Promise<T | undefined>;
  put<T>(store: string, value: T): Promise<void>;
  /** Writes many records in one transaction; scanning thousands of photos depends on it. */
  putMany?<T>(store: string, values: T[]): Promise<void>;
  remove(store: string, id: string): Promise<void>;
  all<T>(store: string): Promise<T[]>;
}

export interface CryptoApi {
  deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey>;
  encrypt(key: CryptoKey, data: Uint8Array): Promise<Uint8Array>;
  decrypt(key: CryptoKey, data: Uint8Array): Promise<Uint8Array>;
  randomBytes(length: number): Uint8Array;
}

export interface BiometricsApi {
  isAvailable(): Promise<boolean>;
  authenticate(reason: string): Promise<boolean>;
}

export interface NotificationReminder {
  id: string;
  title: string;
  body?: string;
  at: Date;
  soundUri?: string;
}

export interface AlarmApi {
  start(options: { uri?: string; title: string }): Promise<void>;
  stop(): Promise<void>;
  isSounding?(): Promise<boolean>;
  schedule(options: { id: string; at: Date; uri?: string; title: string }): Promise<void>;
  cancelSchedule(id: string): Promise<void>;
  /**
   * Snapshots the chosen audio (optionally a portion) into app-private
   * storage and returns the stable URI the alarm should play. The original
   * content:// grant can expire; the snapshot cannot.
   */
  prepareSound?(options: {
    id: string;
    uri: string;
    startMs?: number;
    endMs?: number;
  }): Promise<{ uri: string; durationMs: number }>;
  /** Deletes the snapshot when the note switches back to the default tone or None. */
  clearSound?(id: string): Promise<void>;
}

export interface ExposureWarnings {
  adbEnabled: boolean;
  debuggable: boolean;
  overlaysGranted: boolean;
  accessibilityServices: string[];
}

export interface PrivacyApi {
  /** Blocks screenshots, screen recording and the recents preview (Android FLAG_SECURE). */
  setSecure(enabled: boolean): Promise<void>;
  isSecure?(): Promise<boolean>;
  /** Device-level exposure signals OG can honestly observe without special access. */
  getExposureWarnings?(): Promise<ExposureWarnings>;
  /** Permissions declared by this app, straight from the package manager. */
  listDeclaredPermissions?(): Promise<string[]>;
  /** Opens Android settings so a limited or denied choice can be changed later. */
  openPermissionSettings?(target: 'app' | 'allFiles'): Promise<void>;
}

export interface NotificationsApi {
  requestPermission(): Promise<boolean>;
  schedule(reminder: NotificationReminder): Promise<void>;
  cancel(id: string): Promise<void>;
  pending(): Promise<Array<{ id: string; at: Date }>>;
  onAction(listener: (action: { id: string; actionId: string }) => void): () => void;
  /** When true, scheduled notifications hide their content on the lock screen. */
  setLockScreenPrivate?(enabled: boolean): Promise<void>;
}

export interface DeviceInfo {
  manufacturer: string;
  model: string;
  brand: string;
  osRelease: string;
  sdkInt?: number;
  appVersion: string;
  versionCode?: number;
  installer?: string;
}

export interface ReportEmailOptions {
  recipient: string;
  subject: string;
  body: string;
  fileName: string;
  content: string;
}

export interface DiagnosticsApi {
  /** Native device/app facts for the issue report. Web builds answer from the user agent. */
  getDeviceInfo?(): Promise<DeviceInfo>;
  /** Opens the user's email app with the report attached; false when nothing started. */
  composeReportEmail?(options: ReportEmailOptions): Promise<{ started: boolean }>;
  /** Native (Java) crash files stored on the device, oldest first. */
  readNativeCrashes?(): Promise<{ reports: string[] }>;
  /** Deletes stored native crash files; called after a report was emailed. */
  clearNativeCrashes?(): Promise<void>;
}
