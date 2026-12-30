import {
	LOGIN_CREDENTIAL_REASON,
	LOGIN_CREDENTIAL_RUNTIME,
	availableLoginCredentialCapability,
	resolveBrowserLoginCredentialCapability,
	unavailableLoginCredentialCapability
} from '../utils/loginCredentialPolicy.mjs';

const REMEMBER_PASSWORD_KEY = 'rememberPassword';
const AUTO_LOGIN_KEY = 'isAutoLogin';
const CREDENTIAL_COMPANY_KEY = 'loginCredentialCompanyCode';
const CREDENTIAL_SCOPE_MAP_KEY = 'loginCredentialScopeMapV1';
const ACCOUNT_HISTORY_KEY = 'loginAccountHistoryV1';
const AUTO_LOGIN_ATTEMPT_KEY = 'loginAutoAttemptAt';
const AUTO_LOGIN_MIN_INTERVAL = 60 * 1000;
const CREDENTIAL_TIMEOUT = 5000;
const MAX_ACCOUNT_HISTORY = 5;
const CREDENTIAL_WARNING_KEY_PREFIX = 'loginCredentialWarningV1';

const readLocalBoolean = (key) => {
	try {
		const value = String(localStorage.getItem(key) || '').toLowerCase();
		return value === '1' || value === 'true';
	} catch (error) {
		return false;
	}
};

const writeLocalBoolean = (key, value) => {
	try {
		localStorage.setItem(key, value ? '1' : '0');
	} catch (error) {
		return false;
	}
	return true;
};

const withTimeout = (promise, timeout = CREDENTIAL_TIMEOUT) => new Promise((resolve, reject) => {
	const timer = setTimeout(() => resolve(null), timeout);
	Promise.resolve(promise).then((value) => {
		clearTimeout(timer);
		resolve(value);
	}, (error) => {
		clearTimeout(timer);
		reject(error);
	});
});

const withTimeoutResult = (promise, timeout = CREDENTIAL_TIMEOUT) => new Promise((resolve) => {
	const timer = setTimeout(() => resolve({ timedOut: true, value: null, error: null }), timeout);
	Promise.resolve(promise).then((value) => {
		clearTimeout(timer);
		resolve({ timedOut: false, value, error: null });
	}, (error) => {
		clearTimeout(timer);
		resolve({ timedOut: false, value: null, error });
	});
});

const normalizeCredential = (credential = {}) => ({
	userName: String(credential.userName || credential.id || '').trim(),
	password: String(credential.password || ''),
	companyCode: String(credential.companyCode || '').trim()
});

const normalizeAccount = (account = {}) => ({
	userName: String(account.userName || '').trim().slice(0, 128),
	companyCode: String(account.companyCode || '').trim().slice(0, 128),
	companyName: String(account.companyName || '').trim().slice(0, 128),
	lastLoginAt: Math.max(0, Number(account.lastLoginAt) || 0),
	rememberPassword: !!account.rememberPassword,
	autoLogin: !!account.rememberPassword && !!account.autoLogin
});

const getAccountKey = (account = {}) => {
	const normalized = normalizeAccount(account);
	return encodeURIComponent(normalized.companyCode.toUpperCase()) + '::' + encodeURIComponent(normalized.userName);
};

const getCredentialScopeKey = (userName = '') => encodeURIComponent(String(userName || '').trim());

const readAccountHistory = () => {
	try {
		const parsed = JSON.parse(localStorage.getItem(ACCOUNT_HISTORY_KEY) || '[]');
		if (!Array.isArray(parsed)) return [];
		const unique = new Map();
		parsed.forEach((item) => {
			const normalized = normalizeAccount(item);
			if (normalized.userName) unique.set(getAccountKey(normalized), normalized);
		});
		return Array.from(unique.values())
			.sort((left, right) => right.lastLoginAt - left.lastLoginAt)
			.slice(0, MAX_ACCOUNT_HISTORY);
	} catch (error) {
		return [];
	}
};

