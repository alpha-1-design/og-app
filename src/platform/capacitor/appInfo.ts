import { registerPlugin } from '@capacitor/core';

interface NativeAppInfoPlugin {
  getInstallInfo(): Promise<{ installer?: string; version?: string; versionCode?: number }>;
}

const nativeAppInfo = registerPlugin<NativeAppInfoPlugin>('AppInfo');

/** Best-effort install metadata; web builds and old Android shells fall back to blank fields. */
export async function getNativeInstallInfo(): Promise<{
  installer: string;
  version: string;
  versionCode: number;
}> {
  try {
    const result = await nativeAppInfo.getInstallInfo();
    return {
      installer: typeof result.installer === 'string' ? result.installer : '',
      version: typeof result.version === 'string' ? result.version : '',
      versionCode: Number(result.versionCode ?? 0),
    };
  } catch {
    return { installer: '', version: '', versionCode: 0 };
  }
}
