import {
  getOrderedWsUrls,
  getRuntimeSameOriginWsUrl,
  getRuntimeWsPrimaryUrl,
} from './runtimeEndpoint';
import { WS_PROXY_PATH } from './endpointConfig';
import {
  isHeartbeatPongCommand,
  parseWebSocketRetryAfterMs,
  reconnectCohortDelay,
  shouldFailoverWebSocketEndpoint
} from '../utils/webSocketRecovery.mjs';
import { createWebSocketTabCoordinator } from '../utils/webSocketTabCoordinator.mjs';
import { getRealtimeClientCapabilities } from './clientCapabilities.mjs';

let websock = null;
let reconnectTimer = null;
let isConnect = false;
let isConnecting = false;
let connectCallBack = null;
let messageCallBack = null;
let closeCallBack = null;
let devId = Math.floor(Math.random() * 1000000);
let activeWsUrl = '';
let lastConnectUrl = '';
let lastAccessToken = '';
let reconnectAttempts = 0;
let lastEndpointRefreshAt = 0;
let endpointRefreshPromise = null;
let connectionGeneration = 0;
let forcedCloseTimer = null;
let loginAckReceived = false;
let lastConnectAt = 0;
let lastMessageAt = 0;
let lastPongAt = 0;
let lastCloseAt = 0;
let lastCloseCode = 0;
let lastCloseReason = '';
let lastCloseWasClean = false;
let lastError = null;
let activeAttemptCleanup = null;
let stableConnectionTimer = null;
let lastRetryAfterMs = 0;
let tabCoordinator = null;
let tabCoordinatorScope = '';
let coordinationRequested = false;

const HEARTBEAT_INTERVAL = 30000;
const HEARTBEAT_RESPONSE_TIMEOUT = 10000;
const HEARTBEAT_MAX_MISSES = 3;
const HEARTBEAT_RETRY_DELAY = 1000;
const LOGIN_ACK_TIMEOUT = 8000;
const CONNECT_TIMEOUT = 10000;
const RECONNECT_BASE_DELAY = 1000;
const RECONNECT_MAX_DELAY = 30000;
const RECONNECT_STABLE_WINDOW = 30000;
const ENDPOINT_REFRESH_COOLDOWN = 30000;
const ENDPOINT_REFRESH_TIMEOUT = 5000;

const resolveLatestAccessToken = (fallback = '') => {
  if (typeof sessionStorage === 'undefined') {
    return String(fallback || '');
  }
  return String(sessionStorage.getItem('accessToken') || '');
};

const resolveCoordinationScope = (token) => {
  const value = String(token || '').trim();
  if (!value || typeof atob !== 'function') return '';
  try {
    const payloadPart = value.split('.')[1] || '';
    const padded = payloadPart.replace(/-/g, '+').replace(/_/g, '/')
      + '='.repeat((4 - payloadPart.length % 4) % 4);
    const payload = JSON.parse(atob(padded));
    const info = typeof payload.info === 'string' ? JSON.parse(payload.info) : (payload.info || {});
    const userId = info.userId || payload.aud;
    if (userId === undefined || userId === null || userId === '') return '';
    return `${info.companyId || 0}:${userId}`;
  } catch (error) {
    return '';
  }
};

const resetTransportForFollower = () => {
  connectionGeneration += 1;
  clearTimeout(reconnectTimer);
  reconnectTimer = null;
  clearForcedCloseTimer();
  clearStableConnectionTimer();
  clearActiveAttempt();
  heartCheck.clear();
  disposeSocket(3001, 'tab-follower');
  isConnect = false;
  isConnecting = true;
  loginAckReceived = false;
};

