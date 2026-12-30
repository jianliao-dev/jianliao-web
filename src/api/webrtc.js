
class ImWebRtc {
	constructor() {
		this.configuration = {}
		this.stream = null;
		this.peerConnection = null;
		this.pendingCandidates = [];
	}
}

ImWebRtc.prototype.isEnable = function () {
	window.RTCPeerConnection = window.RTCPeerConnection || window.webkitRTCPeerConnection || window
		.mozRTCPeerConnection;
	window.RTCSessionDescription = window.RTCSessionDescription || window.webkitRTCSessionDescription || window
		.mozRTCSessionDescription;
	window.RTCIceCandidate = window.RTCIceCandidate || window.webkitRTCIceCandidate || window
		.mozRTCIceCandidate;
	return !!window.RTCPeerConnection;
}

ImWebRtc.prototype.init = function (configuration) {
	this.configuration = configuration;
}

ImWebRtc.prototype.setupPeerConnection = function (callback) {
	this.peerConnection = new RTCPeerConnection(this.configuration);
	this.peerConnection.ontrack = (e) => {
		// 对方的视频流
		callback(e.streams[0]);
	};
}


ImWebRtc.prototype.setStream = function (stream) {
	if (this.stream) {
		this.peerConnection.removeStream(this.stream)
	}
	if (stream) {
		stream.getTracks().forEach((track) => {
			this.peerConnection.addTrack(track, stream);
		});
	}
	this.stream = stream;
}


ImWebRtc.prototype.onIcecandidate = function (callback) {
	this.peerConnection.onicecandidate = (event) => {
		// 追踪到候选信息
		if (event.candidate) {
			callback(event.candidate)
		}
	}
}

ImWebRtc.prototype.onStateChange = function (callback) {
	// 监听连接状态
	this.peerConnection.oniceconnectionstatechange = (event) => {
		let state = event.target.iceConnectionState;
		console.log("ICE连接状态变化: : " + state)
		callback(state)
	};
}

ImWebRtc.prototype.createOffer = function () {
	return this.peerConnection.createOffer({
		offerToReceiveAudio: true,
		offerToReceiveVideo: true
	}).then((offer) => this.peerConnection.setLocalDescription(offer).then(() => {
		return this.peerConnection.localDescription || offer;
	}));
}


ImWebRtc.prototype.createAnswer = function (offer) {
	return this.setRemoteDescription(offer).then(() => {
		return this.peerConnection.createAnswer({
			offerToReceiveAudio: true,
			offerToReceiveVideo: true
		});
	}).then((answer) => this.peerConnection.setLocalDescription(answer).then(() => {
		return this.peerConnection.localDescription || answer;
	}));
}

ImWebRtc.prototype.setRemoteDescription = function (offer) {
	// 设置对方的sdp信息
	return this.peerConnection.setRemoteDescription(new RTCSessionDescription(offer)).then(async () => {
		const candidates = this.pendingCandidates.splice(0);
		for (const candidate of candidates) {
			await this.peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
		}
	});
}

ImWebRtc.prototype.addIceCandidate = function (candidate) {
	// 添加对方的候选人信息
	if (!this.peerConnection.remoteDescription || !this.peerConnection.remoteDescription.type) {
		this.pendingCandidates.push(candidate);
		return Promise.resolve();
	}
	return this.peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
}

ImWebRtc.prototype.close = function (uid) {
	// 关闭RTC连接
	if (this.peerConnection) {
		this.peerConnection.onicecandidate = null;
		this.peerConnection.onaddstream = null;
		this.peerConnection.ontrack = null;
		this.peerConnection.oniceconnectionstatechange = null;
		this.peerConnection.close();
		this.peerConnection = null;
	}
	this.pendingCandidates = [];
}

export default ImWebRtc;
