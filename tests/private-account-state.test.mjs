import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { importEsmSource } from './helpers/import-esm-source.mjs';

import {
	isMissingPrivateAccountError,
	isRestrictedPrivateAccountError,
	hasKnownPrivateAccountState,
	resolvePrivateAccountStateCursor,
	resolvePrivateAccountStateEvent,
	resolvePrivateProfileView,
	shouldApplyPrivateAccountStateEvent,
	shouldRefreshPrivateAccountProfile,
	resolvePrivateConversationAccess
} from '../src/utils/privateAccountState.mjs';
const {
	clearUserDetailCache,
	fetchUserDetail,
	getCachedUserDetail,
	primeUserDetail
} = await importEsmSource(new URL('../src/utils/userDetailCache.js', import.meta.url));
import { mergeFriendDirectoryEntry } from '../src/utils/friendDirectoryState.mjs';

test('private conversation uses a versioned directory snapshot while refreshing in background', () => {
	assert.equal(resolvePrivateConversationAccess({}, {}, 'loading').blocked, true);
	assert.equal(resolvePrivateConversationAccess({}, {}, 'error').retryable, true);
	assert.equal(resolvePrivateConversationAccess({ id: 8, status: 0 }, {}, 'ready').blocked, false);
	assert.equal(hasKnownPrivateAccountState({ id: 8, status: 0, isBanned: false }), true);
	assert.equal(hasKnownPrivateAccountState({ id: 8, nickName: '旧目录数据' }), false);
	assert.equal(resolvePrivateConversationAccess({ id: 8, status: 0, isBanned: false }, {}, 'loading').blocked, false);
	assert.equal(resolvePrivateConversationAccess({}, { accountState: 'ACTIVE' }, 'error').blocked, false);
});

test('private account refresh observes ttl and explicit retry', () => {
	assert.equal(shouldRefreshPrivateAccountProfile({ loadState: 'idle' }), true);
	assert.equal(shouldRefreshPrivateAccountProfile({ loadState: 'ready', loadedAt: 1000, now: 2000 }), false);
	assert.equal(shouldRefreshPrivateAccountProfile({ loadState: 'ready', loadedAt: 1000, now: 32000 }), true);
	assert.equal(shouldRefreshPrivateAccountProfile({ force: true, loadState: 'ready', loadedAt: 1000, now: 2000 }), true);
});

test('profile card stays state-only until an active profile is authoritative', () => {
	assert.equal(resolvePrivateProfileView({ nickName: 'cached' }, {}, 'loading').state, 'loading');
	assert.equal(resolvePrivateProfileView({ nickName: 'cached' }, {}, 'error').state, 'error');
	assert.equal(resolvePrivateProfileView({ nickName: 'cached', status: 1 }, {}, 'ready').state, 'restricted');
	assert.equal(resolvePrivateProfileView({ nickName: 'current', status: 0 }, {}, 'ready').state, 'active');
	assert.equal(resolvePrivateProfileView({ nickName: 'current', status: 0, isBanned: false }, {}, 'loading').state, 'active');
	assert.equal(resolvePrivateProfileView(
		{ accountState: 'ACTIVE' },
		{ status: 1, isBanned: true, accountState: 'BANNED' },
		'ready'
	).state, 'active');
});

test('deleted and banned peers use generic non-sensitive messages', () => {
	const deleted = resolvePrivateConversationAccess({ id: 8, status: 1 }, {}, 'ready');
	const banned = resolvePrivateConversationAccess({ id: 8, status: 0, isBanned: true, reason: 'internal' }, {}, 'ready');

	assert.equal(deleted.message, '账号已经注销');
	assert.equal(banned.message, '该用户违反用户协议');
	assert.equal(banned.message.includes('internal'), false);
});

test('stable server result codes update the local account gate', () => {
	assert.equal(isMissingPrivateAccountError({ code: 10017 }), true);
	assert.equal(isRestrictedPrivateAccountError({ response: { data: { code: 10018 } } }), true);
	assert.equal(isRestrictedPrivateAccountError({
		code: 'ERR_BAD_REQUEST',
		response: { data: { code: 10018 } }
	}), true);
});

