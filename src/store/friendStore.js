import { defineStore } from 'pinia';
import http from '../api/httpRequest.js'
import { TERMINAL_TYPE } from "../api/enums.js"
import { mergeFriendDirectoryEntry, prunePendingAccountStates } from '../utils/friendDirectoryState.mjs';
import { resolvePrivateAccountStateCursor, shouldApplyPrivateAccountStateEvent } from '../utils/privateAccountState.mjs';

const normalizeFriendId = (userId) => {
	if (typeof userId === 'undefined' || userId === null) {
		return userId;
	}
	const numberId = Number(userId);
	return Number.isNaN(numberId) ? String(userId) : numberId;
};

const toPresenceTimestamp = (value) => {
	if (value === null || typeof value === 'undefined' || value === '') {
		return 0;
	}
	const numeric = Number(value);
	if (Number.isFinite(numeric) && numeric > 0) {
		return numeric;
	}
	const parsed = Date.parse(value);
	return Number.isFinite(parsed) ? parsed : 0;
};

const normalizeFriendList = (friends = []) => {
	const friendMap = new Map();
	(friends || []).forEach((friend) => {
		if (!friend || typeof friend.id === 'undefined' || friend.id === null) {
			return;
		}
		const friendId = normalizeFriendId(friend.id);
		const current = friendMap.get(friendId);
		friendMap.set(friendId, current ? Object.assign(current, friend, { id: friendId }) : { ...friend, id: friendId });
	});
	return Array.from(friendMap.values());
};

const getFriendSortKey = (friend) => {
	if (!friend) {
		return '';
	}
	return [
		friend.showNickName || '',
		friend.remarkNickName || '',
		friend.nickName || '',
		friend.userName || '',
		friend.deleted ? '1' : '0'
	].join('|');
};

