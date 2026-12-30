import http from './httpRequest.js'

class RtcPrivateApi {
}

function withCallId(url, chatId) {
	if (chatId === null || chatId === undefined || chatId === '') {
		return url;
	}
	return `${url}&chatId=${encodeURIComponent(chatId)}`;
}

RtcPrivateApi.prototype.setup = function (uid, mode) {
	return http({
		url: `/webrtc/private/setup?uid=${uid}&mode=${mode}`,
		method: 'post'
	})
}

RtcPrivateApi.prototype.accept = function (uid, chatId) {
	return http({
		url: withCallId(`/webrtc/private/accept?uid=${uid}`, chatId),
		method: 'post'
	})
}


RtcPrivateApi.prototype.handup = function (uid, chatId) {
	return http({
		url: withCallId(`/webrtc/private/handup?uid=${uid}`, chatId),
		method: 'post'
	})
}

RtcPrivateApi.prototype.cancel = function (uid, chatId) {
	return http({
		url: withCallId(`/webrtc/private/cancel?uid=${uid}`, chatId),
		method: 'post'
	})
}

RtcPrivateApi.prototype.reject = function (uid, chatId) {
	return http({
		url: withCallId(`/webrtc/private/reject?uid=${uid}`, chatId),
		method: 'post'
	})
}

RtcPrivateApi.prototype.failed = function (uid, reason, chatId) {
	return http({
		url: withCallId(`/webrtc/private/failed?uid=${uid}&reason=${encodeURIComponent(reason || '')}`, chatId),
		method: 'post'
	})
}

RtcPrivateApi.prototype.offer = function (uid, offer, chatId) {
	return http({
		url: withCallId(`/webrtc/private/offer?uid=${uid}`, chatId),
		method: 'post',
		data: JSON.stringify(offer),
		headers: {
			'Content-Type': 'application/json; charset=utf-8'
		}
	});
}

RtcPrivateApi.prototype.answer = function (uid, answer, chatId) {
	return http({
		url: withCallId(`/webrtc/private/answer?uid=${uid}`, chatId),
		method: 'post',
		data: JSON.stringify(answer),
		headers: {
			'Content-Type': 'application/json; charset=utf-8'
		}
	});
}

RtcPrivateApi.prototype.sendCandidate = function (uid, candidate, chatId) {
	return http({
		url: withCallId(`/webrtc/private/candidate?uid=${uid}`, chatId),
		method: 'post',
		data: JSON.stringify(candidate),
		headers: {
			'Content-Type': 'application/json; charset=utf-8'
		}
	});
}

RtcPrivateApi.prototype.heartbeat = function (uid, chatId) {
	return http({
		url: withCallId(`/webrtc/private/heartbeat?uid=${uid}`, chatId),
		method: 'post'
	})
}

export default RtcPrivateApi;