const writeAccountHistory = (history = []) => {
	try {
		localStorage.setItem(ACCOUNT_HISTORY_KEY, JSON.stringify(history.slice(0, MAX_ACCOUNT_HISTORY)));
		return true;
	} catch (error) {
		return false;
	}
};

const readCredentialScopeMap = () => {
	try {
		const parsed = JSON.parse(localStorage.getItem(CREDENTIAL_SCOPE_MAP_KEY) || '{}');
		return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
	} catch (error) {
		return {};
	}
};

const writeCredentialScopeMap = (scopeMap = {}) => {
	try {
		localStorage.setItem(CREDENTIAL_SCOPE_MAP_KEY, JSON.stringify(scopeMap));
		return true;
	} catch (error) {
		return false;
	}
};

const getElectronApi = () => {
	if (typeof window === 'undefined' || !window.electronAPI || typeof window.electronAPI.invoke !== 'function') {
		return null;
	}
	return window.electronAPI;
};

const getBrowserCredentialCapability = () => {
	const currentWindow = typeof window === 'undefined' ? null : window;
	const currentNavigator = typeof navigator === 'undefined' ? null : navigator;
	const credentials = currentNavigator && currentNavigator.credentials;
	return resolveBrowserLoginCredentialCapability({
		secureContext: !!(currentWindow && currentWindow.isSecureContext),
		passwordCredentialSupported: !!(currentWindow && typeof currentWindow.PasswordCredential === 'function'),
		credentialsGetSupported: !!(credentials && typeof credentials.get === 'function'),
		credentialsStoreSupported: !!(credentials && typeof credentials.store === 'function')
	});
};

const getBrowserCredentialApi = () => {
	const capability = getBrowserCredentialCapability();
	if (!capability.available || typeof navigator === 'undefined') return null;
	return navigator.credentials;
};

export const getLoginCredentialCapability = async () => {
	const electronApi = getElectronApi();
	if (!electronApi) return getBrowserCredentialCapability();
	const response = await withTimeoutResult(Promise.resolve().then(() => electronApi.invoke('loginCredentialStatus')));
	if (response.timedOut) {
		return unavailableLoginCredentialCapability(
			LOGIN_CREDENTIAL_RUNTIME.ELECTRON,
			LOGIN_CREDENTIAL_REASON.TIMEOUT
		);
	}
	if (response.error || !response.value || !response.value.ok) {
		return unavailableLoginCredentialCapability(
			LOGIN_CREDENTIAL_RUNTIME.ELECTRON,
			(response.value && response.value.reason) || LOGIN_CREDENTIAL_REASON.REQUEST_NOT_ALLOWED
		);
	}
	if (!response.value.available) {
		return unavailableLoginCredentialCapability(
			LOGIN_CREDENTIAL_RUNTIME.ELECTRON,
			response.value.reason || LOGIN_CREDENTIAL_REASON.SECURE_STORAGE_UNAVAILABLE
		);
	}
	return availableLoginCredentialCapability(LOGIN_CREDENTIAL_RUNTIME.ELECTRON);
};

export const claimLoginCredentialWarning = ({ runtime = '', reason = '' } = {}) => {
	try {
		const warningKey = `${CREDENTIAL_WARNING_KEY_PREFIX}:${runtime}:${reason}`;
		if (sessionStorage.getItem(warningKey)) return false;
		sessionStorage.setItem(warningKey, '1');
		return true;
	} catch (error) {
		return true;
	}
};

export const getLoginAccountHistory = ({ companyCode } = {}) => {
	const expectedCompanyCode = String(companyCode || '').trim().toUpperCase();
	return readAccountHistory().filter((account) => account.companyCode.toUpperCase() === expectedCompanyCode);
};

