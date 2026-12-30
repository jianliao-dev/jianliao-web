const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const home = fs.readFileSync(path.join(root, 'src/view/Home.vue'), 'utf8');
const socket = fs.readFileSync(path.join(root, 'src/api/wssocket.js'), 'utf8');

const requireText = (source, text, message) => {
	if (!source.includes(text)) throw new Error(message);
};
const rejectText = (source, text, message) => {
	if (source.includes(text)) throw new Error(message);
};

requireText(home, "console.warn('[WS_CONNECTION_CLOSED]'", 'websocket close reason is not observable');
requireText(home, 'DEFAULT_RECONNECT_NOTICE_DELAY', 'transient disconnect notices are not delayed');
requireText(home, 'this.lastForegroundSyncAt = Date.now();', 'offline sync does not suppress duplicate foreground reconciliation');
requireText(home, 'this.reconnectRecoveryGeneration === reconnectGeneration',
	'same websocket generation can start duplicate recovery requests');
requireText(home, 'this.reconnectRecoveryPromise = recoveryPromise;',
	'websocket recovery promise is not retained for coalescing');
requireText(socket, 'lastCloseReason', 'websocket statistics omit the remote close reason');
requireText(socket, 'lastCloseCode', 'websocket statistics omit the remote close code');
requireText(socket, 'const RECONNECT_STABLE_WINDOW = 30000;', 'rapid successful handshakes still reset reconnect backoff immediately');
requireText(socket, 'scheduleReconnectAttemptReset(generation);', 'stable-connection backoff reset is not wired');
requireText(socket, 'isHeartbeatPongCommand(sendInfo.cmd)', 'business messages can still acknowledge websocket heartbeats');
requireText(socket, 'reconnectCohortDelay(', 'websocket reconnects do not use cohort-spreading jitter');
requireText(socket, 'createWebSocketTabCoordinator(', 'browser tabs can still create duplicate websocket sessions');
requireText(socket, 'parseWebSocketRetryAfterMs(closeEvent)', 'server recovery hints are not applied');
requireText(socket, 'shouldFailoverWebSocketEndpoint(closeEvent, acknowledged)',
	'server recovery hints can still be bypassed by websocket endpoint failover');
requireText(socket, 'closingSocket.close(3001, reason)', 'heartbeat timeout does not use a transient close code');
rejectText(socket, 'closingSocket.close(4001', 'heartbeat timeout is still misclassified as authentication failure');
requireText(home, 'if (!options.verifySession) {', 'ordinary websocket reconnect is still blocked by /user/self');
requireText(home, 'recoverWebSocketAuthentication({', 'authentication close does not use the dedicated recovery flow');
requireText(home, 'refreshAuthentication: () => this.$http.refreshAuthentication()',
	'websocket authentication rejection does not force an access token refresh');
requireText(home, 'verifySession: () => this.userStore.loadUser()',
	'websocket authentication recovery no longer verifies the refreshed session');
rejectText(home, 'this.$message.error("连接断开，正在尝试重新连接...")',
	'transient websocket closes still display an immediate error');

console.log('websocket recovery wiring check passed');