export default defineStore('friendStore', {
	state: () => {
		return {
			friends: [], // 数组用于展示，防止更新时不刷新
			friendMap: new Map(), // map用于查询，提高查询效率
			requests: [], // 好友申请列表
			friendLoadPromise: null,
			friendLoadGeneration: 0,
			friendVersion: 0,
			presenceVersion: 0,
			pendingAccountStateMap: new Map()
		}
	},
	actions: {
		bumpVersion() {
			this.friendVersion += 1;
		},
		bumpPresenceVersion() {
			this.presenceVersion += 1;
		},
		setFriends(friends, snapshotStartedAt = 0) {
			const normalizedFriends = normalizeFriendList(friends);
			const nextFriendMap = new Map();
			const nextFriends = normalizedFriends.map((friend) => {
				const friendId = normalizeFriendId(friend.id);
				const current = this.friendMap.get(friendId);
				if (current) {
					Object.assign(current, mergeFriendDirectoryEntry(friend, current, snapshotStartedAt), { id: friendId });
					nextFriendMap.set(friendId, current);
					return current;
				}
				const nextFriend = { ...friend, id: friendId };
				nextFriendMap.set(friendId, nextFriend);
				return nextFriend;
			});
			this.friends = nextFriends;
			this.friendMap = nextFriendMap;
			nextFriends.forEach((friend) => this.applyPendingAccountState(friend.id));
			this.bumpVersion();
		},
		setRequests(requests) {
			this.requests = requests;
			this.bumpVersion();
		},
		addRequest(request) {
			this.requests.unshift(request);
			this.bumpVersion();
		},
		removeRequest(id) {
			const requestId = normalizeFriendId(id);
			for (let idx in this.requests) {
				if (normalizeFriendId(this.requests[idx].id) === requestId) {
					this.requests.splice(idx, 1);
					this.bumpVersion();
					break;
				}
			}
		},
		updateFriend(friend) {
			const friendId = normalizeFriendId(friend && friend.id);
			let f = this.findFriend(friendId);
			if (!f) {
				this.addFriend({ ...friend, id: friendId });
				return;
			}
			const prevSortKey = getFriendSortKey(f);
			const currentLastOnlineTimestamp = toPresenceTimestamp(f.lastOnlineTime);
			const incomingLastOnlineTimestamp = toPresenceTimestamp(friend.lastOnlineTime);
			const nextFriend = {
				...friend,
				id: friendId,
				online: f.online,
				onlineWeb: f.onlineWeb,
				onlineApp: f.onlineApp,
				lastOnlineTime: incomingLastOnlineTimestamp >= currentLastOnlineTimestamp
					? (friend.lastOnlineTime || f.lastOnlineTime)
					: f.lastOnlineTime
			};
			Object.assign(f, nextFriend);
			if (prevSortKey !== getFriendSortKey(f)) {
				this.bumpVersion();
			}
		},
		removeFriend(id) {
			let f = this.findFriend(id);
			if (f) {
				f.deleted = true;
				this.bumpVersion();
			}
		},
		addFriend(friend) {
			const friendId = normalizeFriendId(friend && friend.id);
			if (!friend || typeof friendId === 'undefined' || friendId === null) {
				return;
			}
			if (this.friendMap.has(friendId)) {
				this.updateFriend({ ...friend, id: friendId })
			} else {
				const nextFriend = { ...friend, id: friendId };
				this.friends.unshift(nextFriend);
				this.friendMap.set(friendId, nextFriend)
				this.bumpVersion();
			}
			this.applyPendingAccountState(friendId);
		},
		updateOnlineStatus(onlineData) {
			if (!onlineData) {
				return;
			}
			let friend = this.findFriend(onlineData.userId);
			if (!friend) {
				return;
			}
			const eventTimestamp = toPresenceTimestamp(onlineData.eventTime || onlineData.lastOnlineTime);
			const appliedTimestamp = Number(friend._presenceEventAt) || 0;
			if (eventTimestamp && appliedTimestamp && eventTimestamp < appliedTimestamp) {
				return;
			}
			let changed = false;
			if (onlineData.terminal == TERMINAL_TYPE.WEB) {
				if (friend.onlineWeb !== onlineData.online) {
					friend.onlineWeb = onlineData.online;
					changed = true;
				}
			} else if (onlineData.terminal == TERMINAL_TYPE.APP) {
				if (friend.onlineApp !== onlineData.online) {
					friend.onlineApp = onlineData.online;
					changed = true;
				}
			}
			const nextOnline = !!friend.onlineWeb || !!friend.onlineApp;
			if (friend.online !== nextOnline) {
				friend.online = nextOnline;
				changed = true;
			}
			if (!nextOnline && onlineData.lastOnlineTime) {
				const nextLastOnlineTime = onlineData.lastOnlineTime;
				const currentLastOnlineTimestamp = toPresenceTimestamp(friend.lastOnlineTime);
				const nextLastOnlineTimestamp = toPresenceTimestamp(nextLastOnlineTime);
				if ((!currentLastOnlineTimestamp || !nextLastOnlineTimestamp || nextLastOnlineTimestamp >= currentLastOnlineTimestamp)
					&& friend.lastOnlineTime !== nextLastOnlineTime) {
					friend.lastOnlineTime = nextLastOnlineTime;
					changed = true;
				}
			}
			if (eventTimestamp && eventTimestamp > appliedTimestamp) {
				friend._presenceEventAt = eventTimestamp;
			}
			friend._presenceReceivedAt = Date.now();
			if (!changed) {
				return;
			}
			this.bumpPresenceVersion();
		},
		updateAccountState(accountEvent) {
			if (!accountEvent || !accountEvent.profile) return false;
			const friend = this.findFriend(accountEvent.userId);
			if (!friend) {
				this.cacheAccountState(accountEvent);
				return false;
			}
			const currentCursor = resolvePrivateAccountStateCursor(friend);
			if (!shouldApplyPrivateAccountStateEvent(currentCursor, accountEvent)) return false;
			const nextCursor = resolvePrivateAccountStateCursor(accountEvent);
			friend.status = accountEvent.profile.status;
			friend.isBanned = accountEvent.profile.isBanned;
			friend.accountState = accountEvent.profile.accountState;
			friend.accountStateVersion = nextCursor.version;
			friend._accountStateVersion = nextCursor.version;
			friend._accountStateChangedAt = nextCursor.changedAt || Date.now();
			friend._accountStateReceivedAt = Date.now();
			this.pendingAccountStateMap.delete(normalizeFriendId(accountEvent.userId));
			this.bumpVersion();
			return true;
		},
		cacheAccountState(accountEvent) {
			const userId = normalizeFriendId(accountEvent && accountEvent.userId);
			if (!userId) return;
			const current = this.pendingAccountStateMap.get(userId);
			if (current && !shouldApplyPrivateAccountStateEvent(current, accountEvent)) return;
			const updatedAt = Date.now();
			this.pendingAccountStateMap.delete(userId);
			this.pendingAccountStateMap.set(userId, { ...accountEvent, updatedAt });
			prunePendingAccountStates(this.pendingAccountStateMap, updatedAt);
		},
		applyPendingAccountState(userId) {
			const normalizedId = normalizeFriendId(userId);
			const accountEvent = this.pendingAccountStateMap.get(normalizedId);
			if (!accountEvent || !this.findFriend(normalizedId)) return;
			this.pendingAccountStateMap.delete(normalizedId);
			this.updateAccountState(accountEvent);
		},
		setDnd(id, isDnd) {
			let friend = this.findFriend(id);
			if (friend) {
				if (friend.isDnd !== isDnd) {
					friend.isDnd = isDnd;
				}
			}
		},
		setTop(id, isTop) {
			let friend = this.findFriend(id);
			if (friend) {
				if (friend.isTop !== isTop) {
					friend.isTop = isTop;
				}
			}
		},
		setBlacklist(id, isInBlacklist) {
			let friend = this.findFriend(id);
			if (friend) {
				friend.isInBlacklist = isInBlacklist;
				this.bumpVersion();
			}
		},
		clear() {
			this.friendLoadGeneration += 1;
			this.friends = [];
			this.friendMap.clear();
			this.requests = [];
			this.friendLoadPromise = null;
			this.pendingAccountStateMap.clear();
			this.bumpVersion();
			this.bumpPresenceVersion();
		},
		loadFriend(force = false) {
			if (!force && this.friendLoadPromise) {
				return this.friendLoadPromise;
			}
			const snapshotStartedAt = Date.now();
			const loadGeneration = ++this.friendLoadGeneration;
			const request = Promise.all([
				http({
					url: '/friend/list',
					method: 'GET',
					hideErrorMessage: true,
					timeout: 12000,
					waitForEndpointRefresh: false
				}),
				http({
					url: '/friend/request/list',
					method: 'GET',
					hideErrorMessage: true,
					timeout: 12000,
					waitForEndpointRefresh: false
				})
			]).then(([friends, requests]) => {
				if (loadGeneration !== this.friendLoadGeneration) {
					return;
				}
				this.setFriends(friends, snapshotStartedAt);
				this.setRequests(requests);
			}).finally(() => {
				if (this.friendLoadPromise === request) {
					this.friendLoadPromise = null;
				}
			});
			this.friendLoadPromise = request;
			return request;
		}
	},
	getters: {
		isFriend: (state) => (userId) => {
			let f = state.findFriend(userId)
			return f && !f.deleted
		},
		findFriend: (state) => (userId) => {
			return state.friendMap.get(normalizeFriendId(userId));
		},
		isInRecvRequest: (state) => (userId) => {
			const normalizedId = normalizeFriendId(userId);
			return state.requests.some((req) => normalizeFriendId(req.recvId) === normalizedId);
		},
		isInSendRequest: (state) => (userId) => {
			const normalizedId = normalizeFriendId(userId);
			return state.requests.some((req) => normalizeFriendId(req.sendId) === normalizedId);
		}
	}
});