const ensureTabCoordinator = (token) => {
  const scope = resolveCoordinationScope(token);
  if (!scope || typeof window === 'undefined') return null;
  if (tabCoordinator && tabCoordinatorScope === scope) return tabCoordinator;
  if (tabCoordinator) tabCoordinator.stop();
  tabCoordinatorScope = scope;
  tabCoordinator = createWebSocketTabCoordinator({
    scope,
    handlers: {
      onRoleChange(role) {
        if (role === 'follower') {
          resetTransportForFollower();
          return;
        }
        isConnecting = false;
        if (coordinationRequested && !isConnect && !isConnecting && !reconnectTimer) {
          connectTransport(lastConnectUrl, lastAccessToken);
        }
      },
      onReady(payload) {
        if (!tabCoordinator || !tabCoordinator.isFollower()) return;
        const wasReady = isConnect && loginAckReceived;
        if (!wasReady) connectionGeneration += 1;
        isConnecting = false;
        isConnect = true;
        loginAckReceived = true;
        activeWsUrl = String(payload.wsUrl || activeWsUrl || '');
        lastConnectAt = Number(payload.connectedAt) || Date.now();
        lastMessageAt = Date.now();
        lastError = null;
        lastRetryAfterMs = 0;
        if (!wasReady && connectCallBack) connectCallBack();
      },
      onMessage(payload) {
        if (!tabCoordinator || !tabCoordinator.isFollower()) return;
        lastMessageAt = Date.now();
        if (!messageCallBack) return;
        try {
          messageCallBack(payload.cmd, payload.data);
        } catch (error) {
          lastError = error || 'follower-message-handler-failed';
          isConnect = false;
          isConnecting = false;
          loginAckReceived = false;
          connectionGeneration += 1;
          const closeEvent = {
            code: 3001,
            reason: 'follower-message-handler-failed',
            wsUrl: activeWsUrl,
            localOnly: true
          };
          notifyClose(closeEvent);
          tabCoordinator.requestReady();
        }
      },
      onClose(payload) {
        if (!tabCoordinator || !tabCoordinator.isFollower()) return;
        connectionGeneration += 1;
        isConnect = false;
        isConnecting = false;
        loginAckReceived = false;
        lastCloseAt = Date.now();
        lastCloseCode = Number(payload.code || 1006);
        lastCloseReason = String(payload.reason || '');
        lastRetryAfterMs = parseWebSocketRetryAfterMs(payload);
        notifyClose(payload);
      },
      onSend(payload) {
        sendMessageTransport(payload);
      },
      onProbe() {
        heartCheck.send();
      }
    }
  });
  tabCoordinator.start();
  return tabCoordinator;
};

const resolveWsUrl = (rawUrl) => {
  const value = String(rawUrl || '').trim();
  if (!value || value === WS_PROXY_PATH) {
    return getRuntimeSameOriginWsUrl();
  }
  return value.replace(/\/+$/, '');
};

const buildWsCandidates = (preferredUrl = '') => {
  const baseCandidates = getOrderedWsUrls(preferredUrl || getRuntimeWsPrimaryUrl());
  return Array.from(new Set(baseCandidates.map(resolveWsUrl).filter(Boolean)));
};

const cleanupSocket = () => {
  if (!websock) return;
  websock.onopen = null;
  websock.onmessage = null;
  websock.onerror = null;
  websock.onclose = null;
  websock = null;
};

const clearActiveAttempt = () => {
  const cleanup = activeAttemptCleanup;
  activeAttemptCleanup = null;
  cleanup && cleanup();
};

const clearForcedCloseTimer = () => {
  clearTimeout(forcedCloseTimer);
  forcedCloseTimer = null;
};

const clearStableConnectionTimer = () => {
  clearTimeout(stableConnectionTimer);
  stableConnectionTimer = null;
};

const scheduleReconnectAttemptReset = (generation) => {
  clearStableConnectionTimer();
  stableConnectionTimer = setTimeout(() => {
    stableConnectionTimer = null;
    if (generation !== connectionGeneration || !isConnect || !loginAckReceived) return;
    reconnectAttempts = 0;
  }, RECONNECT_STABLE_WINDOW);
};

const disposeSocket = (code = 3001, reason = 'replace-socket') => {
  const socket = websock;
  cleanupSocket();
  if (!socket || socket.readyState === WebSocket.CLOSED) return;
  try {
    socket.close(code, reason);
  } catch (error) {
    const ignoredError = error;
    void ignoredError;
  }
};

