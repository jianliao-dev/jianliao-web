import axios from 'axios';
import router from '../router';
import { Message } from 'element-ui';
import {
  getBootstrapApiBaseUrls,
  getOrderedApiBaseUrls,
  getRuntimeApiPrimaryUrl,
} from './runtimeEndpoint';
import { API_PROXY_PREFIX } from './endpointConfig';
import { applyClientIdentityHeaders } from './clientIdentity';
import { applyClientRuntimeHeaders } from './clientRuntime';
import { isRequestCanceled, shouldRetryEndpointRequest } from '../utils/requestFailurePolicy.mjs';
import {
  resolveTransportErrorMessage,
  shouldPreferContextualTransportMessage
} from '../utils/requestErrorMessage.mjs';
import {
  createRateLimitCooldownError,
  getActiveRateLimitCooldown,
  recordRateLimitCooldown,
  resetRateLimitCooldowns
} from '../utils/rateLimitCoordinator.mjs';

const REQUEST_TIMEOUT = 1000 * 30;
const NON_RETRYABLE_TRUSTED_STATUS = new Set([400, 401, 403, 409, 422, 429]);
const AMBIGUOUS_EDGE_STATUS = new Set([403, 429]);
const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const ENDPOINT_REFRESH_THRESHOLD = 3;
const ENDPOINT_REFRESH_COOLDOWN = 30000;
const FAILOVER_ATTEMPT_TIMEOUT = 6000;
const LONG_RUNNING_REQUEST_PATTERN = /\/(?:download|export)(?:\/|$|\?)/i;
const AUTH_REFRESH_LEEWAY_MILLIS = 60000;
const SESSION_INDEPENDENT_PATHS = new Set([
  '/login',
  '/logout',
  '/register',
  '/refreshToken',
  '/resetPwd',
  '/qrLogin/generate',
  '/oauth/providers',
  '/oauth/start',
  '/oauth/resolve',
  '/system/config',
  '/system/endpoint/meta',
  '/system/company/verify',
  '/system/checkVersion',
  '/vip/plans'
]);

let refreshPromise = null;
let endpointFailureStreak = 0;
let lastEndpointRefreshAt = 0;
let authExitDispatched = false;

const emitClientVersionRequired = (payload = {}) => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('client-version-required', {
    detail: payload && typeof payload === 'object' ? payload : {}
  }));
};

const getCurrentCompanyCode = () => {
  try {
    const companyCode = String(localStorage.getItem('companyCode') || '').trim();
    if (!companyCode) {
      return '';
    }
    const scopeActive = localStorage.getItem('companyScopeActive') === '1'
      || sessionStorage.getItem('saasGatePassed') === '1'
      || !!sessionStorage.getItem('accessToken');
    return scopeActive ? companyCode : '';
  } catch (error) {
    return '';
  }
};

const baseURL = getRuntimeApiPrimaryUrl();

const http = axios.create({
  baseURL,
  timeout: REQUEST_TIMEOUT
});

const buildCandidateUrl = (baseUrl, requestUrl = '') => {
  if (!baseUrl) {
    return requestUrl;
  }
  if (baseUrl === API_PROXY_PREFIX) {
    if (!requestUrl) {
      return API_PROXY_PREFIX;
    }
    if (/^https?:\/\//i.test(requestUrl)) {
      return requestUrl;
    }
    if (requestUrl.startsWith('/')) {
      return `${API_PROXY_PREFIX}${requestUrl}`;
    }
    return `${API_PROXY_PREFIX}/${requestUrl}`;
  }
  if (/^https?:\/\//i.test(requestUrl)) {
    return requestUrl;
  }
  if (requestUrl.startsWith('/')) {
    return `${baseUrl}${requestUrl}`;
  }
  return `${baseUrl}/${requestUrl}`;
};

const isTrustedEnvelope = (payload) => payload
  && typeof payload === 'object'
  && Number.isFinite(Number(payload.code))
  && (typeof payload.message === 'string' || typeof payload.msg === 'string')
  && Object.prototype.hasOwnProperty.call(payload, 'data');

export const getTrustedRequestErrorMessage = (error) => {
  const payload = error && error.__businessError
    ? error
    : error && error.response
      ? error.response.data
      : null;
  if (!isTrustedEnvelope(payload)) return '';
  return String(payload.message || payload.msg || '').trim();
};

