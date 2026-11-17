import packageInfo from '../../package.json';

export const APP_NAME = 'OG';
export const APP_VERSION: string = packageInfo.version;

export const REPO_OWNER = 'alpha-1-design';
export const REPO_NAME = 'og-app';
export const REPO_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}`;
export const RELEASES_URL = `${REPO_URL}/releases`;
export const LATEST_RELEASE_API = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`;

export const ANDROID_PACKAGE_ID = 'com.og.library';
export const FDROID_URL = `https://f-droid.org/packages/${ANDROID_PACKAGE_ID}/`;