const requestEndpointRefresh = (reason) => {
  const now = Date.now();
  if (endpointRefreshPromise) {
    return endpointRefreshPromise;
  }
  if (now - lastEndpointRefreshAt < ENDPOINT_REFRESH_COOLDOWN || typeof window === 'undefined') {
    return Promise.resolve(false);
  }
  lastEndpointRefreshAt = now;
  let refreshPromise;
  refreshPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (success) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutTimer);
      resolve(Boolean(success));
    };
    const timeoutTimer = setTimeout(() => finish(false), ENDPOINT_REFRESH_TIMEOUT);
    try {
      window.dispatchEvent(new CustomEvent('runtime-endpoint-refresh-request', {
        detail: {
          reason,
          channel: 'websocket',
          resolve: finish
        }
      }));
    } catch (error) {
      finish(false);
    }
  }).finally(() => {
    if (endpointRefreshPromise === refreshPromise) {
      endpointRefreshPromise = null;
    }
  });
  endpointRefreshPromise = refreshPromise;
  return refreshPromise;
};

const notifyCloseAfterEndpointRefresh = (reason, event, generation) => {
  requestEndpointRefresh(reason).finally(() => {
    if (generation !== connectionGeneration) return;
    notifyClose({ ...(event || {}), code: event && event.code ? event.code : 1006, reason });
  });
};

const connectAfterEndpointRefresh = (reason, generation, accessToken) => {
  isConnecting = true;
  requestEndpointRefresh(reason).finally(() => {
    if (generation !== connectionGeneration) return;
    const preferredUrl = lastConnectUrl || getRuntimeWsPrimaryUrl();
    const candidates = buildWsCandidates(preferredUrl);
    if (candidates.length) {
      lastConnectUrl = preferredUrl;
      lastError = null;
      tryConnect(candidates, resolveLatestAccessToken(accessToken), 0, generation);
      return;
    }
    isConnecting = false;
    lastError = reason;
    notifyClose({ code: 1006, reason });
  });
};

const heartCheck = {
  heartbeatTimer: null,
  responseTimer: null,
  missedResponses: 0,
  schedule() {
    this.clearHeartbeatTimer();
    if (!isConnect) return;
    this.heartbeatTimer = setTimeout(() => this.send(), HEARTBEAT_INTERVAL);
  },
  send() {
    this.clearHeartbeatTimer();
    if (!isConnect || !websock || websock.readyState !== WebSocket.OPEN) return false;
    try {
      websock.send(JSON.stringify({ cmd: 1, data: {} }));
    } catch (error) {
      this.forceClose('heartbeat-send-failed');
      return false;
    }
    this.clearResponseTimer();
    this.responseTimer = setTimeout(() => this.handleResponseTimeout(), HEARTBEAT_RESPONSE_TIMEOUT);
    return true;
  },
  acknowledge() {
    lastPongAt = Date.now();
    this.missedResponses = 0;
    this.clearResponseTimer();
    this.schedule();
  },
  handleResponseTimeout() {
    this.clearResponseTimer();
    if (!isConnect || !websock || websock.readyState !== WebSocket.OPEN) return;
    this.missedResponses += 1;
    if (this.missedResponses < HEARTBEAT_MAX_MISSES) {
      this.clearHeartbeatTimer();
      this.heartbeatTimer = setTimeout(() => this.send(), HEARTBEAT_RETRY_DELAY);
      return;
    }
    this.forceClose('heartbeat-timeout');
  },
  forceClose(reason) {
    if (!websock) return;
    const closingSocket = websock;
    clearStableConnectionTimer();
    try {
      closingSocket.close(3001, reason);
    } catch (error) {
      const ignoredError = error;
      void ignoredError;
    }
    clearForcedCloseTimer();
    forcedCloseTimer = setTimeout(() => {
      forcedCloseTimer = null;
      if (websock !== closingSocket || !isConnect) return;
      heartCheck.clear();
      cleanupSocket();
      isConnect = false;
      isConnecting = false;
      loginAckReceived = false;
      lastCloseAt = Date.now();
      lastCloseCode = 3001;
      lastCloseReason = reason;
      lastCloseWasClean = false;
      lastError = reason;
      const closeEvent = { code: 3001, reason, wsUrl: activeWsUrl };
      if (tabCoordinator && tabCoordinator.isLeader()) {
        tabCoordinator.publishClose(closeEvent);
      }
      notifyClose(closeEvent);
    }, 1500);
  },
  clearHeartbeatTimer() {
    clearTimeout(this.heartbeatTimer);
    this.heartbeatTimer = null;
  },
  clearResponseTimer() {
    clearTimeout(this.responseTimer);
    this.responseTimer = null;
  },
  clear() {
    this.clearHeartbeatTimer();
    this.clearResponseTimer();
    this.missedResponses = 0;
  }
};

