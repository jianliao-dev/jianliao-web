import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
	LOGIN_CREDENTIAL_REASON,
	LOGIN_CREDENTIAL_RUNTIME,
	resolveBrowserLoginCredentialCapability,
	resolveLoginCredentialCapabilityHint,
	resolveLoginCredentialSaveMessage
} from '../src/utils/loginCredentialPolicy.mjs';

test('browser credential capability requires HTTPS and the complete credential API', () => {
	assert.deepEqual(resolveBrowserLoginCredentialCapability({
		secureContext: false,
		passwordCredentialSupported: true,
		credentialsGetSupported: true,
		credentialsStoreSupported: true
	}), {
		available: false,
		runtime: LOGIN_CREDENTIAL_RUNTIME.WEB,
		reason: LOGIN_CREDENTIAL_REASON.INSECURE_CONTEXT
	});

	assert.equal(resolveBrowserLoginCredentialCapability({
		secureContext: true,
		passwordCredentialSupported: false,
		credentialsGetSupported: true,
		credentialsStoreSupported: true
	}).reason, LOGIN_CREDENTIAL_REASON.UNSUPPORTED);

	assert.equal(resolveBrowserLoginCredentialCapability({
		secureContext: true,
		passwordCredentialSupported: true,
		credentialsGetSupported: true,
		credentialsStoreSupported: true
	}).available, true);
});

test('capability hints distinguish LAN HTTP, browser support and Electron secure storage', () => {
	assert.match(resolveLoginCredentialCapabilityHint({
		runtime: LOGIN_CREDENTIAL_RUNTIME.WEB,
		reason: LOGIN_CREDENTIAL_REASON.INSECURE_CONTEXT
	}), /HTTPS/);
	assert.match(resolveLoginCredentialCapabilityHint({
		runtime: LOGIN_CREDENTIAL_RUNTIME.WEB,
		reason: LOGIN_CREDENTIAL_REASON.UNSUPPORTED
	}), /浏览器/);
	assert.match(resolveLoginCredentialCapabilityHint({
		runtime: LOGIN_CREDENTIAL_RUNTIME.ELECTRON,
		reason: LOGIN_CREDENTIAL_REASON.SECURE_STORAGE_UNAVAILABLE
	}), /系统安全凭据存储/);
});

test('save failure messages are platform-specific and include the successful login outcome', () => {
	assert.match(resolveLoginCredentialSaveMessage({
		runtime: LOGIN_CREDENTIAL_RUNTIME.WEB,
		reason: LOGIN_CREDENTIAL_REASON.USER_CANCELLED
	}), /^登录成功/);
	assert.doesNotMatch(resolveLoginCredentialSaveMessage({
		runtime: LOGIN_CREDENTIAL_RUNTIME.ELECTRON,
		reason: LOGIN_CREDENTIAL_REASON.STORE_FAILED
	}), /浏览器/);
});

test('login wiring preflights capability and never falls back to plaintext password storage', () => {
	const login = readFileSync(new URL('../src/view/Login.vue', import.meta.url), 'utf8');
	const credential = readFileSync(new URL('../src/api/loginCredential.js', import.meta.url), 'utf8');

	assert.match(login, /credentialCapability\.available/);
	assert.match(login, /resolveLoginCredentialCapabilityHint/);
	assert.match(login, /saveLoginCredentialWithResult/);
	assert.doesNotMatch(login, /当前环境无法安全保存密码/);
	assert.doesNotMatch(credential, /localStorage\.setItem\([^\n]*password/i);
});