const isNoLoginEnvelope = (payload) => isTrustedEnvelope(payload)
  && Number(payload.code) === 400
  && String(payload.message || payload.msg || '').trim() === '未登录';

const hasTrustedServiceHeader = (response) => {
  const headers = response && response.headers;
  if (!headers || typeof headers !== 'object') return false;
  const value = headers['x-jianliao-service'] || headers['X-Jianliao-Service'];
  return String(value || '').trim() === 'im-platform-v1';
};

const shouldRetryRequest = (error) => {
  const status = Number(error && error.response && error.response.status || 0);
  const trustedBusinessResponse = Boolean(error && error.response)
    && isTrustedEnvelope(error.response.data)
    && NON_RETRYABLE_TRUSTED_STATUS.has(status)
    && (!AMBIGUOUS_EDGE_STATUS.has(status) || hasTrustedServiceHeader(error.response));
  return shouldRetryEndpointRequest(error, { trustedBusinessResponse });
};

const canFailoverRequest = (config = {}) => {
  if (config.useFailover === false) return false;
  const method = String(config.method || 'GET').toUpperCase();
  if (IDEMPOTENT_METHODS.has(method)) {
    return true;
  }
  const headers = config.headers || {};
  return Boolean(config.replaySafe === true
    || config.idempotencyKey
    || headers['Idempotency-Key']
    || headers['X-Request-Id']);
};

const reportEndpointFailure = (config = {}, failureWeight = 1) => {
  if (config.skipEndpointRefresh) return Promise.resolve(false);
  endpointFailureStreak += Math.max(1, Number(failureWeight) || 1);
  const now = Date.now();
  if (endpointFailureStreak < ENDPOINT_REFRESH_THRESHOLD || now - lastEndpointRefreshAt < ENDPOINT_REFRESH_COOLDOWN) {
    return Promise.resolve(false);
  }
  lastEndpointRefreshAt = now;
  if (typeof window !== 'undefined') {
    return new Promise((resolve) => {
      let settled = false;
      let timer = null;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(Boolean(result));
      };
      timer = setTimeout(() => finish(false), 5000);
      window.dispatchEvent(new CustomEvent('runtime-endpoint-refresh-request', {
        detail: { reason: 'api-failure', failureStreak: endpointFailureStreak, resolve: finish }
      }));
    });
  }
  return Promise.resolve(false);
};

const showErrorMessage = (message) => {
  Message({
    message,
    type: 'error',
    duration: 1500,
    customClass: 'element-error-message-zindex'
  });
};

const showRequestError = (error) => {
  const status = error && error.response ? Number(error.response.status || 0) : 0;
  const context = error && error.config ? error.config.errorMessageContext : '';
  if (shouldPreferContextualTransportMessage({ status, context })) {
    showErrorMessage(resolveTransportErrorMessage({ status, context }));
    return;
  }
  if (error && error.__businessError && error.message) {
    showErrorMessage(error.message);
    return;
  }
  const payload = error && error.response ? error.response.data : null;
  if (isTrustedEnvelope(payload) && payload.message) {
    showErrorMessage(payload.message);
    return;
  }
  showErrorMessage(resolveTransportErrorMessage({ status, context }));
};

const createBusinessError = (payload, authTerminal = false) => ({
  ...payload,
  __businessError: true,
  ...(authTerminal ? { __authTerminal: true } : {})
});

const exit = (options = {}) => {
  resetRateLimitCooldowns();
  sessionStorage.removeItem('accessToken');
  sessionStorage.removeItem('refreshToken');
  if (authExitDispatched) {
    return;
  }
  authExitDispatched = true;
  const eventBus = router && router.app ? router.app.$eventBus : null;
  if (eventBus && typeof eventBus.$emit === 'function') {
    eventBus.$emit('exit', {
      reason: options.reason || 'authentication-expired',
      preserveAutoLogin: options.preserveAutoLogin !== false
    });
  }
};