test('chat and profile entry points share the account gate', () => {
	const root = fileURLToPath(new URL('..', import.meta.url));
	const chatBox = fs.readFileSync(`${root}/src/components/chat/ChatBox.vue`, 'utf8');
	const userInfo = fs.readFileSync(`${root}/src/components/common/UserInfo.vue`, 'utf8');
	const friendView = fs.readFileSync(`${root}/src/view/Friend.vue`, 'utf8');
	const addFriend = fs.readFileSync(`${root}/src/components/friend/AddFriend.vue`, 'utf8');
	const homeView = fs.readFileSync(`${root}/src/view/Home.vue`, 'utf8');

	assert.match(chatBox, /showChatHistory && !showPrivateAccountGate/);
	assert.match(chatBox, /forceRemote: force/);
	assert.match(chatBox, /canHydrateImmediately = hasKnownPrivateAccountState/);
	assert.match(chatBox, /shouldRefreshPrivateAccountProfile/);
	assert.match(chatBox, /\.\.\.\(accountEvent\.profile \|\| \{\}\)/);
	assert.match(chatBox, /applyPrivateAccountSendFailure\(e, reqData\)/);
	assert.match(userInfo, /profileView\.state === 'active'/);
	assert.doesNotMatch(userInfo, />已注销<|>已封禁</);
	assert.match(friendView, /ensurePrivateAccountAvailable\(\)/);
	assert.match(homeView, /clearUserDetailCache\(\)/);
	assert.match(homeView, /privateAccountStateChanged/);
	assert.match(homeView, /shouldApplyPrivateAccountStateEvent/);
	assert.match(chatBox, /privateAccountEventVersion/);
	assert.match(userInfo, /privateAccountStateChanged/);
	assert.match(friendView, /privateAccountStateChanged/);
	assert.match(addFriend, /privateAccountStateChanged/);
});

test('account state presence event is ordered and uses privacy-safe client copy', () => {
	const event = resolvePrivateAccountStateEvent({
		userId: 12,
		accountState: 'DELETED',
		accountStateMessage: 'do not expose',
		accountStateVersion: 22,
		accountStateChangedAt: '2026-09-08T02:00:00.000Z'
	});
	assert.equal(event.profile.status, 1);
	assert.equal(event.profile.isBanned, false);
	assert.equal(event.profile._accountStateVersion, 22);
	assert.equal(event.message, '账号已经注销');
	assert.deepEqual(resolvePrivateAccountStateCursor(event), { version: 22, changedAt: event.changedAt });
	assert.equal(shouldApplyPrivateAccountStateEvent({ version: 23, changedAt: 1 }, event), false);
	assert.equal(shouldApplyPrivateAccountStateEvent({ version: 21, changedAt: event.changedAt + 1000 }, event), true);
	assert.equal(shouldApplyPrivateAccountStateEvent({ version: 22, changedAt: event.changedAt }, {
		...event,
		version: 0,
		changedAt: event.changedAt + 1000
	}), false);
	assert.equal(resolvePrivateAccountStateEvent({ userId: 12, online: false }), null);
});

test('an in-flight profile response cannot overwrite a newer account state event', async () => {
	clearUserDetailCache();
	let resolveRequest;
	const request = new Promise((resolve) => {
		resolveRequest = resolve;
	});
	const pending = fetchUserDetail(() => request, 12, { id: 12, nickName: '测试用户' }, {
		forceRemote: true
	});

	primeUserDetail({ id: 12, nickName: '测试用户', status: 1, isBanned: false }, {
		authoritative: true
	});
	resolveRequest({ id: 12, nickName: '旧响应', status: 0, isBanned: false });

	const resolved = await pending;
	assert.equal(resolved.status, 1);
	assert.equal(getCachedUserDetail(12).status, 1);
	clearUserDetailCache();
});

test('a profile response from the previous login cannot repopulate cache after logout', async () => {
	clearUserDetailCache();
	let resolveRequest;
	const request = new Promise((resolve) => {
		resolveRequest = resolve;
	});
	const pending = fetchUserDetail(() => request, 18, { id: 18, nickName: '旧账号好友' }, {
		forceRemote: true
	});

	clearUserDetailCache();
	resolveRequest({ id: 18, nickName: '迟到响应', status: 0, isBanned: false });

	assert.equal(await pending, null);
	assert.equal(getCachedUserDetail(18), null);
});

test('a non-authoritative list seed cannot reactivate an authoritative restricted account', () => {
	clearUserDetailCache();
	primeUserDetail({ id: 20, nickName: '当前用户', status: 1, isBanned: false }, {
		authoritative: true
	});

	primeUserDetail({ id: 20, nickName: '目录昵称', status: 0, isBanned: false });

	assert.equal(getCachedUserDetail(20).nickName, '目录昵称');
	assert.equal(getCachedUserDetail(20).status, 1);
	clearUserDetailCache();
});

test('a directory response cannot overwrite account state received after the request started', () => {
	const merged = mergeFriendDirectoryEntry({
		id: 21,
		nickName: '目录快照'
	}, {
		id: 21,
		status: 1,
		isBanned: false,
		_accountStateChangedAt: 300,
		_accountStateReceivedAt: 200
	}, 100);

	assert.equal(merged.nickName, '目录快照');
	assert.equal(merged.status, 1);
	assert.equal(merged._accountStateChangedAt, 300);
});

test('a directory entry keeps account fields that the directory contract does not return', () => {
	const merged = mergeFriendDirectoryEntry({ id: 22, nickName: '目录快照' }, {
		id: 22,
		status: 0,
		isBanned: true,
		_accountStateChangedAt: 300,
		_accountStateReceivedAt: 50
	}, 100);

	assert.equal(merged.isBanned, true);
});
