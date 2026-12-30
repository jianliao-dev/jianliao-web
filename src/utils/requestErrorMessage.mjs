export const REQUEST_ERROR_CONTEXT = Object.freeze({
	LOGIN: 'login'
});

const LOGIN_ROUTE_ERROR_STATUS = new Set([404, 405]);
const LOGIN_SERVICE_ERROR_STATUS = new Set([408, 500, 501, 502, 503, 504, 521, 522, 523, 524]);
const GENERIC_RETRY_STATUS = new Set([404, 500, 502, 503, 504, 521, 522, 523, 524]);

export const shouldPreferContextualTransportMessage = ({ status = 0, context = '' } = {}) => {
	const statusCode = Number(status || 0);
	return context === REQUEST_ERROR_CONTEXT.LOGIN
		&& (LOGIN_ROUTE_ERROR_STATUS.has(statusCode) || LOGIN_SERVICE_ERROR_STATUS.has(statusCode));
};

export const resolveTransportErrorMessage = ({ status = 0, context = '' } = {}) => {
	const statusCode = Number(status || 0);

	if (context === REQUEST_ERROR_CONTEXT.LOGIN) {
		if (!statusCode) {
			return '无法连接登录服务器，请检查网络或服务器地址';
		}
		if (LOGIN_ROUTE_ERROR_STATUS.has(statusCode)) {
			return '当前服务器暂时无法登录，请检查服务器地址或稍后再试';
		}
		if (statusCode === 429) {
			return '登录操作过于频繁，请稍后再试';
		}
		if (statusCode === 403) {
			return '登录请求被安全策略拦截，请稍后再试';
		}
		if (LOGIN_SERVICE_ERROR_STATUS.has(statusCode)) {
			return '登录服务暂时不可用，请稍后再试';
		}
		return '登录失败，请稍后再试';
	}

	if (!statusCode) {
		return '网络异常，请检查连接或稍后再试';
	}
	if (statusCode === 405) {
		return '请求方法不正确';
	}
	if (statusCode === 403) {
		return '请求被安全策略拦截，请稍后再试';
	}
	if (GENERIC_RETRY_STATUS.has(statusCode)) {
		return '请稍后再试';
	}
	if (statusCode === 501) {
		return '当前功能暂不可用';
	}
	return '请求失败，请稍后再试';
};