const rawRequest = async (requestConfig = {}) => {
  const config = {
    ...requestConfig,
    __originalUrl: requestConfig.__originalUrl || requestConfig.url || '',
    baseURL,
    timeout: typeof requestConfig.timeout === 'number' ? requestConfig.timeout : REQUEST_TIMEOUT
  };
  const url = config.__originalUrl || config.url || '';
  const rateLimitPrincipal = getRateLimitPrincipal();
  if (!config.bypassRateLimitCooldown) {
    const cooldown = getActiveRateLimitCooldown({
      principal: rateLimitPrincipal,
      method: config.method,
      url
    });
    if (cooldown) {
      throw createRateLimitCooldownError(cooldown, config);
    }
  }
  const useFailover = canFailoverRequest(config);
  const runtimeCandidates = useFailover ? getOrderedApiBaseUrls() : [getRuntimeApiPrimaryUrl()];
  const candidates = config.includeBootstrapCandidates
    ? Array.from(new Set([...runtimeCandidates, ...getBootstrapApiBaseUrls()].filter(Boolean)))
    : runtimeCandidates;
  const errors = [];
  const deferErrorMessage = !config.hideErrorMessage && useFailover && candidates.length > 1;
  const failoverAttemptTimeout = Number(config.failoverAttemptTimeout) > 0
    ? Number(config.failoverAttemptTimeout)
    : FAILOVER_ATTEMPT_TIMEOUT;
  const preserveRequestTimeout = ['blob', 'arraybuffer', 'stream'].includes(String(config.responseType || '').toLowerCase())
    || LONG_RUNNING_REQUEST_PATTERN.test(String(url || ''));
  const requestTimeout = useFailover && candidates.length > 1 && !preserveRequestTimeout
    ? Math.min(config.timeout, failoverAttemptTimeout)
    : config.timeout;

  if (config.idempotencyKey) {
    config.headers = config.headers || {};
    if (!config.headers['X-Request-Id']) {
      config.headers['X-Request-Id'] = String(config.idempotencyKey);
    }
  }

  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    try {
      const response = await http.request({
        ...config,
        __deferErrorMessage: deferErrorMessage,
        timeout: requestTimeout,
        baseURL: candidate === API_PROXY_PREFIX ? '' : undefined,
        url: buildCandidateUrl(candidate, url)
      });
      endpointFailureStreak = 0;
      return response;
    } catch (error) {
      if (isRequestCanceled(error)) {
        throw error;
      }
      if (Number(error && error.response && error.response.status || 0) === 429) {
        const retryAfterSeconds = Number(error.retryAfterSeconds || 0);
        const cooldown = recordRateLimitCooldown({
          principal: rateLimitPrincipal,
          method: config.method,
          url,
          tier: error.rateLimitTier,
          retryAfterMs: retryAfterSeconds > 0 ? retryAfterSeconds * 1000 : 0
        });
        error.rateLimitCooldownScope = cooldown.scope;
        error.rateLimitCooldownUntil = cooldown.until;
      }
      const retryable = shouldRetryRequest(error);
      if (!retryable) {
        endpointFailureStreak = 0;
      }
      errors.push(error);
      if (!useFailover || index >= candidates.length - 1 || !retryable) {
        if (retryable) {
          const endpointRefresh = reportEndpointFailure(config, errors.length);
          if (config.waitForEndpointRefresh === false) {
            endpointRefresh.catch(() => {});
          }
          const refreshed = config.waitForEndpointRefresh === false ? false : await endpointRefresh;
          if (refreshed && useFailover && !config.__endpointRefreshRetried) {
            return rawRequest({
              ...config,
              __endpointRefreshRetried: true,
              skipEndpointRefresh: true
            });
          }
        }
        if (deferErrorMessage) {
          showRequestError(error);
        }
        throw error;
      }
    }
  }

  throw errors[errors.length - 1];
};

const getRequestUrl = (config = {}) => String(config.__originalUrl || config.url || '');

