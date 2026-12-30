const stableHash = (value) => {
	let hash = 2166136261;
	for (const character of String(value || '')) {
		hash ^= character.charCodeAt(0);
		hash = Math.imul(hash, 16777619);
	}
	return (hash >>> 0).toString(16);
};

const parseLease = (rawValue) => {
	try {
		const lease = JSON.parse(String(rawValue || ''));
		if (!lease || !lease.ownerId || !Number.isFinite(Number(lease.expiresAt))) return null;
		return { ownerId: String(lease.ownerId), expiresAt: Number(lease.expiresAt) };
	} catch (error) {
		return null;
	}
};

export const createWebSocketTabCoordinator = (options = {}) => {
	const scope = String(options.scope || '').trim();
	const handlers = options.handlers || {};
	const runtime = options.runtime || {};
	const now = typeof runtime.now === 'function' ? runtime.now : Date.now;
	const random = typeof runtime.random === 'function' ? runtime.random : Math.random;
	const setIntervalFn = runtime.setInterval || setInterval;
	const clearIntervalFn = runtime.clearInterval || clearInterval;
	const setTimeoutFn = runtime.setTimeout || setTimeout;
	const clearTimeoutFn = runtime.clearTimeout || clearTimeout;
	const storage = runtime.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
	const BroadcastChannelClass = runtime.BroadcastChannelClass
		|| (typeof BroadcastChannel !== 'undefined' ? BroadcastChannel : null);
	const eventTarget = runtime.eventTarget || (typeof window !== 'undefined' ? window : null);
	const tabId = String(options.tabId || `${now().toString(36)}-${Math.random().toString(36).slice(2)}`);
	const leaseTtlMs = Math.max(3000, Number(options.leaseTtlMs) || 8000);
	const heartbeatMs = Math.max(1000, Math.min(leaseTtlMs / 2, Number(options.heartbeatMs) || 2000));
	const electionJitterMs = Math.max(50, Number(options.electionJitterMs) || 750);
	const scopeHash = stableHash(scope);
	const leaseKey = `jianliao:websocket:leader:${scopeHash}`;
	const channelName = `jianliao-websocket-${scopeHash}`;
	const supported = Boolean(scope && storage && BroadcastChannelClass);
	let role = supported ? 'follower' : 'standalone';
	let channel = null;
	let monitorTimer = null;
	let electionTimer = null;
	let stopped = false;
	let lastReadyPayload = null;

	const readLease = () => {
		try {
			return parseLease(storage.getItem(leaseKey));
		} catch (error) {
			return null;
		}
	};

	const writeLease = () => {
		try {
			storage.setItem(leaseKey, JSON.stringify({ ownerId: tabId, expiresAt: now() + leaseTtlMs }));
			return true;
		} catch (error) {
			return false;
		}
	};

	const ownsLease = (ownerId = tabId) => {
		const lease = readLease();
		return Boolean(lease && lease.ownerId === ownerId && lease.expiresAt > now());
	};

	const publish = (type, payload = null) => {
		if (!channel || stopped) return false;
		channel.postMessage({ source: tabId, type, payload, at: now() });
		return true;
	};

	const setRole = (nextRole) => {
		if (role === nextRole) return;
		const previousRole = role;
		role = nextRole;
		if (nextRole !== 'leader') {
			lastReadyPayload = null;
		}
		if (typeof handlers.onRoleChange === 'function') {
			handlers.onRoleChange(nextRole, previousRole);
		}
	};

	const claim = () => {
		if (!supported || stopped) return false;
		const lease = readLease();
		if (lease && lease.ownerId !== tabId && lease.expiresAt > now()) {
			setRole('follower');
			return false;
		}
		if (!writeLease()) {
			setRole('standalone');
			return false;
		}
		const confirmed = readLease();
		if (confirmed && confirmed.ownerId === tabId) {
			setRole('leader');
			publish('LEASE', { ownerId: tabId, expiresAt: confirmed.expiresAt });
			return true;
		}
		setRole('follower');
		return false;
	};

	const scheduleElection = () => {
		if (!supported || stopped || role === 'leader' || electionTimer) return;
		electionTimer = setTimeoutFn(() => {
			electionTimer = null;
			claim();
		}, Math.round(50 + random() * electionJitterMs));
	};

	const evaluateLease = () => {
		if (!supported || stopped) return;
		const lease = readLease();
		if (role === 'leader') {
			if (lease && lease.ownerId !== tabId && lease.expiresAt > now()) {
				setRole('follower');
				return;
			}
			writeLease();
			publish('LEASE', { ownerId: tabId, expiresAt: now() + leaseTtlMs });
			return;
		}
		if (!lease || lease.expiresAt <= now()) {
			scheduleElection();
		}
	};

	const onChannelMessage = (event) => {
		const message = event && event.data;
		if (!message || message.source === tabId || stopped) return;
		if (message.type === 'LEASE') {
			evaluateLease();
			return;
		}
		if (message.type === 'HELLO' && role === 'leader' && ownsLease() && lastReadyPayload) {
			publish('READY', lastReadyPayload);
			return;
		}
		if (message.type === 'RELEASE') {
			scheduleElection();
			return;
		}
		const currentLeaderMessage = role !== 'leader' && ownsLease(message.source);
		if (message.type === 'READY' && currentLeaderMessage && typeof handlers.onReady === 'function') {
			handlers.onReady(message.payload || {});
			return;
		}
		if (message.type === 'MESSAGE' && currentLeaderMessage && typeof handlers.onMessage === 'function') {
			handlers.onMessage(message.payload || {});
			return;
		}
		if (message.type === 'CLOSE' && currentLeaderMessage && typeof handlers.onClose === 'function') {
			handlers.onClose(message.payload || {});
			return;
		}
		if (message.type === 'SEND' && role === 'leader' && ownsLease() && typeof handlers.onSend === 'function') {
			handlers.onSend(message.payload);
			return;
		}
		if (message.type === 'PROBE' && role === 'leader' && ownsLease() && typeof handlers.onProbe === 'function') {
			handlers.onProbe();
		}
	};

	const onStorage = (event) => {
		if (event && event.key === leaseKey) evaluateLease();
	};

	return {
		supported,
		tabId,
		start() {
			if (!supported || stopped) return role;
			channel = new BroadcastChannelClass(channelName);
			channel.onmessage = onChannelMessage;
			if (eventTarget && typeof eventTarget.addEventListener === 'function') {
				eventTarget.addEventListener('storage', onStorage);
			}
			claim();
			if (role === 'follower') publish('HELLO');
			monitorTimer = setIntervalFn(evaluateLease, heartbeatMs);
			return role;
		},
		stop() {
			if (stopped) return;
			if (role === 'leader') {
				const lease = readLease();
				if (lease && lease.ownerId === tabId) {
					try { storage.removeItem(leaseKey); } catch (error) {}
				}
				publish('RELEASE');
			}
			stopped = true;
			clearIntervalFn(monitorTimer);
			clearTimeoutFn(electionTimer);
			if (eventTarget && typeof eventTarget.removeEventListener === 'function') {
				eventTarget.removeEventListener('storage', onStorage);
			}
			if (channel) channel.close();
			channel = null;
			setRole('standalone');
		},
		isLeader: () => role === 'leader' || role === 'standalone',
		isFollower: () => role === 'follower',
		role: () => role,
		evaluate: evaluateLease,
		publishReady(payload) {
			if (role !== 'leader' || !ownsLease()) return false;
			lastReadyPayload = payload || {};
			return publish('READY', lastReadyPayload);
		},
		publishMessage: payload => role === 'leader' && ownsLease() && publish('MESSAGE', payload),
		publishClose(payload) {
			if (role !== 'leader' || !ownsLease()) return false;
			lastReadyPayload = null;
			return publish('CLOSE', payload);
		},
		requestReady: () => role === 'follower' && publish('HELLO'),
		send: payload => role === 'leader'
			? (typeof handlers.onSend === 'function' && handlers.onSend(payload))
			: publish('SEND', payload),
		probe: () => role === 'leader'
			? (typeof handlers.onProbe === 'function' && handlers.onProbe())
			: publish('PROBE')
	};
};

export { parseLease, stableHash };
