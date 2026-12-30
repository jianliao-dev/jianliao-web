const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const home = fs.readFileSync(path.join(root, 'src/view/Home.vue'), 'utf8');
const userStore = fs.readFileSync(path.join(root, 'src/store/userStore.js'), 'utf8');
const httpRequest = fs.readFileSync(path.join(root, 'src/api/httpRequest.js'), 'utf8');
const chatBox = fs.readFileSync(path.join(root, 'src/components/chat/ChatBox.vue'), 'utf8');

const requireText = (source, text, message) => {
	if (!source.includes(text)) throw new Error(message);
};

requireText(home, 'initPromise: null', 'home initialization is not single-flight');
requireText(home, 'scheduleInitRetry(errors = [])', 'startup retry cannot classify HTTP 429 failures');
requireText(home, 'retryAfterMs: failureProfile.retryAfterMs', 'startup retry ignores Retry-After');
requireText(home, 'this.initPromise || Promise.resolve()', 'concurrent startup callers do not join the active run');
requireText(userStore, 'userLoadPromise', '/user/self requests are not single-flight');
requireText(httpRequest, 'getActiveRateLimitCooldown', 'HTTP requests do not honor a shared client cooldown');
requireText(httpRequest, 'recordRateLimitCooldown', 'HTTP 429 responses do not open a client cooldown');
requireText(chatBox, 'retryAfterMs: failureProfile.retryAfterMs', 'read receipts ignore Retry-After');

console.log('startup recovery wiring check passed');
