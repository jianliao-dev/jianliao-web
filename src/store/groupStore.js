import { defineStore } from 'pinia';
import http from '../api/httpRequest.js';
import useUserStore from './userStore.js';
import {
	canBrowseFullGroupMembers,
	isMemberListBlocked,
	isMemberListMasked,
	normalizeMemberViewMode
} from '../utils/groupMemberVisibility.js';
import { isCurrentMembershipResponse, isGroupMembershipLossError } from '../utils/groupMembership.js';
import {
	canUseCachedMembersAfterFailure,
	resolveGroupMemberRefreshFailure
} from '../utils/groupMemberRefresh.mjs';
import { isClientRateLimitCooldown, isRequestCanceled } from '../utils/requestFailurePolicy.mjs';

const missingMembershipChecks = new Map();
const GROUP_MEMBER_REFRESH_TIMEOUT = 8000;

const currentUserId = () => {
	const userStore = useUserStore();
	return userStore.userInfo && userStore.userInfo.id;
};

const normalizeGroupId = (groupId) => {
	if (typeof groupId === 'undefined' || groupId === null) {
		return groupId;
	}
	const numberId = Number(groupId);
	return Number.isNaN(numberId) ? String(groupId) : numberId;
};

const normalizeMemberUserId = (userId) => {
	if (typeof userId === 'undefined' || userId === null) {
		return userId;
	}
	const numberId = Number(userId);
	return Number.isNaN(numberId) ? String(userId) : numberId;
};

const normalizeMembers = (members = []) => {
	const memberMap = new Map();
	const anonymousMembers = [];
	(members || []).forEach((member, index) => {
		if (!member || typeof member.userId === 'undefined' || member.userId === null || member.userId === '') {
			if (member) {
				anonymousMembers.push({
					...member,
					userId: null,
					_memberKey: member._memberKey || `anonymous-${member.id || member.showNickName || index}-${index}`
				});
			}
			return;
		}
		const userId = normalizeMemberUserId(member.userId);
		memberMap.set(userId, {
			...(memberMap.get(userId) || {}),
			...member,
			userId
		});
	});
	return [...Array.from(memberMap.values()), ...anonymousMembers];
};

const sanitizeMembersForViewMode = (group, members, viewerUserId) => {
	const normalized = normalizeMembers(members);
	if (isMemberListBlocked(group, viewerUserId, normalized)) {
		return [];
	}
	if (isMemberListMasked(group, viewerUserId, normalized)) {
		return normalized.filter(member => member &&
			(member.virtualMember || member.userId === null || typeof member.userId === 'undefined' || member.userId === ''));
	}
	if (group && group.isHideMemberId &&
		!canBrowseFullGroupMembers(group, viewerUserId, normalized)) {
		const viewerId = normalizeMemberUserId(viewerUserId);
		return normalized.map((member, index) => {
			if (normalizeMemberUserId(member.userId) === viewerId) {
				return member;
			}
			return {
				...member,
				userId: null,
				clickable: false,
				_memberKey: member._memberKey || `hidden-${member.showNickName || member.headImage || index}-${index}`
			};
		});
	}
	return normalized;
};

