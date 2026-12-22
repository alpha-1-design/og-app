import packageInfo from '../../package.json';

export const APP_NAME = 'OG';
export const APP_VERSION: string = packageInfo.version;

export const REPO_OWNER = 'alpha-1-design';
export const REPO_NAME = 'og-app';
export const REPO_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}`;
export const RELEASES_URL = `${REPO_URL}/releases`;
// OG publishes every beta as a GitHub prerelease. `releases/latest` skips
// prereleases and returns 404 when there is no stable release, so read the
// release list and pick the newest entry that is not a draft.
export const LATEST_RELEASES_API = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases?per_page=20`;

export const ANDROID_PACKAGE_ID = 'com.og.library';
