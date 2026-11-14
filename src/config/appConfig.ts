import rawConfig from '../../config.json';

export interface AppConfig {
  app: { name: string };
  ui: { defaultTheme: string; accentDefault: string; reduceMotionDefault: boolean };
  auth: { autoLockMinutes: number; biometricEnabled: boolean };
}

export const appConfig = rawConfig as AppConfig;