export default defineStore('groupStore', {
	state: () => {
		return {
			groups: [],
			groupMap: new Map(),
			groupLoadPromise: null,
			groupLoadGeneration: 0,
			memberRefreshMap: new Map(),
			memberOnlineRefreshMap: new Map(),
			memberRefreshedAtMap: new Map(),
			memberRefreshFailureMap: new Map(),
			loadedGroupIds: new Set(),
			groupListLoaded: false,
			groupVersion: 0
		};
	},
	actions: {
		bumpVersion() {
			this.groupVersion += 1;
		},
		normalizeGroups(groups) {
			const groupMap = new Map();
			(groups || []).forEach(group => {
				if (!group || typeof group.id === 'undefined' || group.id === null) {
					return;
				}
				const groupId = normalizeGroupId(group.id);
				const current = groupMap.get(groupId) || {};
				groupMap.set(groupId, { ...current, ...group, id: groupId });
			});
			return Array.from(groupMap.values());
		},
		setGroups(groups, options = {}) {
			this.normalizeGroups(groups).forEach(group => this.addGroup(group, {
				allowReactivate: options.allowReactivate === true,
				expectedMembershipEpoch: options.membershipEpochSnapshot
					? Number(options.membershipEpochSnapshot.get(String(group.id)) || 0)
					: undefined
			}));
		},
		addGroup(group, options = {}) {
			if (!group || typeof group.id === 'undefined' || group.id === null) {
				return;
			}
			const groupId = normalizeGroupId(group.id);
			const existingGroup = this.groupMap.get(groupId);
			const canReactivate = options.allowReactivate === true &&
				(typeof options.expectedMembershipEpoch === 'undefined' ||
					Number(existingGroup && existingGroup._membershipEpoch || 0) === Number(options.expectedMembershipEpoch));
			if (existingGroup && existingGroup.quit && !canReactivate) {
				return;
			}
			if (this.groupMap.has(groupId)) {
				this.updateGroup({ ...group, id: groupId }, options);
			} else {
				const members = sanitizeMembersForViewMode(group, group.members, currentUserId());
				const nextGroup = {
					...group,
					id: groupId,
					members,
					rtcInfo: group.rtcInfo || {}
				};
				this.groups.unshift(nextGroup);
				this.groupMap.set(groupId, nextGroup);
				this.bumpVersion();
			}
		},
		removeGroup(id, options = {}) {
			let group = this.findGroup(id);
			if (!group) {
				const groupId = normalizeGroupId(id);
				group = {
					id: groupId,
					quit: true,
					_membershipEpoch: 1,
					dissolve: !!options.dissolve,
					removalReason: options.reason || 'KICKED',
					members: [],
					rtcInfo: {}
				};
				this.groups.unshift(group);
				this.groupMap.set(groupId, group);
			} else {
				group._membershipEpoch = Number(group._membershipEpoch || 0) + 1;
				group.quit = true;
				group.dissolve = !!options.dissolve;
				group.removalReason = options.reason || 'KICKED';
			}
			this.bumpVersion();
		},
		updateGroup(group, options = {}) {
			if (!group || typeof group.id === 'undefined' || group.id === null) {
				return;
			}
			const groupId = normalizeGroupId(group.id);
			let current = this.findGroup(groupId);
			if (!current) {
				this.addGroup({ ...group, id: groupId }, options);
				return;
			}
			const canReactivate = options.allowReactivate === true &&
				(typeof options.expectedMembershipEpoch === 'undefined' ||
					Number(current._membershipEpoch || 0) === Number(options.expectedMembershipEpoch));
			if (current.quit && !canReactivate) {
				return;
			}
			const mergedGroup = { ...current, ...group, id: groupId };
			const incomingMembers = Array.isArray(group.members) ? group.members : current.members;
			const nextGroup = {
				...group,
				id: groupId,
				members: sanitizeMembersForViewMode(mergedGroup, incomingMembers || [], currentUserId()),
				rtcInfo: group.rtcInfo || current.rtcInfo || {}
			};
			Object.assign(current, nextGroup);
			if (canReactivate) {
				current.quit = false;
				current.dissolve = false;
				delete current.removalReason;
			}
			this.bumpVersion();
		},
		updateTopMessage(id, topMessage) {
			let group = this.findGroup(id);
			if (group) {
				group.topMessage = topMessage;
				this.bumpVersion();
			}
		},
		setDnd(id, isDnd) {
			let group = this.findGroup(id);
			if (group) {
				group.isDnd = isDnd;
				this.bumpVersion();
			}
		},
		setTop(id, isTop) {
			let group = this.findGroup(id);
			if (group) {
				group.isTop = isTop;
				this.bumpVersion();
			}
		},
		setMuted(id, isMuted) {
			let group = this.findGroup(id);
			if (group) {
				group.isMuted = isMuted;
				this.bumpVersion();
			}
		},
		setAllMuted(id, isAllMuted) {
			let group = this.findGroup(id);
			if (group) {
				group.isAllMuted = isAllMuted;
				this.bumpVersion();
			}
		},
		setRtcInfo(id, rtcInfo) {
			let group = this.findGroup(id);
			if (group) {
				group.rtcInfo = rtcInfo;
				this.bumpVersion();
			}
		},
		refreshMember(id, options = {}) {
			let group = this.findGroup(id);
			if (!group) {
				return Promise.resolve([]);
			}
			const normalizedGroupId = normalizeGroupId(id);
			const minInterval = typeof options.minInterval === 'number' ? options.minInterval : 15000;
			const force = !!options.force;
			const viewerUserId = currentUserId();
			const canBrowseFullMembers = canBrowseFullGroupMembers(group, viewerUserId, group.members);
			const lastRefreshedAt = Number(this.memberRefreshedAtMap.get(normalizedGroupId) || 0);
			group.members = sanitizeMembersForViewMode(group, group.members || [], viewerUserId);
			if (isMemberListBlocked(group, viewerUserId, group.members)) {
				this.memberRefreshedAtMap.set(normalizedGroupId, Date.now());
				return Promise.resolve([]);
			}
			if (!force && group.members.length && Date.now() - lastRefreshedAt < minInterval) {
				return Promise.resolve(group.members);
			}
			const previousFailure = this.memberRefreshFailureMap.get(normalizedGroupId);
			if (!options.ignoreFailureBackoff && previousFailure && previousFailure.retryAt > Date.now()
				&& group.members.length) {
				return Promise.resolve(group.members);
			}
			let maxVersion = 0;
			if (!force && canBrowseFullMembers && Array.isArray(group.members)) {
				group.members.forEach(m => {
					maxVersion = Math.max(maxVersion, Number(m.version || 0));
				});
			}
			const requestScopeId = options.requestScopeId || 'shared';
			const requestKey = `${normalizedGroupId}_${normalizeMemberViewMode(group) || 'LEGACY'}_${canBrowseFullMembers ? 'FULL_IDS' : 'RESTRICTED'}_${maxVersion}_${requestScopeId}`;
			if (this.memberRefreshMap.has(requestKey)) {
				return this.memberRefreshMap.get(requestKey);
			}
			const request = http({
				url: `/group/members/${id}?version=${maxVersion}`,
				method: 'get',
				hideErrorMessage: true,
				timeout: GROUP_MEMBER_REFRESH_TIMEOUT,
				signal: options.signal
			}).then(members => {
				this.memberRefreshFailureMap.delete(normalizedGroupId);
				const nextMembers = sanitizeMembersForViewMode(group, members, viewerUserId);
				const responseCanBrowseFullMembers = canBrowseFullGroupMembers(group, viewerUserId, nextMembers);
				if (isMemberListBlocked(group, viewerUserId, nextMembers) ||
					isMemberListMasked(group, viewerUserId, nextMembers) || !canBrowseFullMembers ||
					!responseCanBrowseFullMembers ||
					force || !group.members.length) {
					group.members = nextMembers;
				} else {
					nextMembers.forEach(m1 => {
						let member = group.members.find(m2 => normalizeMemberUserId(m1.userId) === normalizeMemberUserId(m2.userId));
						if (member) {
							Object.assign(member, m1);
						} else {
							group.members.push(m1);
						}
					});
					group.members = normalizeMembers(group.members);
				}
				this.memberRefreshedAtMap.set(normalizedGroupId, Date.now());
				this.bumpVersion();
				if (!canBrowseFullGroupMembers(group, viewerUserId, group.members)) {
					group.members.forEach(member => {
						member.online = false;
					});
					return group.members;
				}
				if (force && nextMembers.length && nextMembers.every(member => typeof member.online === 'boolean')) {
					return group.members;
				}
				return this.refreshMemberOnline(id, options).catch(error => {
					if (isRequestCanceled(error)) {
						throw error;
					}
					if (!isClientRateLimitCooldown(error)) {
						console.warn('[GROUP_MEMBER_ONLINE_REFRESH_FAILED]', { groupId: id, error });
					}
					return group.members;
				});
			}).catch(error => {
				if (isRequestCanceled(error)) {
					throw error;
				}
				const currentFailure = this.memberRefreshFailureMap.get(normalizedGroupId);
				const failure = resolveGroupMemberRefreshFailure(
					error,
					currentFailure && currentFailure.failureCount,
					Date.now()
				);
				if (failure.retryable) {
					this.memberRefreshFailureMap.set(normalizedGroupId, failure);
				} else {
					this.memberRefreshFailureMap.delete(normalizedGroupId);
				}
				if (!isClientRateLimitCooldown(error)) {
					console.warn('[GROUP_MEMBER_REFRESH_DEGRADED]', {
						groupId: id,
						statusCode: failure.statusCode,
						code: failure.code,
						message: failure.message,
						rateLimitSource: failure.rateLimitSource,
						rateLimitTier: failure.rateLimitTier,
						retryable: failure.retryable,
						retryAfterMs: failure.delayMs,
						cachedMemberCount: group.members.length
					});
				}
				if (canUseCachedMembersAfterFailure(failure, group.members.length)) {
					return group.members;
				}
				throw error;
			}).finally(() => {
				this.memberRefreshMap.delete(requestKey);
			});
			this.memberRefreshMap.set(requestKey, request);
			return request;
		},
		refreshMemberOnline(id, options = {}) {
			let group = this.findGroup(id);
			if (!group) {
				return Promise.resolve([]);
			}
			const viewerUserId = currentUserId();
			if (!canBrowseFullGroupMembers(group, viewerUserId, group.members)) {
				(group.members || []).forEach(member => {
					member.online = false;
				});
				return Promise.resolve([]);
			}
			const normalizedGroupId = normalizeGroupId(id);
			const requestKey = `${normalizedGroupId}_${options.requestScopeId || 'shared'}`;
			if (this.memberOnlineRefreshMap.has(requestKey)) {
				return this.memberOnlineRefreshMap.get(requestKey);
			}
			const request = http({
				url: `/group/members/online/${id}`,
				method: 'get',
				hideErrorMessage: true,
				timeout: GROUP_MEMBER_REFRESH_TIMEOUT,
				signal: options.signal
			}).then(userIds => {
				const normalizedOnlineIds = (userIds || []).map(userId => normalizeMemberUserId(userId));
				group.members.forEach(m => {
					m.online = normalizedOnlineIds.some(userId => normalizeMemberUserId(m.userId) === userId);
				});
				this.refreshMmeberSort(id);
				this.bumpVersion();
				return userIds;
			}).finally(() => {
				this.memberOnlineRefreshMap.delete(requestKey);
			});
			this.memberOnlineRefreshMap.set(requestKey, request);
			return request;
		},
		refreshMmeberSort(id) {
			let group = this.findGroup(id);
			if (!group || !Array.isArray(group.members)) {
				return;
			}
			group.members = normalizeMembers(group.members).sort((m1, m2) => {
				if (m1.online && !m2.online) {
					return -1;
				}
				if (!m1.online && m2.online) {
					return 1;
				}
				if (normalizeMemberUserId(m1.userId) === normalizeMemberUserId(group.ownerId)) {
					return -1;
				}
				if (normalizeMemberUserId(m2.userId) === normalizeMemberUserId(group.ownerId)) {
					return 1;
				}
				if (m1.isManager && !m2.isManager) {
					return -1;
				}
				if (!m1.isManager && m2.isManager) {
					return 1;
				}
				return Number(m1.userId || 0) - Number(m2.userId || 0);
			});
		},
		clear() {
			this.groupLoadGeneration += 1;
			this.groups = [];
			this.groupMap.clear();
			this.groupLoadPromise = null;
			this.memberRefreshMap.clear();
			this.memberOnlineRefreshMap.clear();
			this.memberRefreshedAtMap.clear();
			this.memberRefreshFailureMap.clear();
			this.loadedGroupIds.clear();
			this.groupListLoaded = false;
			missingMembershipChecks.clear();
			this.bumpVersion();
		},
		confirmMembership(groupId) {
			const normalizedGroupId = normalizeGroupId(groupId);
			if (missingMembershipChecks.has(normalizedGroupId)) {
				return missingMembershipChecks.get(normalizedGroupId);
			}
			const requestLoadGeneration = this.groupLoadGeneration;
			const requestMembershipEpoch = Number((this.findGroup(normalizedGroupId) || {})._membershipEpoch || 0);
			const request = http({
				url: `/group/find/${normalizedGroupId}`,
				method: 'get'
			}).then(group => {
				if (requestLoadGeneration !== this.groupLoadGeneration) {
					return false;
				}
				const current = this.findGroup(normalizedGroupId);
				if (!isCurrentMembershipResponse(current, requestMembershipEpoch)) {
					return false;
				}
				this.addGroup(group, {
					allowReactivate: true,
					expectedMembershipEpoch: requestMembershipEpoch
				});
				return true;
			}).catch(error => {
				if (requestLoadGeneration !== this.groupLoadGeneration) {
					return null;
				}
				if (isGroupMembershipLossError(error)) {
					this.removeGroup(normalizedGroupId);
					return false;
				}
				return null;
			}).finally(() => {
				if (missingMembershipChecks.get(normalizedGroupId) === request) {
					missingMembershipChecks.delete(normalizedGroupId);
				}
			});
			missingMembershipChecks.set(normalizedGroupId, request);
			return request;
		},
		async confirmMemberships(groupIds, concurrency = 4) {
			const uniqueGroupIds = [];
			const seen = new Set();
			(groupIds || []).forEach(groupId => {
				const normalizedGroupId = normalizeGroupId(groupId);
				if (!seen.has(normalizedGroupId)) {
					seen.add(normalizedGroupId);
					uniqueGroupIds.push(normalizedGroupId);
				}
			});
			const results = new Map();
			let cursor = 0;
			const worker = async () => {
				while (cursor < uniqueGroupIds.length) {
					const groupId = uniqueGroupIds[cursor++];
					results.set(String(groupId), await this.confirmMembership(groupId));
				}
			};
			const workerCount = Math.min(Math.max(Number(concurrency) || 1, 1), uniqueGroupIds.length);
			await Promise.all(Array.from({ length: workerCount }, () => worker()));
			return results;
		},
		loadGroup(force = false) {
			if (!force && this.groupLoadPromise) {
				return this.groupLoadPromise;
			}
			const membershipEpochSnapshot = new Map();
			this.groupMap.forEach((group, groupId) => {
				membershipEpochSnapshot.set(String(groupId), Number(group && group._membershipEpoch || 0));
			});
			const loadGeneration = ++this.groupLoadGeneration;
			const request = http({
				url: '/group/list',
				method: 'GET',
				hideErrorMessage: true,
				timeout: 12000,
				waitForEndpointRefresh: false
			}).then(groups => {
				if (loadGeneration !== this.groupLoadGeneration) {
					return groups;
				}
				this.loadedGroupIds = new Set((groups || []).map(group => normalizeGroupId(group.id)));
				this.groupListLoaded = true;
				this.setGroups(groups, {
					allowReactivate: true,
					membershipEpochSnapshot
				});
				const activeGroupIds = new Set((groups || []).map(group => String(group.id)));
				const missingActiveGroupIds = Array.from(this.groupMap.values())
					.filter(group => group && !group.quit && !activeGroupIds.has(String(group.id)))
					.map(group => group.id);
				this.confirmMemberships(missingActiveGroupIds);
				return groups;
			}).catch(error => {
				if (loadGeneration === this.groupLoadGeneration) {
					this.groupListLoaded = false;
				}
				throw error;
			}).finally(() => {
				if (this.groupLoadPromise === request) {
					this.groupLoadPromise = null;
				}
			});
			this.groupLoadPromise = request;
			return request;
		}
	},
	getters: {
		findGroup: (state) => (id) => {
			return state.groupMap.get(normalizeGroupId(id));
		},
		isGroup: (state) => (id) => {
			let group = state.findGroup(id);
			return group && !group.quit;
		},
		isListedGroup: (state) => (id) => {
			return state.groupListLoaded && state.loadedGroupIds.has(normalizeGroupId(id));
		},
	}
});
