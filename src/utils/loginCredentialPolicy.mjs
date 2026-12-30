export const LOGIN_CREDENTIAL_RUNTIME = Object.freeze({
	WEB: 'web',
	ELECTRON: 'electron'
});

export const LOGIN_CREDENTIAL_REASON = Object.freeze({
	INSECURE_CONTEXT: 'insecure_context',
	UNSUPPORTED: 'unsupported',
	SECURE_STORAGE_UNAVAILABLE: 'secure_storage_unavailable',
	REQUEST_NOT_ALLOWED: 'request_not_allowed',
	TIMEOUT: 'timeout',
	USER_CANCELLED: 'user_cancelled',
	INVALID_INPUT: 'invalid_input',
	STORE_FAILED: 'store_failed'
});

export const availableLoginCredentialCapability = (runtime) => ({
	available: true,
	runtime,
	reason: ''
});

export const unavailableLoginCredentialCapability = (runtime, reason) => ({
	available: false,
	runtime,
	reason
});

export const resolveBrowserLoginCredentialCapability = ({
	secureContext = false,
	passwordCredentialSupported = false,
	credentialsGetSupported = false,
	credentialsStoreSupported = false
} = {}) => {
	if (!secureContext) {
		return unavailableLoginCredentialCapability(
			LOGIN_CREDENTIAL_RUNTIME.WEB,
			LOGIN_CREDENTIAL_REASON.INSECURE_CONTEXT
		);
	}
	if (!passwordCredentialSupported || !credentialsGetSupported || !credentialsStoreSupported) {
		return unavailableLoginCredentialCapability(
			LOGIN_CREDENTIAL_RUNTIME.WEB,
			LOGIN_CREDENTIAL_REASON.UNSUPPORTED
		);
	}
	return availableLoginCredentialCapability(LOGIN_CREDENTIAL_RUNTIME.WEB);
};

export const resolveLoginCredentialCapabilityHint = ({ runtime, reason } = {}) => {
	if (runtime === LOGIN_CREDENTIAL_RUNTIME.WEB && reason === LOGIN_CREDENTIAL_REASON.INSECURE_CONTEXT) {
		return '当前页面不是 HTTPS 安全环境，无法使用“记住密码”和“自动登录”；可使用浏览器自带的密码管理功能。';
	}
	if (runtime === LOGIN_CREDENTIAL_RUNTIME.WEB && reason === LOGIN_CREDENTIAL_REASON.UNSUPPORTED) {
		return '当前浏览器不支持应用内安全保存密码；可使用浏览器自带的密码管理功能。';
	}
	if (runtime === LOGIN_CREDENTIAL_RUNTIME.ELECTRON
		&& reason === LOGIN_CREDENTIAL_REASON.SECURE_STORAGE_UNAVAILABLE) {
		return '当前系统安全凭据存储不可用，暂时无法使用“记住密码”和“自动登录”。';
	}
	if (runtime === LOGIN_CREDENTIAL_RUNTIME.ELECTRON
		&& reason === LOGIN_CREDENTIAL_REASON.REQUEST_NOT_ALLOWED) {
		return '客户端安全校验未通过，暂时无法保存密码；请重新打开客户端后再试。';
	}
	if (runtime === LOGIN_CREDENTIAL_RUNTIME.ELECTRON) {
		return '系统安全凭据存储暂时不可用，无法使用“记住密码”和“自动登录”。';
	}
	return '安全凭据存储暂时不可用，无法使用“记住密码”和“自动登录”。';
};

export const resolveLoginCredentialSaveMessage = ({ runtime, reason } = {}) => {
	if (runtime === LOGIN_CREDENTIAL_RUNTIME.ELECTRON) {
		if (reason === LOGIN_CREDENTIAL_REASON.SECURE_STORAGE_UNAVAILABLE) {
			return '登录成功，但系统安全凭据存储不可用，密码未保存';
		}
		return '登录成功，但客户端未能安全保存密码，请重新打开客户端后再试';
	}
	if (reason === LOGIN_CREDENTIAL_REASON.INSECURE_CONTEXT) {
		return '登录成功，但当前页面不是 HTTPS 安全环境，密码未保存';
	}
	if (reason === LOGIN_CREDENTIAL_REASON.UNSUPPORTED) {
		return '登录成功，但当前浏览器不支持应用内安全保存密码';
	}
	if (reason === LOGIN_CREDENTIAL_REASON.USER_CANCELLED) {
		return '登录成功，但浏览器未保存密码';
	}
	return '登录成功，但浏览器未能安全保存密码，可使用浏览器自带的密码管理功能';
};