const isRefreshTokenRequest = (config = {}) => /\/refreshToken(?:[?#]|$)/.test(getRequestUrl(config));

const getRequestPath = (config = {}) => {
  const requestUrl = getRequestUrl(config).trim();
  if (!requestUrl) return '';
  try {
    const base = typeof window !== 'undefined' && window.location
      ? window.location.origin
      : 'http://localhost';
    let path = new URL(requestUrl, base).pathname || '';
    if (API_PROXY_PREFIX && path.startsWith(`${API_PROXY_PREFIX}/`)) {
      path = path.substring(API_PROXY_PREFIX.length);
    }
    return path.length > 1 ? path.replace(/\/+$/, '') : path;
  } catch (error) {
    const path = requestUrl.split(/[?#]/, 1)[0];
    return path.length > 1 ? path.replace(/\/+$/, '') : path;
  }
};

const isSessionIndependentRequest = (config = {}) => {
  const path = getRequestPath(config);
  return SESSION_INDEPENDENT_PATHS.has(path)
    || /^\/captcha(?:\/|$)/.test(path)
    || /^\/sticker(?:\/|$)/.test(path)
    || /^\/qrLogin\/status(?:\/|$)/.test(path);
};

const decodeJwtPayload = (token) => {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || typeof atob !== 'function') {
    return null;
  }
  try {
    const encoded = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '=');
    const binary = atob(padded);
    let payloadText = binary;
    if (typeof TextDecoder !== 'undefined') {
      const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
      payloadText = new TextDecoder('utf-8').decode(bytes);
    }
    return JSON.parse(payloadText);
  } catch (error) {
    return null;
  }
};

const getJwtExpiryMillis = (token) => {
  const payload = decodeJwtPayload(token);
  const expiresAt = payload ? Number(payload.exp || 0) : 0;
  return Number.isFinite(expiresAt) && expiresAt > 0 ? expiresAt * 1000 : 0;
};

const getJwtSessionFingerprint = (token) => {
  const payload = decodeJwtPayload(token);
  if (!payload) return '';
  const audience = Array.isArray(payload.aud) ? payload.aud[0] : payload.aud;
  let session = payload.info;
  if (typeof session === 'string') {
    try {
      session = JSON.parse(session);
    } catch (error) {
      session = {};
    }
  }
  session = session && typeof session === 'object' ? session : {};
  const userId = String(session.userId || audience || '');
  if (!userId) return '';
  const sessionId = String(session.sessionId || '');
  const legacySession = [
    session.companyId || '',
    session.terminal || '',
    session.deviceKey || ''
  ].join(':');
  return `${userId}|${sessionId || legacySession}`;
};

const fingerprintRateLimitValue = (value) => {
  let hash = 0x811c9dc5;
  const text = String(value || '');
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
};

const getRateLimitPrincipal = () => {
  const accessToken = sessionStorage.getItem('accessToken') || '';
  const refreshToken = sessionStorage.getItem('refreshToken') || '';
  if (accessToken) {
    return `session:${getJwtSessionFingerprint(accessToken) || fingerprintRateLimitValue(accessToken)}`;
  }
  if (refreshToken) {
    return `refresh:${fingerprintRateLimitValue(refreshToken)}`;
  }
  return `anonymous:${getCurrentCompanyCode() || '-'}`;
};

const isSameAuthenticationSession = (firstToken, secondToken) => {
  if (!firstToken || !secondToken) return false;
  if (firstToken === secondToken) return true;
  const firstFingerprint = getJwtSessionFingerprint(firstToken);
  const secondFingerprint = getJwtSessionFingerprint(secondToken);
  return !!firstFingerprint && firstFingerprint === secondFingerprint;
};

const shouldRefreshAccessToken = (token, now = Date.now()) => {
  const expiresAt = getJwtExpiryMillis(token);
  return expiresAt > 0 && expiresAt - now <= AUTH_REFRESH_LEEWAY_MILLIS;
};

const getRequestHeader = (headers, name) => {
  if (!headers) return '';
  if (typeof headers.get === 'function') {
    return String(headers.get(name) || '');
  }
  const expectedName = String(name || '').toLowerCase();
  const headerName = Object.keys(headers).find(key => String(key).toLowerCase() === expectedName);
  return headerName ? String(headers[headerName] || '') : '';
};

const annotateRateLimitError = (error) => {
  if (!error || !error.response || Number(error.response.status || 0) !== 429) {
    return error;
  }
  const headers = error.response.headers;
  const edgeTier = getRequestHeader(headers, 'x-edge-rate-limit-tier');
  error.rateLimitSource = getRequestHeader(headers, 'x-jianliao-rate-limit-source')
    || (edgeTier ? 'edge' : 'unknown');
  error.rateLimitTier = getRequestHeader(headers, 'x-jianliao-rate-limit-tier') || edgeTier || 'unknown';
  error.rateLimitResource = getRequestHeader(headers, 'x-jianliao-rate-limit-resource');
  error.upstreamHost = getRequestHeader(headers, 'x-jianliao-upstream-host');
  error.upstreamRay = getRequestHeader(headers, 'x-jianliao-upstream-ray')
    || getRequestHeader(headers, 'cf-ray');
  error.upstreamStatus = Number(getRequestHeader(headers, 'x-jianliao-upstream-status')) || 429;
  const retryAfterSeconds = Number(getRequestHeader(headers, 'retry-after'));
  error.retryAfterSeconds = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
    ? retryAfterSeconds
    : 0;
  return error;
};

const annotateBlockedError = (error) => {
  if (!error || !error.response || Number(error.response.status || 0) !== 403) {
    return error;
  }
  const headers = error.response.headers;
  const explicitSource = getRequestHeader(headers, 'x-jianliao-block-source');
  const traceId = getRequestHeader(headers, 'x-trace-id');
  const trustedService = getRequestHeader(headers, 'x-jianliao-service') === 'im-platform-v1';
  error.blockSource = explicitSource
    || (traceId ? 'platform' : trustedService ? 'upstream-proxy' : 'unknown');
  error.upstreamRay = getRequestHeader(headers, 'x-jianliao-upstream-ray')
    || getRequestHeader(headers, 'cf-ray');
  error.upstreamHost = getRequestHeader(headers, 'x-jianliao-upstream-host');
  error.upstreamStatus = Number(getRequestHeader(headers, 'x-jianliao-upstream-status')) || 403;
  return error;
};

const annotateUpstreamError = (error) => {
  if (!error || !error.response) {
    return error;
  }
  const headers = error.response.headers;
  const payload = error.response.data && typeof error.response.data === 'object'
    ? error.response.data
    : {};
  const details = payload.details && typeof payload.details === 'object' ? payload.details : {};
  error.proxyErrorCode = getRequestHeader(headers, 'x-jianliao-proxy-error') || String(payload.code || '');
  error.upstreamHost = error.upstreamHost
    || getRequestHeader(headers, 'x-jianliao-upstream-host')
    || String(details.upstreamHost || '');
  error.upstreamStatus = error.upstreamStatus
    || Number(getRequestHeader(headers, 'x-jianliao-upstream-status'))
    || Number(details.upstreamStatus || 0);
  error.upstreamRequestId = getRequestHeader(headers, 'x-jianliao-upstream-request-id')
    || String(details.upstreamRequestId || '');
  error.upstreamTraceId = getRequestHeader(headers, 'x-jianliao-upstream-trace-id')
    || String(details.upstreamTraceId || '');
  error.upstreamRay = error.upstreamRay
    || getRequestHeader(headers, 'x-jianliao-upstream-ray')
    || String(details.upstreamRay || '');
  return error;
};

const rejectAuthentication = (error) => {
  const authError = error || new Error('authentication-required');
  authError.__businessError = true;
  authError.__authTerminal = true;
  exit();
  return Promise.reject(authError);
};

const rejectCompanyFrozen = (payload) => {
  const error = createBusinessError(payload, true);
  exit({ reason: Number(payload && payload.code) === 10016 ? 'client-frozen' : 'company-frozen', preserveAutoLogin: false });
  return Promise.reject(error);
};

const rejectSupersededAuthentication = (error) => {
  const authError = error || new Error('authentication-session-changed');
  authError.__businessError = true;
  authError.__authTerminal = true;
  authError.__authSuperseded = true;
  return Promise.reject(authError);
};

const saveRefreshedSession = (data) => {
  if (!data || !data.accessToken || !data.refreshToken) {
    const error = new Error('invalid-refresh-response');
    error.__businessError = true;
    throw error;
  }
  sessionStorage.setItem('accessToken', data.accessToken);
  sessionStorage.setItem('refreshToken', data.refreshToken);
  if (data.companyCode) {
    localStorage.setItem('companyCode', String(data.companyCode).trim());
    localStorage.setItem('companyScopeActive', '1');
  }
  return data;
};

const refreshAuthentication = (authError) => {
  const refreshToken = sessionStorage.getItem('refreshToken');
  if (!refreshToken) {
    return rejectAuthentication(authError);
  }

  if (!refreshPromise) {
    const refreshTokenAtStart = refreshToken;
    refreshPromise = rawRequest({
      method: 'put',
      url: '/refreshToken',
      headers: { refreshToken: refreshTokenAtStart },
      useFailover: true,
      replaySafe: true,
      hideErrorMessage: true,
      skipEndpointRefresh: true
    }).then((data) => {
      const latestRefreshToken = sessionStorage.getItem('refreshToken');
      if (latestRefreshToken !== refreshTokenAtStart) {
        const latestAccessToken = sessionStorage.getItem('accessToken');
        if (latestRefreshToken && latestAccessToken) {
          return {
            accessToken: latestAccessToken,
            refreshToken: latestRefreshToken
          };
        }
        const error = new Error('refresh-session-changed');
        error.__businessError = true;
        throw error;
      }
      return saveRefreshedSession(data);
    }).finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
};

const refreshAuthenticationAndRetry = async (requestConfig = {}, authError) => {
  if (isSessionIndependentRequest(requestConfig) && !isRefreshTokenRequest(requestConfig)) {
    return Promise.reject(authError);
  }
  if (isRefreshTokenRequest(requestConfig)) {
    const requestRefreshToken = getRequestHeader(requestConfig.headers, 'refreshToken');
    const currentRefreshToken = sessionStorage.getItem('refreshToken') || '';
    if (requestRefreshToken && currentRefreshToken && requestRefreshToken !== currentRefreshToken) {
      return rejectSupersededAuthentication(authError);
    }
    return rejectAuthentication(authError);
  }
  if (requestConfig.__authRetry) {
    const requestAccessToken = getRequestHeader(requestConfig.headers, 'accessToken');
    const currentAccessToken = sessionStorage.getItem('accessToken') || '';
    if (requestAccessToken && currentAccessToken && requestAccessToken !== currentAccessToken
      && !isSameAuthenticationSession(requestAccessToken, currentAccessToken)) {
      return rejectSupersededAuthentication(authError);
    }
    return rejectAuthentication(authError);
  }

  const currentAccessToken = sessionStorage.getItem('accessToken') || '';
  const requestAccessToken = getRequestHeader(requestConfig.headers, 'accessToken');
  if (currentAccessToken && currentAccessToken !== requestAccessToken) {
    if (!isSameAuthenticationSession(requestAccessToken, currentAccessToken)) {
      return rejectSupersededAuthentication(authError);
    }
    return rawRequest({ ...requestConfig, __authRetry: true });
  }

  try {
    await refreshAuthentication(authError);
  } catch (error) {
    if (error && error.__authTerminal) {
      return rejectAuthentication(error);
    }
    throw error;
  }
  const refreshedAccessToken = sessionStorage.getItem('accessToken') || '';
  if (requestAccessToken && !isSameAuthenticationSession(requestAccessToken, refreshedAccessToken)) {
    return rejectSupersededAuthentication(authError);
  }
  return rawRequest({ ...requestConfig, __authRetry: true });
};

http.interceptors.request.use(async (config) => {
  if (new URL(config.url, baseURL).origin !== new URL(baseURL).origin) {
    throw new Error('禁止将会话凭据发送到其他站点');
  }
  config.headers = config.headers || {};
  const sessionIndependent = isSessionIndependentRequest(config);
  let accessToken = sessionStorage.getItem('accessToken');
  const accessTokenAtStart = accessToken;
  if (accessToken && !sessionIndependent && shouldRefreshAccessToken(accessToken)) {
    const expiresAt = getJwtExpiryMillis(accessToken);
    if (sessionStorage.getItem('refreshToken')) {
      try {
        await refreshAuthentication();
      } catch (error) {
        if ((error && error.__authTerminal) || expiresAt <= Date.now()) {
          return Promise.reject(error);
        }
      }
      accessToken = sessionStorage.getItem('accessToken');
      if (!accessToken) {
        return rejectAuthentication(new Error('authentication-required'));
      }
      if (accessTokenAtStart && !isSameAuthenticationSession(accessTokenAtStart, accessToken)) {
        return rejectSupersededAuthentication(new Error('authentication-session-changed'));
      }
    } else if (expiresAt <= Date.now()) {
      return rejectAuthentication(new Error('access-token-expired'));
    }
  }
  if (accessToken && !sessionIndependent) {
    authExitDispatched = false;
    config.headers.accessToken = accessToken;
  }
  applyClientIdentityHeaders(config.headers);
  applyClientRuntimeHeaders(config.headers);
  const companyCode = config.url === '/login' && config.params?.demo ? 'demo' : getCurrentCompanyCode();
  if (companyCode) {
    config.headers.companyCode = companyCode;
  }
  if (!config.__originalUrl) {
    config.__originalUrl = config.url || '';
  }
  return config;
}, error => Promise.reject(error));

http.interceptors.response.use(async (response) => {
  if (!isTrustedEnvelope(response.data)) {
    const invalidEnvelopeError = new Error('invalid-api-envelope');
    invalidEnvelopeError.__invalidEnvelope = true;
    invalidEnvelopeError.response = response;
    throw invalidEnvelopeError;
  }
  if (response.data.code === 200) {
    return response.data.data;
  }
  if ([10015, 10016].includes(Number(response.data.code))) {
    if (!(response && response.config && (response.config.hideErrorMessage || response.config.__deferErrorMessage))) {
      showErrorMessage(response.data.message || (Number(response.data.code) === 10016 ? '当前客户端已停用' : '连接失败'));
    }
    if (sessionStorage.getItem('accessToken')) {
      return rejectCompanyFrozen(response.data);
    }
    return Promise.reject(createBusinessError(response.data, true));
  }
  if (Number(response.data.code) === 426) {
    emitClientVersionRequired(response.data.data || {});
    return Promise.reject(createBusinessError(response.data));
  }
  if (Number(response.data.code) === 10020) {
    return Promise.reject(createBusinessError(response.data));
  }
  if (isNoLoginEnvelope(response.data)) {
    return refreshAuthenticationAndRetry(response.config, createBusinessError(response.data));
  }
  if (Number(response.data.code) === 401) {
    return refreshAuthenticationAndRetry(response.config, createBusinessError(response.data));
  }
  if (!(response && response.config && (response.config.hideErrorMessage || response.config.__deferErrorMessage))) {
    showErrorMessage(response.data.message);
  }
  return Promise.reject(createBusinessError(response.data));
}, async (error) => {
  if (isRequestCanceled(error)) {
    return Promise.reject(error);
  }
  annotateRateLimitError(error);
  annotateBlockedError(error);
  annotateUpstreamError(error);
  const status = error && error.response ? error.response.status : 0;
  const hideErrorMessage = !!(error && error.config
    && (error.config.hideErrorMessage || error.config.__deferErrorMessage));
  if (!status) {
    if (!hideErrorMessage) {
      showRequestError(error);
    }
    return Promise.reject(error);
  }
  const payload = error && error.response ? error.response.data : null;
  const trustedInvalidToken = status === 401
    && isTrustedEnvelope(payload)
    && Number(payload.code) === 401;
  const trustedNoLogin = status === 400 && isNoLoginEnvelope(payload);
  if (trustedInvalidToken || trustedNoLogin) {
    const authError = createBusinessError(payload);
    authError.response = error.response;
    authError.config = error.config;
    return refreshAuthenticationAndRetry(error.config || {}, authError);
  }
  if (status === 426) {
    emitClientVersionRequired(isTrustedEnvelope(payload) ? payload.data : {});
    error.__businessError = true;
    return Promise.reject(error);
  }
  if (!hideErrorMessage) {
    showRequestError(error);
  }
  return Promise.reject(error);
});

const request = (config) => rawRequest(config);

request.get = (url, config = {}) => rawRequest({ ...config, method: 'get', url });
request.delete = (url, config = {}) => rawRequest({ ...config, method: 'delete', url });
request.head = (url, config = {}) => rawRequest({ ...config, method: 'head', url });
request.options = (url, config = {}) => rawRequest({ ...config, method: 'options', url });
request.post = (url, data, config = {}) => rawRequest({ ...config, method: 'post', url, data });
request.put = (url, data, config = {}) => rawRequest({ ...config, method: 'put', url, data });
request.patch = (url, data, config = {}) => rawRequest({ ...config, method: 'patch', url, data });
request.request = rawRequest;
request.refreshAuthentication = () => refreshAuthentication();
request.defaults = http.defaults;
request.interceptors = http.interceptors;

export default request;