const notifyClose = (event) => {
  if (closeCallBack) {
    closeCallBack(event);
  }
};

const tryConnect = (candidates, accessToken, index = 0, generation = connectionGeneration) => {
  if (generation !== connectionGeneration) {
    return;
  }
  if (index >= candidates.length) {
    isConnect = false;
    isConnecting = false;
    notifyCloseAfterEndpointRefresh('all-candidates-failed', null, generation);
    return;
  }

  clearActiveAttempt();

  const targetUrl = candidates[index];
  let opened = false;
  let acknowledged = false;
  let attemptFinished = false;
  let connectTimer = null;
  let loginAckTimer = null;
  let socketErrorTimer = null;

  const clearAttemptTimer = () => {
    clearTimeout(connectTimer);
    connectTimer = null;
    clearTimeout(loginAckTimer);
    loginAckTimer = null;
    clearTimeout(socketErrorTimer);
    socketErrorTimer = null;
    if (activeAttemptCleanup === clearAttemptTimer) {
      activeAttemptCleanup = null;
    }
  };
  activeAttemptCleanup = clearAttemptTimer;

  const failover = (reason, event = null) => {
    if (attemptFinished || generation !== connectionGeneration) return;
    attemptFinished = true;
    clearAttemptTimer();
    heartCheck.clear();
    isConnect = false;
    isConnecting = false;
    lastError = reason;
    disposeSocket(3001, reason);
    if (index < candidates.length - 1) {
      isConnecting = true;
      tryConnect(candidates, accessToken, index + 1, generation);
      return;
    }
    notifyCloseAfterEndpointRefresh(reason, { ...(event || {}), wsUrl: targetUrl }, generation);
  };

  disposeSocket();
  activeWsUrl = targetUrl;
  isConnecting = true;
  loginAckReceived = false;
  lastConnectAt = Date.now();
  try {
    const Transport = process.env.VUE_APP_DEMO === '1' ? require('../demo/transport.mjs').DemoSocket : WebSocket;
    websock = new Transport(targetUrl);
  } catch (error) {
    failover('socket-create-failed', error);
    return;
  }

  connectTimer = setTimeout(() => {
    failover('connect-timeout');
  }, CONNECT_TIMEOUT);

  websock.onopen = () => {
    if (generation !== connectionGeneration) return;
    opened = true;
    clearTimeout(connectTimer);
    connectTimer = null;
    try {
      const latestAccessToken = resolveLatestAccessToken(accessToken);
      if (!latestAccessToken) {
        failover('missing-access-token');
        return;
      }
      lastAccessToken = latestAccessToken;
      websock.send(JSON.stringify({
        cmd: 0,
        data: { accessToken: latestAccessToken, devId, capabilities: getRealtimeClientCapabilities() }
      }));
      loginAckTimer = setTimeout(() => failover('login-ack-timeout'), LOGIN_ACK_TIMEOUT);
    } catch (error) {
      failover('login-send-failed', error);
    }
  };

  websock.onmessage = (event) => {
    if (generation !== connectionGeneration) return;
    clearTimeout(socketErrorTimer);
    socketErrorTimer = null;
    let sendInfo;
    try {
      sendInfo = JSON.parse(event.data);
    } catch (error) {
      return;
    }
    if (sendInfo.cmd === 0) {
      if (attemptFinished || acknowledged) return;
      acknowledged = true;
      loginAckReceived = true;
      lastRetryAfterMs = 0;
      lastMessageAt = Date.now();
      clearAttemptTimer();
      isConnecting = false;
      isConnect = true;
      lastError = null;
      scheduleReconnectAttemptReset(generation);
      heartCheck.schedule();
      if (tabCoordinator && tabCoordinator.isLeader()) {
        tabCoordinator.publishReady({ wsUrl: targetUrl, connectedAt: Date.now(), generation });
      }
      connectCallBack && connectCallBack();
      return;
    }
    if (acknowledged) {
      lastMessageAt = Date.now();
		if (isHeartbeatPongCommand(sendInfo.cmd)) {
			heartCheck.acknowledge();
			return;
		}
		if (messageCallBack) {
			try {
				messageCallBack(sendInfo.cmd, sendInfo.data);
			} catch (error) {
				lastError = error || 'message-handler-failed';
				console.error('[WS_MESSAGE_HANDLER_FAILED]', error);
				heartCheck.forceClose('message-handler-failed');
			}
		}
		if (tabCoordinator && tabCoordinator.isLeader()) {
			tabCoordinator.publishMessage({ cmd: sendInfo.cmd, data: sendInfo.data });
		}
    }
  };

  websock.onerror = (event) => {
    if (generation !== connectionGeneration) return;
    lastError = event || 'socket-error';
    if (!acknowledged) {
      failover(opened ? 'socket-error-before-login' : 'connect-error', event);
      return;
    }
    clearTimeout(socketErrorTimer);
    socketErrorTimer = setTimeout(() => {
      if (!attemptFinished && websock && websock.readyState !== WebSocket.CLOSED) {
        heartCheck.forceClose('socket-error-after-login');
      }
    }, 1000);
  };

  websock.onclose = (event) => {
    if (generation !== connectionGeneration) return;
    const closeEvent = event || { code: 1006, reason: '' };
    const manualClose = closeEvent.code === 3000;
    clearAttemptTimer();
    clearForcedCloseTimer();
    clearStableConnectionTimer();
    heartCheck.clear();
    cleanupSocket();
    isConnect = false;
    isConnecting = false;
    loginAckReceived = false;
    lastCloseAt = Date.now();
    lastCloseCode = Number(closeEvent.code || 1006);
    lastCloseReason = String(closeEvent.reason || '').trim();
    lastCloseWasClean = !!closeEvent.wasClean;
    lastRetryAfterMs = parseWebSocketRetryAfterMs(closeEvent);
    if (!manualClose) {
      lastError = lastCloseReason || `socket-closed-${lastCloseCode}`;
    }
    if (attemptFinished) return;
    attemptFinished = true;
    if (!manualClose && !acknowledged) {
      const endpointFailoverAllowed = shouldFailoverWebSocketEndpoint(closeEvent, acknowledged);
      if (endpointFailoverAllowed && index < candidates.length - 1) {
        isConnecting = true;
        tryConnect(candidates, accessToken, index + 1, generation);
        return;
      }
      if (!endpointFailoverAllowed) {
        if (tabCoordinator && tabCoordinator.isLeader()) {
          tabCoordinator.publishClose({ ...closeEvent, wsUrl: targetUrl });
        }
        notifyClose({ ...closeEvent, wsUrl: targetUrl });
        return;
      }
      notifyCloseAfterEndpointRefresh('ws-all-candidates-failed', { ...closeEvent, wsUrl: targetUrl }, generation);
      return;
    }
    if (!manualClose && tabCoordinator && tabCoordinator.isLeader()) {
      tabCoordinator.publishClose({ ...closeEvent, wsUrl: targetUrl });
    }
    notifyClose({ ...closeEvent, wsUrl: targetUrl });
  };
};

