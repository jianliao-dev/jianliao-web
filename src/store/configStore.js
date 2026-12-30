import { defineStore } from 'pinia';
import { isDesktopBrowser } from '../utils/desktopExperience.mjs';
import http from '../api/httpRequest.js';
import {
  getRuntimeApiBaseUrls,
  getRuntimeApiRouteMode,
  getRuntimeWsRouteMode,
  getRuntimeWsUrls,
  syncRuntimeEndpointScope,
} from '../api/runtimeEndpoint';
import { getClientIdentity, getClientIdentityParams } from '../api/clientIdentity';

function parseBoolish(value, defaultValue = false) {
  if (typeof value === 'undefined' || value === null || value === '') {
    return defaultValue;
  }
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    return value !== 0;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['false', '0', 'off', 'no', 'n'].includes(normalized)) {
      return false;
    }
    if (['true', '1', 'on', 'yes', 'y'].includes(normalized)) {
      return true;
    }
  }
  return Boolean(value);
}

let configLoadSeq = 0;
let endpointRefreshListenerInstalled = false;

export const getConfigScopeKey = () => {
  const companyCode = (localStorage.getItem('companyCode') || '').trim();
  const scopeActive = localStorage.getItem('companyScopeActive') === '1'
    || sessionStorage.getItem('saasGatePassed') === '1'
    || !!sessionStorage.getItem('accessToken');
  const tokenFlag = sessionStorage.getItem('accessToken') ? 'login' : 'guest';
  return `${tokenFlag}|${scopeActive ? companyCode : ''}`;
};

// 只交接本次导航刚刚取得的配置，企业或登录状态变化后必须重新加载。
const preparedLogin = new WeakMap();

function getConfigValue(config, ...keys) {
  if (!config || typeof config !== 'object') {
    return undefined;
  }
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(config, key) && typeof config[key] !== 'undefined') {
      return config[key];
    }
  }
  return undefined;
}