export const recordLoginAccount = (account = {}) => {
	const normalized = normalizeAccount({ ...account, lastLoginAt: account.lastLoginAt || Date.now() });
	if (!normalized.userName) return { account: null, evicted: [] };
	const history = readAccountHistory();
	const accountKey = getAccountKey(normalized);
	const existing = history.find((item) => getAccountKey(item) === accountKey);
	const merged = normalizeAccount({ ...existing, ...normalized });
	const nextHistory = [merged, ...history.filter((item) => getAccountKey(item) !== accountKey)];
	const evicted = nextHistory.slice(MAX_ACCOUNT_HISTORY);
	writeAccountHistory(nextHistory);
	return { account: merged, evicted };
};

export const removeLoginAccount = (account = {}) => {
	const accountKey = getAccountKey(account);
	const history = readAccountHistory();
	const nextHistory = history.filter((item) => getAccountKey(item) !== accountKey);
	writeAccountHistory(nextHistory);
	return history.length !== nextHistory.length;
};

export const clearLoginAccountHistory = ({ companyCode } = {}) => {
	const expectedCompanyCode = String(companyCode || '').trim().toUpperCase();
	const history = readAccountHistory();
	const removed = history.filter((account) => account.companyCode.toUpperCase() === expectedCompanyCode);
	writeAccountHistory(history.filter((account) => account.companyCode.toUpperCase() !== expectedCompanyCode));
	return removed;
};

export const getLoginPreferences = (account = {}) => {
	const normalized = normalizeAccount(account);
	const history = readAccountHistory();
	const matched = normalized.userName
		? history.find((item) => getAccountKey(item) === getAccountKey(normalized))
		: null;
	if (matched) {
		return {
			rememberPassword: matched.rememberPassword,
			autoLogin: matched.autoLogin
		};
	}
	if (history.length > 0) {
		const legacyUserName = String(localStorage.getItem('username') || '').trim();
		const legacyCompanyCode = String(localStorage.getItem(CREDENTIAL_COMPANY_KEY)
			|| localStorage.getItem('companyCode') || '').trim();
		if (!normalized.userName || normalized.userName !== legacyUserName
			|| normalized.companyCode.toUpperCase() !== legacyCompanyCode.toUpperCase()) {
			return { rememberPassword: false, autoLogin: false };
		}
	}
	const rememberPassword = readLocalBoolean(REMEMBER_PASSWORD_KEY);
	return {
		rememberPassword,
		autoLogin: rememberPassword && readLocalBoolean(AUTO_LOGIN_KEY)
	};
};

export const saveLoginPreferences = ({ rememberPassword = false, autoLogin = false, userName = '', companyCode = '' } = {}) => {
	const shouldRemember = !!rememberPassword;
	writeLocalBoolean(REMEMBER_PASSWORD_KEY, shouldRemember);
	writeLocalBoolean(AUTO_LOGIN_KEY, shouldRemember && !!autoLogin);
	const normalized = normalizeAccount({ userName, companyCode });
	if (!normalized.userName) return;
	const history = readAccountHistory();
	const accountKey = getAccountKey(normalized);
	const matched = history.find((item) => getAccountKey(item) === accountKey);
	if (!matched) return;
	writeAccountHistory(history.map((item) => getAccountKey(item) === accountKey
		? normalizeAccount({ ...item, rememberPassword: shouldRemember, autoLogin: shouldRemember && !!autoLogin })
		: item));
};

export const disableAutoLogin = (account = {}) => {
	writeLocalBoolean(AUTO_LOGIN_KEY, false);
	const preferences = getLoginPreferences(account);
	saveLoginPreferences({
		...account,
		rememberPassword: preferences.rememberPassword,
		autoLogin: false
	});
};

export const disableAllAutoLogins = () => {
	writeLocalBoolean(AUTO_LOGIN_KEY, false);
	writeAccountHistory(readAccountHistory().map((account) => normalizeAccount({ ...account, autoLogin: false })));
};