const connectTransport = (wsurl, accessToken) => {
  if (isConnect || isConnecting) return;
  clearTimeout(reconnectTimer);
  reconnectTimer = null;
  const generation = ++connectionGeneration;
  const preferredUrl = wsurl || getRuntimeWsPrimaryUrl();
  lastConnectUrl = preferredUrl;
  lastAccessToken = resolveLatestAccessToken(accessToken);
  const candidates = buildWsCandidates(preferredUrl);
  if (!candidates.length) {
    lastError = 'no-ws-candidate';
    connectAfterEndpointRefresh('no-ws-candidate', generation, lastAccessToken);
    return;
  }
  tryConnect(candidates, lastAccessToken, 0, generation);
};

const connect = (wsurl, accessToken) => {
  lastConnectUrl = wsurl || lastConnectUrl || getRuntimeWsPrimaryUrl();
  lastAccessToken = resolveLatestAccessToken(accessToken || lastAccessToken);
  coordinationRequested = true;
  const coordinator = ensureTabCoordinator(lastAccessToken);
  if (coordinator && coordinator.isFollower()) {
    isConnecting = true;
    return;
  }
  connectTransport(lastConnectUrl, lastAccessToken);
};

const reconnect = (wsurl, accessToken) => {
  if (isConnect || isConnecting) return;
  if (reconnectTimer) return;
  lastConnectUrl = wsurl || lastConnectUrl || getRuntimeWsPrimaryUrl();
  lastAccessToken = resolveLatestAccessToken(accessToken || lastAccessToken);
  const coordinator = ensureTabCoordinator(lastAccessToken);
  if (coordinator && coordinator.isFollower()) {
    isConnecting = true;
    coordinator.evaluate();
    return;
  }
  clearTimeout(reconnectTimer);
  const reconnectDelay = reconnectCohortDelay(reconnectAttempts, {
    baseDelay: RECONNECT_BASE_DELAY,
    maxDelay: RECONNECT_MAX_DELAY,
    minimumDelay: lastRetryAfterMs
  });
  reconnectAttempts += 1;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect(lastConnectUrl, lastAccessToken);
  }, reconnectDelay);
};

