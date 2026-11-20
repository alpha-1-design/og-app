import { APP_VERSION } from '../../config/appInfo';
import type { DeviceInfo, DiagnosticsApi, ReportEmailOptions } from '../index';

function describeUserAgent(): DeviceInfo {
  const known = typeof navigator !== 'undefined' && navigator !== null;
  return {
    manufacturer: '',
    model: known ? navigator.platform || 'browser' : 'unknown',
    brand: '',
    osRelease: known ? navigator.userAgent.slice(0, 180) : '',
    sdkInt: 0,
    appVersion: APP_VERSION,
    versionCode: 0,
    installer: '',
  };
}

export class WebDiagnostics implements DiagnosticsApi {
  async getDeviceInfo(): Promise<DeviceInfo> {
    return describeUserAgent();
  }

  async composeReportEmail(options: ReportEmailOptions): Promise<{ started: boolean }> {
    // No attachment plumbing on web: download the report and open a prefilled mail.
    const blob = new Blob([options.content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = options.fileName;
    link.click();
    URL.revokeObjectURL(url);
    const params = new URLSearchParams({ subject: options.subject, body: options.body });
    window.open(`mailto:${options.recipient}?${params.toString()}`, '_self');
    return { started: true };
  }

  async readNativeCrashes(): Promise<{ reports: string[] }> {
    // Native crash files only exist on the Android shell.
    return { reports: [] };
  }

  async clearNativeCrashes(): Promise<void> {
    // Nothing to clear outside Android.
  }
}