export const saveLoginCredentialWithResult = async (credential = {}) => {
	const normalized = normalizeCredential(credential);
	const electronApi = getElectronApi();
	const runtime = electronApi ? LOGIN_CREDENTIAL_RUNTIME.ELECTRON : LOGIN_CREDENTIAL_RUNTIME.WEB;
	if (!normalized.userName || !normalized.password) {
		return { ok: false, runtime, reason: LOGIN_CREDENTIAL_REASON.INVALID_INPUT };
	}

	if (electronApi) {
		const response = await withTimeoutResult(Promise.resolve().then(() => electronApi.invoke('loginCredentialStore', normalized)));
		if (response.timedOut) {
			return { ok: false, runtime, reason: LOGIN_CREDENTIAL_REASON.TIMEOUT };
		}
		if (response.error || !response.value || !response.value.ok) {
			return {
				ok: false,
				runtime,
				reason: (response.value && response.value.reason) || LOGIN_CREDENTIAL_REASON.STORE_FAILED
			};
		}
		return { ok: true, runtime, reason: '' };
	}

	const capability = getBrowserCredentialCapability();
	if (!capability.available) return { ok: false, ...capability };
	try {
		const passwordCredential = new window.PasswordCredential({
			id: normalized.userName,
			name: normalized.userName,
			password: normalized.password
		});
		const response = await withTimeoutResult(navigator.credentials.store(passwordCredential));
		if (response.timedOut) {
			return { ok: false, runtime, reason: LOGIN_CREDENTIAL_REASON.TIMEOUT };
		}
		if (response.error) {
			return {
				ok: false,
				runtime,
				reason: response.error.name === 'NotAllowedError'
					? LOGIN_CREDENTIAL_REASON.USER_CANCELLED
					: LOGIN_CREDENTIAL_REASON.STORE_FAILED
			};
		}
		localStorage.setItem(CREDENTIAL_COMPANY_KEY, normalized.companyCode);
		const scopeMap = readCredentialScopeMap();
		scopeMap[getCredentialScopeKey(normalized.userName)] = normalized.companyCode;
		writeCredentialScopeMap(scopeMap);
		return { ok: true, runtime, reason: '' };
	} catch (error) {
		return {
			ok: false,
			runtime,
			reason: error && error.name === 'NotAllowedError'
				? LOGIN_CREDENTIAL_REASON.USER_CANCELLED
				: LOGIN_CREDENTIAL_REASON.STORE_FAILED
		};
	}
};

export const saveLoginCredential = async (credential = {}) => {
	const result = await saveLoginCredentialWithResult(credential);
	return result.ok;
};

export const loadLoginCredential = async (account = {}) => {
	const expected = normalizeAccount(account);
	const electronApi = getElectronApi();
	if (electronApi) {
		try {
			const result = await withTimeout(electronApi.invoke('loginCredentialLoad', expected));
			return result && result.ok ? normalizeCredential(result.credential) : null;
		} catch (error) {
			return null;
		}
	}

	const credentialApi = getBrowserCredentialApi();
	if (!credentialApi) return null;
	try {
		const credential = await withTimeout(credentialApi.get({ password: true, mediation: 'optional' }));
		if (!credential || credential.type !== 'password') return null;
		if (expected.userName && String(credential.id || '').trim() !== expected.userName) return null;
		const scopeMap = readCredentialScopeMap();
		const legacyCompanyCode = localStorage.getItem(CREDENTIAL_COMPANY_KEY) || '';
		const credentialCompanyCode = String(scopeMap[getCredentialScopeKey(credential.id)] || legacyCompanyCode).trim();
		if (credentialCompanyCode.toUpperCase() !== expected.companyCode.toUpperCase()) return null;
		return normalizeCredential({
			userName: credential.id,
			password: credential.password,
			companyCode: credentialCompanyCode
		});
	} catch (error) {
		return null;
	}
};

