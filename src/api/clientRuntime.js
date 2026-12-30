const normalizeText = (value) => String(value || '').trim();
const AUTH_TRANSPORT_VERSION = '2';

const isElectronRuntime = () => {
  if (normalizeText(process.env.VUE_APP_ELECTRON_RUNTIME) === '1') {
    return true;
  }
  if (typeof window !== 'undefined' && window.electronAPI) {
    return true;
  }
  return typeof navigator !== 'undefined' && /electron/i.test(navigator.userAgent || '');
};

export const getClientRuntime = () => {
  const navigatorPlatform = typeof navigator === 'undefined' ? '' : normalizeText(navigator.platform);
  const userAgent = typeof navigator === 'undefined' ? '' : normalizeText(navigator.userAgent);
  let platform = 'WEB';
  if (isElectronRuntime()) {
    platform = /^win/i.test(navigatorPlatform) || /windows/i.test(userAgent) ? 'WINDOWS' : 'DESKTOP';
  }
  return {
    platform,
    version: normalizeText(process.env.VUE_APP_CLIENT_VERSION),
    buildId: normalizeText(process.env.VUE_APP_CLIENT_BUILD_ID),
    protocolVersion: normalizeText(process.env.VUE_APP_CLIENT_PROTOCOL_VERSION)
  };
};

export const applyClientRuntimeHeaders = (headers = {}) => {
  const runtime = getClientRuntime();
  headers['X-Auth-Transport-Version'] = AUTH_TRANSPORT_VERSION;
  if (runtime.platform) {
    headers['X-Client-Platform'] = runtime.platform;
  }
  if (runtime.version) {
    headers['X-Client-Version'] = runtime.version;
  }
  if (runtime.buildId) {
    headers['X-Client-Build-Id'] = runtime.buildId;
  }
  if (runtime.protocolVersion) {
    headers['X-Client-Protocol-Version'] = runtime.protocolVersion;
  }
  return headers;
};

export const getVersionCheckParams = () => {
  const runtime = getClientRuntime();
  return {
    platform: runtime.platform,
    versionName: runtime.version,
    buildId: runtime.buildId
  };
};
