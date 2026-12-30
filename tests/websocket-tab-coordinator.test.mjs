import test from 'node:test';
import assert from 'node:assert/strict';

import { createWebSocketTabCoordinator } from '../src/utils/webSocketTabCoordinator.mjs';

const createRuntime = () => {
	const values = new Map();
	const channels = new Map();
	let clock = 1000;
	class FakeBroadcastChannel {
		constructor(name) {
			this.name = name;
			this.onmessage = null;
			const peers = channels.get(name) || [];
			peers.push(this);
			channels.set(name, peers);
		}
		postMessage(data) {
			for (const peer of channels.get(this.name) || []) {
				if (peer !== this && peer.onmessage) peer.onmessage({ data });
			}
		}
		close() {
			channels.set(this.name, (channels.get(this.name) || []).filter(peer => peer !== this));
		}
	}
	return {
		runtime: {
			now: () => clock,
			random: () => 0,
			storage: {
				getItem: key => values.get(key) || null,
				setItem: (key, value) => values.set(key, value),
				removeItem: key => values.delete(key)
			},
			BroadcastChannelClass: FakeBroadcastChannel,
			eventTarget: { addEventListener() {}, removeEventListener() {} },
			setInterval: () => 1,
			clearInterval() {},
			setTimeout: callback => { callback(); return 1; },
			clearTimeout() {}
		},
		advance: millis => { clock += millis; }
	};
};

test('one browser scope owns one websocket leader and forwards realtime messages', () => {
	const shared = createRuntime();
	const received = [];
	const first = createWebSocketTabCoordinator({ scope: '3:42', tabId: 'a', runtime: shared.runtime });
	const second = createWebSocketTabCoordinator({
		scope: '3:42',
		tabId: 'b',
		runtime: shared.runtime,
		handlers: { onMessage: payload => received.push(payload) }
	});
	first.start();
	second.start();
	assert.equal(first.isLeader(), true);
	assert.equal(second.isFollower(), true);
	first.publishMessage({ cmd: 3, data: { id: 9 } });
	assert.deepEqual(received, [{ cmd: 3, data: { id: 9 } }]);
	first.stop();
	second.stop();
});

test('a follower takes over after the leader lease expires', () => {
	const shared = createRuntime();
	const first = createWebSocketTabCoordinator({ scope: '3:99', tabId: 'a', runtime: shared.runtime });
	const second = createWebSocketTabCoordinator({ scope: '3:99', tabId: 'b', runtime: shared.runtime });
	first.start();
	second.start();
	first.stop();
	shared.advance(9000);
	second.evaluate();
	assert.equal(second.isLeader(), true);
	second.stop();
});

test('a late follower receives the current ready state without opening another socket', () => {
	const shared = createRuntime();
	const ready = [];
	const first = createWebSocketTabCoordinator({ scope: '6:1308', tabId: 'a', runtime: shared.runtime });
	first.start();
	first.publishReady({ wsUrl: 'wss://example.test/im', generation: 3 });
	const second = createWebSocketTabCoordinator({
		scope: '6:1308',
		tabId: 'b',
		runtime: shared.runtime,
		handlers: { onReady: payload => ready.push(payload) }
	});
	second.start();
	assert.equal(second.isFollower(), true);
	assert.deepEqual(ready, [{ wsUrl: 'wss://example.test/im', generation: 3 }]);
	first.stop();
	second.stop();
});

test('a closed leader does not replay stale ready state to a late follower', () => {
	const shared = createRuntime();
	const ready = [];
	const first = createWebSocketTabCoordinator({ scope: '6:1908', tabId: 'a', runtime: shared.runtime });
	first.start();
	first.publishReady({ wsUrl: 'wss://example.test/im', generation: 3 });
	first.publishClose({ code: 4011, reason: 'server-draining' });
	const second = createWebSocketTabCoordinator({
		scope: '6:1908',
		tabId: 'b',
		runtime: shared.runtime,
		handlers: { onReady: payload => ready.push(payload) }
	});
	second.start();
	assert.equal(second.isFollower(), true);
	assert.deepEqual(ready, []);
	first.stop();
	second.stop();
});

test('followers ignore realtime data from a stale former leader', () => {
	const shared = createRuntime();
	const received = [];
	const first = createWebSocketTabCoordinator({ scope: '3:2528', tabId: 'a', runtime: shared.runtime });
	const second = createWebSocketTabCoordinator({ scope: '3:2528', tabId: 'b', runtime: shared.runtime });
	const third = createWebSocketTabCoordinator({
		scope: '3:2528',
		tabId: 'c',
		runtime: shared.runtime,
		handlers: { onMessage: payload => received.push(payload) }
	});
	first.start();
	second.start();
	third.start();
	shared.advance(9000);
	second.evaluate();
	assert.equal(second.isLeader(), true);
	assert.equal(first.publishMessage({ cmd: 3, data: { id: 10 } }), false);
	assert.deepEqual(received, []);
	first.stop();
	second.stop();
	third.stop();
});
