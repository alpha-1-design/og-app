import { registerPlugin } from '@capacitor/core';
import type { DeviceInfo, DiagnosticsApi, ReportEmailOptions } from '../index';

interface NativeDiagnosticsPlugin {
  getDeviceInfo(): Promise<DeviceInfo>;
  composeReportEmail(options: ReportEmailOptions): Promise<{ started?: boolean }>;
  readNativeCrashes(): Promise<{ reports?: string[] }>;
  clearNativeCrashes(): Promise<void>;
}

const nativeDiagnostics = registerPlugin<NativeDiagnosticsPlugin>('Diagnostics');

const BLANK_INFO: DeviceInfo = {
  manufacturer: '',
  model: '',
  brand: '',
  osRelease: '',
  sdkInt: 0,
  appVersion: '',
  versionCode: 0,
  installer: '',
};

export class CapacitorDiagnostics implements DiagnosticsApi {
  async getDeviceInfo(): Promise<DeviceInfo> {
    try {
      const info = await nativeDiagnostics.getDeviceInfo();
      return {
        manufacturer: String(info.manufacturer ?? ''),
        model: String(info.model ?? ''),
        brand: String(info.brand ?? ''),
        osRelease: String(info.osRelease ?? ''),
        sdkInt: Number(info.sdkInt ?? 0),
        appVersion: String(info.appVersion ?? ''),
        versionCode: Number(info.versionCode ?? 0),
        installer: String(info.installer ?? ''),
      };
    } catch {
      return BLANK_INFO;
    }
  }

  async composeReportEmail(options: ReportEmailOptions): Promise<{ started: boolean }> {
    try {
      const result = await nativeDiagnostics.composeReportEmail(options);
      return { started: result?.started !== false };
    } catch {
      return { started: false };
    }
  }

  async readNativeCrashes(): Promise<{ reports: string[] }> {
    try {
      const result = await nativeDiagnostics.readNativeCrashes();
      const reports = result?.reports;
      return { reports: Array.isArray(reports) ? reports.map((report) => String(report)) : [] };
    } catch {
      return { reports: [] };
    }
  }

  async clearNativeCrashes(): Promise<void> {
    try {
      await nativeDiagnostics.clearNativeCrashes();
    } catch {
      // Best effort: stale crash files are pruned by the handler anyway.
    }
  }
}