const close = (code = 3000) => {
  const terminalClose = Number(code) === 3000;
  if (terminalClose && tabCoordinator) {
    coordinationRequested = false;
    tabCoordinator.stop();
    tabCoordinator = null;
    tabCoordinatorScope = '';
  }
  connectionGeneration += 1;
  clearTimeout(reconnectTimer);
  reconnectTimer = null;
  clearForcedCloseTimer();
  clearStableConnectionTimer();
  clearActiveAttempt();
  heartCheck.clear();
  isConnecting = false;
  loginAckReceived = false;
  lastAccessToken = '';
  lastRetryAfterMs = 0;
  reconnectAttempts = 0;
  lastCloseAt = Date.now();
  if (!websock) {
    isConnect = false;
    return;
  }
  disposeSocket(code, 'manual-close');
  isConnect = false;
};

const SEND_MAX_RETRY = 10;
const sendMessageTransport = (agentData, retryCount = 0, generation = connectionGeneration) => {
  if (generation !== connectionGeneration) {
    return;
  }
  if (isConnect && websock && websock.readyState === WebSocket.OPEN) {
    websock.send(JSON.stringify(agentData));
    return;
  }
  if (retryCount >= SEND_MAX_RETRY) {
    console.warn('[WS] sendMessage dropped after max retries', agentData);
    return;
  }
  setTimeout(() => sendMessageTransport(agentData, retryCount + 1, generation), 1000);
};

const sendMessage = (agentData, retryCount = 0, generation = connectionGeneration) => {
  if (tabCoordinator && tabCoordinator.isFollower()) {
    tabCoordinator.send(agentData);
    return;
  }
  sendMessageTransport(agentData, retryCount, generation);
};

const probeConnection = () => {
  if (tabCoordinator && tabCoordinator.isFollower()) {
    return tabCoordinator.probe();
  }
  if (!isConnect || !loginAckReceived || isConnecting || heartCheck.responseTimer) {
    return false;
  }
  return heartCheck.send();
};

const getStats = () => ({
  generation: connectionGeneration,
  connected: isConnect,
  ready: isConnect && loginAckReceived,
  connecting: isConnecting,
  reconnectPending: !!reconnectTimer,
  reconnectAttempts,
  currentWsUrl: activeWsUrl,
  lastConnectAt,
  lastMessageAt,
  lastPongAt,
  lastCloseAt,
  lastCloseCode,
  lastCloseReason,
  lastCloseWasClean,
  lastRetryAfterMs,
  tabRole: tabCoordinator ? tabCoordinator.role() : 'standalone',
  lastError
});

const onConnect = (callback) => {
  connectCallBack = callback;
};

const onMessage = (callback) => {
  messageCallBack = callback;
};

const onClose = (callback) => {
  closeCallBack = callback;
};

const getCurrentWsUrl = () => activeWsUrl || resolveWsUrl(lastConnectUrl || getRuntimeWsPrimaryUrl());

export {
  connect,
  reconnect,
  close,
  sendMessage,
  probeConnection,
  getStats,
  onConnect,
  onMessage,
  onClose,
  getCurrentWsUrl
};