export const clearLoginCredential = async (account = {}) => {
	const normalized = normalizeAccount(account);
	const clearAll = !normalized.userName;
	let localStorageCleared = true;
	try {
		const scopeMap = readCredentialScopeMap();
		if (clearAll) {
			localStorage.removeItem(CREDENTIAL_COMPANY_KEY);
			localStorage.removeItem(CREDENTIAL_SCOPE_MAP_KEY);
		} else {
			const scopeKey = getCredentialScopeKey(normalized.userName);
			if (String(scopeMap[scopeKey] || '').toUpperCase() === normalized.companyCode.toUpperCase()) {
				delete scopeMap[scopeKey];
				writeCredentialScopeMap(scopeMap);
			}
			if (String(localStorage.getItem(CREDENTIAL_COMPANY_KEY) || '').toUpperCase() === normalized.companyCode.toUpperCase()) {
				localStorage.removeItem(CREDENTIAL_COMPANY_KEY);
			}
		}
	} catch (error) {
		localStorageCleared = false;
	}

	const electronApi = getElectronApi();
	if (electronApi) {
		try {
			const result = await withTimeout(electronApi.invoke('loginCredentialClear', clearAll ? null : normalized));
			return localStorageCleared && !!(result && result.ok);
		} catch (error) {
			return false;
		}
	}

	const credentialApi = getBrowserCredentialApi();
	if (clearAll && credentialApi && typeof credentialApi.preventSilentAccess === 'function') {
		try {
			await withTimeout(credentialApi.preventSilentAccess());
		} catch (error) {
			return false;
		}
	}
	return localStorageCleared;
};

export const replaceLoginAccountIdentity = async ({ oldUserName = '', newUserName = '', password = '', companyCode = '', companyName = '' } = {}) => {
	const oldAccount = normalizeAccount({ userName: oldUserName, companyCode });
	const newAccount = normalizeAccount({ userName: newUserName, companyCode, companyName });
	if (!oldAccount.userName || !newAccount.userName) return false;
	if (getAccountKey(oldAccount) === getAccountKey(newAccount)) return true;
	const oldHistory = readAccountHistory().find((item) => getAccountKey(item) === getAccountKey(oldAccount));
	const oldPreferences = getLoginPreferences(oldAccount);
	const credentialCleared = await clearLoginCredential(oldAccount);
	let rememberPassword = false;
	let autoLogin = false;
	if (oldPreferences.rememberPassword && password) {
		rememberPassword = await saveLoginCredential({ ...newAccount, password });
		autoLogin = rememberPassword && oldPreferences.autoLogin;
	}
	removeLoginAccount(oldAccount);
	const historyResult = recordLoginAccount({
		...oldHistory,
		...newAccount,
		rememberPassword,
		autoLogin,
		lastLoginAt: Date.now()
	});
	for (const evictedAccount of historyResult.evicted) {
		await clearLoginCredential(evictedAccount);
	}
	saveLoginPreferences({ ...newAccount, rememberPassword, autoLogin });
	return credentialCleared && (!oldPreferences.rememberPassword || rememberPassword);
};

export const updateRememberedLoginPassword = async ({ userName = '', password = '', companyCode = '' } = {}) => {
	const account = normalizeAccount({ userName, companyCode });
	if (!account.userName || !password) return false;
	const preferences = getLoginPreferences(account);
	if (!preferences.rememberPassword) return true;
	const saved = await saveLoginCredential({ ...account, password });
	if (saved) return true;
	await clearLoginCredential(account);
	saveLoginPreferences({ ...account, rememberPassword: false, autoLogin: false });
	return false;
};

export const claimAutoLoginAttempt = (now = Date.now()) => {
	try {
		const lastAttemptAt = Number(sessionStorage.getItem(AUTO_LOGIN_ATTEMPT_KEY) || 0);
		if (lastAttemptAt > 0 && now - lastAttemptAt < AUTO_LOGIN_MIN_INTERVAL) {
			return false;
		}
		sessionStorage.setItem(AUTO_LOGIN_ATTEMPT_KEY, String(now));
		return true;
	} catch (error) {
		return false;
	}
};
