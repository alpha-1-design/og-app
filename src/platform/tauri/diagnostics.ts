import type { DeviceInfo, DiagnosticsApi } from '../index';

export class TauriDiagnostics implements DiagnosticsApi {
  async getDeviceInfo(): Promise<DeviceInfo> {
    throw new Error('Tauri diagnostics are not implemented yet.');
  }

  async composeReportEmail(): Promise<{ started: boolean }> {
    throw new Error('Tauri diagnostics are not implemented yet.');
  }

  async readNativeCrashes(): Promise<{ reports: string[] }> {
    throw new Error('Tauri diagnostics are not implemented yet.');
  }

  async clearNativeCrashes(): Promise<void> {
    throw new Error('Tauri diagnostics are not implemented yet.');
  }
}