export default defineStore('configStore', {
  state: () => ({
    appInit: false,
    electronMode: false,
    fullScreen: false,
    showDiscover: true,
    discoverUrl: '',
    discoverRecommendTitle: '',
    discoverRecommendTag: '',
    supportCenterTitle: '',
    supportCenterUrl: '',
    appInReview: false,
    registration: {
      mode: []
    },
      features: {
        vipControlEnabled: true,
        showVoiceCall: true,
        showVideoCall: true,
        voiceCallVipRequired: false,
        videoCallVipRequired: false,
        showMessageRecall: true,
        showCreateGroup: true,
        curfewEnabled: false,
        loginEnabled: true,
        allowFriendAdd: true,
        messageTextMaxLength: 2048,
        messageTextMaxLengthLimit: 16000,
      webFileUploadMaxMb: 20,
      webImageUploadMaxMb: 20,
      webVideoUploadMaxMb: 50,
      webDeviceFingerprintEnabled: false,
      loginLocationVerificationEnabled: false,
      loginLocationTimeoutMs: 8000,
      webRtcLanProbeEnabled: false,
      webRtcLanProbeTimeoutMs: 1500,
        showVipBadge: true,
        showOnlineIcon: true,
        phoneRegisterSmsVerifyEnabled: true,
        inviteCodeRequired: true,
        showGroupCall: true,
        groupMemberMaxCount: -1,
        deviceLockEnabled: false,
        deviceLockMaxCount: 1,
        deviceLockNewDeviceAction: 'record',
        ipWhitelistEnabled: false
      },
    webrtc: {},
    policy: {
      protocolUrl: '',
      privacyUrl: ''
    },
    clientCode: getClientIdentity().clientCode,
    clientName: getClientIdentity().clientName,
    uniAppId: getClientIdentity().uniAppId,
    packageName: getClientIdentity().packageName,
    clientConfigMatched: false,
    clientRuntimeStatus: 'ACTIVE',
    clientFreezeMessage: '',
    clientFreezeScope: '',
    fixedCompanyCode: '',
    serverFixedCompanyCode: '',
    saasMode: false,
    saasCompanyCodeRequired: true,
    saasDefaultCompanyCode: '',
    configScope: 'platform',
    configEnterpriseId: 0,
    configEnterpriseCode: '',
    hasEnterpriseOverride: false,
    apiBaseUrls: getRuntimeApiBaseUrls(),
    apiRouteMode: getRuntimeApiRouteMode(),
    wsUrls: getRuntimeWsUrls(),
    wsRouteMode: getRuntimeWsRouteMode(),
    configLoadingPromise: null,
    configLoadedAt: 0,
    configLoadFailed: false,
    testBuild: {
      enabled: false,
      serverId: ''
    }
  }),
  getters: {
    desktopMode: state => state.electronMode || isDesktopBrowser(typeof navigator === 'undefined' ? null : navigator)
  },
  actions: {
    setConfig(config) {
      this.configLoadFailed = false;
      this.webrtc = config.webrtc;
      this.registration = config.registration;
      this.appInReview = config && typeof config.appInReview !== 'undefined'
        ? parseBoolish(config.appInReview, false)
        : false;
      const features = (config && config.features) ? config.features : {};
      const configuredTextHardLimit = Number(features.messageTextMaxLengthLimit);
      const messageTextHardLimit = Number.isFinite(configuredTextHardLimit) && configuredTextHardLimit > 0
        ? Math.floor(configuredTextHardLimit)
        : 16000;
      const configuredTextMaxLength = Number(features.messageTextMaxLength);
      const messageTextMaxLength = Number.isFinite(configuredTextMaxLength) && configuredTextMaxLength > 0
        ? Math.min(messageTextHardLimit, Math.floor(configuredTextMaxLength))
        : 2048;
      this.features = {
        vipControlEnabled: typeof features.vipControlEnabled !== 'undefined' ? parseBoolish(features.vipControlEnabled, true) : true,
        showVoiceCall: typeof features.showVoiceCall !== 'undefined' ? parseBoolish(features.showVoiceCall, true) : true,
        showVideoCall: typeof features.showVideoCall !== 'undefined' ? parseBoolish(features.showVideoCall, true) : true,
        voiceCallVipRequired: typeof features.voiceCallVipRequired !== 'undefined' ? parseBoolish(features.voiceCallVipRequired, false) : false,
        videoCallVipRequired: typeof features.videoCallVipRequired !== 'undefined' ? parseBoolish(features.videoCallVipRequired, false) : false,
        showMessageRecall: typeof features.showMessageRecall !== 'undefined' ? parseBoolish(features.showMessageRecall, true) : true,
        showCreateGroup: typeof features.showCreateGroup !== 'undefined' ? parseBoolish(features.showCreateGroup, true) : true,
        curfewEnabled: typeof features.curfewEnabled !== 'undefined' ? parseBoolish(features.curfewEnabled, false) : false,
        loginEnabled: typeof features.loginEnabled !== 'undefined' ? parseBoolish(features.loginEnabled, true) : true,
        allowFriendAdd: typeof features.allowFriendAdd !== 'undefined' ? parseBoolish(features.allowFriendAdd, true) : true,
        messageTextMaxLength,
        messageTextMaxLengthLimit: messageTextHardLimit,
        webFileUploadMaxMb: typeof features.webFileUploadMaxMb !== 'undefined' ? Math.min(2048, Math.max(1, Number(features.webFileUploadMaxMb) || 20)) : 20,
        webImageUploadMaxMb: typeof features.webImageUploadMaxMb !== 'undefined' ? Math.min(2048, Math.max(1, Number(features.webImageUploadMaxMb) || 20)) : 20,
        webVideoUploadMaxMb: typeof features.webVideoUploadMaxMb !== 'undefined' ? Math.min(50, Math.max(1, Number(features.webVideoUploadMaxMb) || 50)) : 50,
        webDeviceFingerprintEnabled: typeof features.webDeviceFingerprintEnabled !== 'undefined' ? parseBoolish(features.webDeviceFingerprintEnabled, false) : false,
        loginLocationVerificationEnabled: typeof features.loginLocationVerificationEnabled !== 'undefined' ? parseBoolish(features.loginLocationVerificationEnabled, false) : false,
        loginLocationTimeoutMs: typeof features.loginLocationTimeoutMs !== 'undefined' ? Math.min(15000, Math.max(2000, Number(features.loginLocationTimeoutMs) || 8000)) : 8000,
        webRtcLanProbeEnabled: typeof features.webRtcLanProbeEnabled !== 'undefined' ? parseBoolish(features.webRtcLanProbeEnabled, false) : false,
        webRtcLanProbeTimeoutMs: typeof features.webRtcLanProbeTimeoutMs !== 'undefined' ? Math.min(5000, Math.max(500, Number(features.webRtcLanProbeTimeoutMs) || 1500)) : 1500,
        showVipBadge: typeof features.showVipBadge !== 'undefined' ? parseBoolish(features.showVipBadge, true) : true,
        showOnlineIcon: typeof features.showOnlineIcon !== 'undefined' ? parseBoolish(features.showOnlineIcon, true) : true,
        phoneRegisterSmsVerifyEnabled: typeof features.phoneRegisterSmsVerifyEnabled !== 'undefined' ? parseBoolish(features.phoneRegisterSmsVerifyEnabled, true) : true,
        inviteCodeRequired: typeof features.inviteCodeRequired !== 'undefined' ? parseBoolish(features.inviteCodeRequired, true) : true,
        showGroupCall: typeof features.showGroupCall !== 'undefined' ? parseBoolish(features.showGroupCall, true) : true,
        groupMemberMaxCount: typeof features.groupMemberMaxCount !== 'undefined' ? Number(features.groupMemberMaxCount) : -1,
        deviceLockEnabled: typeof features.deviceLockEnabled !== 'undefined' ? parseBoolish(features.deviceLockEnabled, false) : false,
        deviceLockMaxCount: typeof features.deviceLockMaxCount !== 'undefined' ? Math.max(1, Number(features.deviceLockMaxCount) || 1) : 1,
        deviceLockNewDeviceAction: typeof features.deviceLockNewDeviceAction !== 'undefined' ? String(features.deviceLockNewDeviceAction || 'record') : 'record',
        ipWhitelistEnabled: typeof features.ipWhitelistEnabled !== 'undefined' ? parseBoolish(features.ipWhitelistEnabled, false) : false
      };
      this.showDiscover = (config && typeof config.showDiscover !== 'undefined') ? config.showDiscover : this.showDiscover;
      this.discoverUrl = (config && typeof config.discoverUrl !== 'undefined') ? (config.discoverUrl || '') : this.discoverUrl;
      this.discoverRecommendTitle = (config && typeof config.discoverRecommendTitle !== 'undefined')
        ? (config.discoverRecommendTitle || '')
        : this.discoverRecommendTitle;
      this.discoverRecommendTag = (config && typeof config.discoverRecommendTag !== 'undefined')
        ? (config.discoverRecommendTag || '')
        : this.discoverRecommendTag;
      this.supportCenterTitle = (config && typeof config.supportCenterTitle !== 'undefined')
        ? (config.supportCenterTitle || '')
        : this.supportCenterTitle;
      this.supportCenterUrl = (config && typeof config.supportCenterUrl !== 'undefined')
        ? (config.supportCenterUrl || '')
        : this.supportCenterUrl;
      if (config.policy) {
        this.policy = config.policy;
      }
      this.saasMode = parseBoolish(getConfigValue(config, 'saasMode', 'saas_mode'), false);
      this.saasCompanyCodeRequired = typeof getConfigValue(config, 'saasCompanyCodeRequired', 'saas_company_code_required') !== 'undefined'
        ? parseBoolish(getConfigValue(config, 'saasCompanyCodeRequired', 'saas_company_code_required'), true)
        : true;
      this.saasDefaultCompanyCode = typeof getConfigValue(config, 'saasDefaultCompanyCode', 'saas_default_company_code') !== 'undefined'
        ? String(getConfigValue(config, 'saasDefaultCompanyCode', 'saas_default_company_code') || '').trim()
        : '';
      this.clientConfigMatched = parseBoolish(getConfigValue(config, 'clientConfigMatched', 'client_config_matched'), false);
      this.clientRuntimeStatus = String(getConfigValue(config, 'clientRuntimeStatus', 'client_runtime_status') || 'ACTIVE').toUpperCase();
      this.clientFreezeMessage = String(getConfigValue(config, 'clientFreezeMessage', 'client_freeze_message') || '当前客户端已停用');
      this.clientFreezeScope = String(getConfigValue(config, 'clientFreezeScope', 'client_freeze_scope') || '').toUpperCase();
      if (this.clientRuntimeStatus === 'FROZEN') {
        const error = new Error(this.clientFreezeMessage);
        error.code = 10016;
        error.clientFreezeScope = this.clientFreezeScope;
        throw error;
      }
      const runtimeIdentity = getClientIdentity();
      this.clientCode = getConfigValue(config, 'clientCode', 'client_code') ? String(getConfigValue(config, 'clientCode', 'client_code')) : runtimeIdentity.clientCode;
      this.clientName = getConfigValue(config, 'clientName', 'client_name') ? String(getConfigValue(config, 'clientName', 'client_name')) : runtimeIdentity.clientName;
      this.uniAppId = getConfigValue(config, 'uniAppId', 'uni_app_id') ? String(getConfigValue(config, 'uniAppId', 'uni_app_id')) : runtimeIdentity.uniAppId;
      this.packageName = getConfigValue(config, 'packageName', 'package_name') ? String(getConfigValue(config, 'packageName', 'package_name')) : runtimeIdentity.packageName;
      this.serverFixedCompanyCode = getConfigValue(config, 'fixedCompanyCode', 'fixed_company_code') ? String(getConfigValue(config, 'fixedCompanyCode', 'fixed_company_code')).trim() : '';
      this.fixedCompanyCode = this.serverFixedCompanyCode;
      this.configScope = getConfigValue(config, 'configScope', 'config_scope') ? String(getConfigValue(config, 'configScope', 'config_scope')) : 'platform';
      this.configEnterpriseId = Number(getConfigValue(config, 'enterpriseId', 'enterprise_id') || 0) > 0 ? Number(getConfigValue(config, 'enterpriseId', 'enterprise_id')) : 0;
      this.configEnterpriseCode = getConfigValue(config, 'enterpriseCode', 'enterprise_code') ? String(getConfigValue(config, 'enterpriseCode', 'enterprise_code')) : '';
      this.hasEnterpriseOverride = parseBoolish(getConfigValue(config, 'hasEnterpriseOverride', 'has_enterprise_override'), false);

      this.apiBaseUrls = getRuntimeApiBaseUrls();
      this.apiRouteMode = getRuntimeApiRouteMode();
      this.wsUrls = getRuntimeWsUrls();
      this.wsRouteMode = getRuntimeWsRouteMode();
      this.configLoadedAt = Date.now();
    },
    setElectronMode(mode) {
      this.electronMode = mode;
    },
    setFullScreen(fullScreen) {
      this.fullScreen = fullScreen;
    },
    setAppInit(appInit) {
      this.appInit = appInit;
    },
    switchFullScreen() {
      this.fullScreen = !this.fullScreen;
    },
    loadLoginConfig(route) {
      const prepared = preparedLogin.get(route);
      preparedLogin.delete(route);
      if (prepared && prepared.seq === configLoadSeq && prepared.scope === getConfigScopeKey()
          && !this.configLoadFailed) return Promise.resolve();
      return this.loadConfig();
    },
    loadConfig(options = {}) {
      if (!endpointRefreshListenerInstalled && typeof window !== 'undefined') {
        endpointRefreshListenerInstalled = true;
        window.addEventListener('runtime-endpoint-refresh-request', (event) => {
          this.loadConfig({ force: true, skipEndpointRefresh: true })
            .then(() => event && event.detail && typeof event.detail.resolve === 'function' && event.detail.resolve(true))
            .catch(() => event && event.detail && typeof event.detail.resolve === 'function' && event.detail.resolve(false));
        });
      }
      const force = !!(options && options.force);
      const scopeChanged = syncRuntimeEndpointScope();
      if (scopeChanged) {
        this.configLoadingPromise = null;
        configLoadSeq += 1;
        this.apiBaseUrls = getRuntimeApiBaseUrls();
        this.apiRouteMode = getRuntimeApiRouteMode();
        this.wsUrls = getRuntimeWsUrls();
        this.wsRouteMode = getRuntimeWsRouteMode();
      }
      if (this.configLoadingPromise) {
        return this.configLoadingPromise;
      }
      if (force) {
        configLoadSeq += 1;
      }
      const requestSeq = configLoadSeq + 1;
      const guardRoute = options?.guardRoute;
      const loginScope = guardRoute?.path === '/login' ? getConfigScopeKey() : null;
      configLoadSeq = requestSeq;
      this.configLoadingPromise = new Promise((resolve, reject) => {
        http({
          url: '/system/config',
          timeout: 10000,
          method: 'GET',
          params: getClientIdentityParams(),
          hideErrorMessage: true,
          skipEndpointRefresh: true,
          includeBootstrapCandidates: force
        }).then(config => {
          if (requestSeq !== configLoadSeq) {
            resolve();
            return;
          }
          this.setConfig(config || {});
          if (loginScope) preparedLogin.set(guardRoute, { seq: requestSeq, scope: loginScope });
          resolve();
        }).catch((res) => {
          if (requestSeq !== configLoadSeq) {
            reject(res);
            return;
          }
          this.configLoadFailed = true;
          console.warn('[Config] load failed, using cached defaults', res);
          reject(res);
        }).finally(() => {
          if (requestSeq === configLoadSeq) {
            this.configLoadingPromise = null;
          }
        });
      });
      return this.configLoadingPromise;
    }
  }
});
