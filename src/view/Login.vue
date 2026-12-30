<template>
	<div class="login-view" :class="configStore.desktopMode ? 'white-backgroup' : ''">
		<div class="decoration decoration-1"></div>
		<div class="decoration decoration-2"></div>
		<div class="decoration decoration-3"></div>
		<div class="content">
			<!-- 密码登录表单 -->
			<el-form
				v-if="loginMode === 'password'"
				ref="loginForm"
				class="form"
				:model="loginForm"
				status-icon
				:rules="rules"
				@keyup.enter.native="submitForm()"
				v-loading="loading || oauthBusy"
				element-loading-text="正在登录...">
				<div class="title">简聊IM</div>
				<div v-if="configStore.configLoadFailed" class="connection-status" role="status">
					暂时无法连接服务器，请检查网络后重试。
					<button type="button" :disabled="retrying" @click="retryConnection">{{ retrying ? '连接中…' : '重新连接' }}</button>
				</div>
				<section v-if="oauthStep === 'choice'" class="oauth-choice" aria-labelledby="oauth-title" @keyup.enter.stop>
					<h2 id="oauth-title" ref="oauthTitle" tabindex="-1">已通过 {{ oauthName }} 验证</h2>
					<p>首次使用，请选择简聊账号。下次可直接用 {{ oauthName }} 登录。</p>
					<button v-if="allowOAuthRegistration" type="button" aria-label="创建新账号" class="oauth-path"
						@click="$router.push('/register?oauth=1')">
						<i class="el-icon-plus" aria-hidden="true"></i>
						<span>创建新账号<small>{{ configStore.features.inviteCodeRequired ? '使用邀请码注册简聊' : '首次使用简聊，从这里开始' }}</small></span>
						<i class="el-icon-arrow-right" aria-hidden="true"></i>
					</button>
					<p v-else>当前服务器暂未开放注册。</p>
					<button type="button" aria-label="绑定已有账号" class="oauth-path" @click="selectOAuthStep('bind')">
						<i class="el-icon-link" aria-hidden="true"></i>
						<span>绑定已有账号<small>继续使用原来的简聊账号</small></span>
						<i class="el-icon-arrow-right" aria-hidden="true"></i>
					</button>
					<button type="button" class="oauth-back" @click="cancelOAuth">返回登录</button>
				</section>
				<section v-else-if="oauthStep === 'bind'" class="oauth-choice">
					<h2>绑定已有账号</h2>
					<p>请输入简聊账号和密码，验证后即可用 {{ oauthName }} 登录。</p>
				</section>
				<div v-else-if="oauthStep === 'signing'" role="status">正在使用 {{ oauthName }} 登录…</div>
				<section v-else class="experience" aria-labelledby="experience-title">
					<h2 id="experience-title">一键体验</h2>
					<div class="experience-choices">
						<button v-for="(name, index) in experienceNames" :key="name"
							type="button" :disabled="loading || configStore.configLoadFailed"
							:aria-label="'以' + name + '的身份体验'" @keyup.enter.stop
							@click="performPasswordLogin(false, false, index + 1)">
							<img :src="experienceAvatars[index]" alt="" width="28" height="28" />{{ name }}
						</button>
					</div>
					<p>账号共享，消息对其他体验者可见。请勿发送隐私信息。</p>
				</section>
				<el-form-item prop="terminal" v-show="false">
					<el-input type="terminal" v-model="loginForm.terminal"></el-input>
				</el-form-item>
				<el-form-item v-if="showAccountForm" prop="userName">
					<el-autocomplete
						ref="accountInput"
						class="account-input"
						v-model="loginForm.userName"
						:fetch-suggestions="queryAccountHistory"
						:trigger-on-focus="true"
						value-key="userName"
						type="text"
						name="username"
						autocomplete="username"
						:placeholder="loginNamePlaceholder"
						prefix-icon="el-icon-user"
						@select="onHistoryAccountSelect"
						@input="onUserNameInput">
						<template slot-scope="{ item }">
							<div class="account-history-row">
								<div class="account-history-main">
									<span class="account-history-name">{{ item.userName }}</span>
									<span class="account-history-meta">{{ historyAccountMeta(item) }}</span>
								</div>
								<i class="el-icon-close account-history-remove" title="删除该账号" @mousedown.stop.prevent @click.stop.prevent="onRemoveHistoryAccount(item)"></i>
							</div>
						</template>
					</el-autocomplete>
				</el-form-item>
				<el-form-item v-if="showAccountForm" prop="password">
					<el-input type="password" name="password" autocomplete="current-password" v-model="loginForm.password" placeholder="密码" prefix-icon="el-icon-lock"></el-input>
				</el-form-item>
				<el-form-item v-if="!oauthPending" class="login-options-item">
					<div class="nav-tool-bar login-options">
						<el-checkbox v-model="rememberPassword" :disabled="!credentialCapability.available" @change="onRememberPasswordChange">记住密码</el-checkbox>
						<el-checkbox v-model="isAutoLogin" :disabled="!credentialCapability.available" @change="onAutoLoginChange">下次自动登录</el-checkbox>
						<el-button v-if="accountHistory.length" class="clear-history-btn" type="text" @click="onClearAccountHistory">清空历史</el-button>
						<!-- <router-link v-if="containsPhoneMode || containsEmailMode" class="forgot-pwd" to="/password/reset">忘记密码？</router-link> -->
					</div>
				</el-form-item>
				<div v-if="!oauthPending && credentialCapability.checked && credentialCapabilityHint" class="login-credential-hint" role="status">
					{{ credentialCapabilityHint }}
				</div>
				<div v-if="showAccountForm && configStore.features.loginLocationVerificationEnabled" class="login-location-notice">
					登录时将请求当前位置，用于登录安全校验；Windows 客户端会同时校验脱敏 Wi-Fi 指纹。
				</div>
				<el-button v-if="showAccountForm" class="submit-btn" :disabled="configStore.configLoadFailed" type="primary" @click="submitForm()">{{ oauthPending ? '绑定并登录' : '登录' }}</el-button>
				<button v-if="oauthStep === 'bind'" type="button" class="oauth-back" @keyup.enter.stop @click="selectOAuthStep('choice')">返回选择</button>
				<OAuthOptions v-if="!oauthPending && !configStore.configLoadFailed" :options="oauthOptions" :busy="oauthBusy || loading" @start="startOAuth" />
				<p v-if="oauthUnavailable" class="login-credential-hint" role="status">快捷登录暂不可用</p>
				<div v-if="!oauthPending && configStore.saasMode" class="switch-server" @click="goSwitchServer">
					<span class="switch-server__action">切换服务器</span>
					<span class="switch-server__name">{{ currentServerName }}</span>
				</div>
				<div v-if="!oauthPending && !configStore.configLoadFailed" class="qr-switch-btn" type="success" @click="toggleLoginMode">
					<i class="iconfont icon-scan"></i>
					扫码登录
				</div>
				<!-- <div class="register"><router-link to="/register">没有账号？立即注册</router-link></div> -->
			</el-form>
			<QrLogin v-if="loginMode === 'qr'" @back="goBackToPassword" />
		</div>
		<icp></icp>
		<captcha-image ref="captchaRef"></captcha-image>
	</div>
</template>

<script>
import Icp from '../components/common/Icp.vue'
import CaptchaImage from '../components/common/CaptchaImage.vue';
import OAuthOptions from '../components/login/OAuthOptions.vue';
import oauthLogin from '../components/login/oauthLogin';
import QrLogin from '../components/login/QrLogin.vue';
import { getClientIdentity } from '../api/clientIdentity';
import { getClientRuntime } from '../api/clientRuntime';
import { getOrCreateWebDeviceId } from '../utils/webDeviceId.mjs';
import { collectLoginLocationEvidence } from '../utils/loginLocationEvidence.mjs';
import {
	resolveLoginCredentialCapabilityHint,
	resolveLoginCredentialSaveMessage
} from '../utils/loginCredentialPolicy.mjs';
import {
	claimLoginCredentialWarning,
	claimAutoLoginAttempt,
	clearLoginAccountHistory,
	clearLoginCredential,
	disableAutoLogin,
	getLoginAccountHistory,
	getLoginCredentialCapability,
	getLoginPreferences,
	loadLoginCredential,
	recordLoginAccount,
	removeLoginAccount,
	saveLoginCredentialWithResult,
	saveLoginPreferences
} from '../api/loginCredential';

export default {
	name: "login",
	mixins: [oauthLogin],
	components: { Icp, CaptchaImage, QrLogin, OAuthOptions },
	data() {
		var checkUsername = (rule, value, callback) => {
			if (!value) return callback(new Error('请输入用户名'));
			callback();
		};
		var checkPassword = (rule, value, callback) => {
			if (value === '') callback(new Error('请输入密码'));
			callback();
		};
		return {
			experienceNames: ['林夏', '小周', '阿宁'],
			experienceAvatars: ['./demo/linxia.jpg', './demo/xiaozhou.jpg', './demo/aning.jpg'],
			retrying: false,
			loading: false,
			rememberPassword: false,
			isAutoLogin: false,
			credentialCapability: {
				checked: false,
				available: false,
				runtime: '',
				reason: ''
			},
			accountHistory: [],
			loginForm: { terminal: this.$enums.TERMINAL_TYPE.WEB, userName: '', password: '', companyCode: '' },
			rules: {
				userName: [{ validator: checkUsername, trigger: 'blur' }],
				password: [{ validator: checkPassword, trigger: 'blur' }]
			},
			loginMode: 'password'
		};
	},
	methods: {
		async retryConnection() {
			if (this.retrying) return;
			this.retrying = true;
			try {
				await this.configStore.loadConfig({ force: true });
				// 重新走服务器选择和登录前校验。
				this.$router.go(0);
			} catch (error) {
				this.$message.error(error.message || '连接失败，请稍后重试');
			} finally {
				this.retrying = false;
			}
		},
		getWebDeviceId() {
			return getOrCreateWebDeviceId();
		},
		async buildLoginDeviceInfo(automatic = false, forceLocationCollection = false) {
			const deviceId = this.getWebDeviceId();
			const runtime = getClientRuntime();
			const nav = typeof navigator !== 'undefined' ? navigator : {};
			const userAgent = nav.userAgent || '';
			const platform = nav.platform || 'WEB';
			const locationEvidence = await collectLoginLocationEvidence({
				enabled: forceLocationCollection
					|| !!(this.configStore && this.configStore.features && this.configStore.features.loginLocationVerificationEnabled),
				automatic,
				geolocation: nav.geolocation,
				electronAPI: typeof window !== 'undefined' ? window.electronAPI : null,
				timeoutMs: this.configStore && this.configStore.features
					? this.configStore.features.loginLocationTimeoutMs
					: 8000
			});
			return {
				deviceId,
				deviceKey: deviceId,
				deviceName: platform || 'WEB',
				deviceModel: platform || 'WEB',
				platform: runtime.platform,
				osName: platform || 'WEB',
				osVersion: userAgent.slice(0, 64),
				appVersion: runtime.version,
				packageName: getClientIdentity().packageName,
				uniAppId: getClientIdentity().uniAppId,
				pushCid: '',
				networkType: nav.onLine === false ? 'none' : 'unknown',
				locationEvidence
			};
		},
		submitForm(options = {}) {
			if (!this.showAccountForm || this.loading || this.configStore.configLoadFailed) return;
			const automatic = !!(options && options.automatic);
			this.$refs.loginForm.validate((valid) => {
				if (valid) {
					if (this.oauthPending) return this.finishOAuth(true);
					this.performPasswordLogin(automatic);
				}
			});
		},
		async performPasswordLogin(automatic = false, locationRetry = false, demo = 0) {
			if (demo && (this.loading || this.configStore.configLoadFailed)) return;
			this.loading = true;
			try {
				const deviceInfo = await this.buildLoginDeviceInfo(automatic, locationRetry);
				const loginPayload = demo ? { deviceInfo } : {
					...this.loginForm,
					companyCode: this.configStore && this.configStore.saasMode
						? (localStorage.getItem('companyCode') || '').trim() : '',
					deviceInfo
				};
				const data = await this.$http({
					url: '/login',
					params: demo ? { demo } : undefined,
					method: 'post',
					errorMessageContext: 'login',
					data: loginPayload,
					headers: { 'X-Company-Auto-Resolve': '1' }
				});
				if (demo && data.companyCode !== 'demo') {
					this.$message.error('体验服务器校验失败');
					return;
				}
				await this.completeLogin(data, demo);
			} catch (error) {
				if (!automatic && Number(error && error.code) === 10020) {
					if (locationRetry) {
						this.$message.error('登录定位策略同步失败，请刷新登录页后重试');
						return;
					}
					const confirmed = await this.confirmLoginLocationCollection();
					if (confirmed) {
						return this.performPasswordLogin(false, true, demo);
					}
					return;
				}
				if (automatic && this.isCredentialRejected(error)) {
					this.isAutoLogin = false;
					disableAutoLogin(this.getCurrentAccount());
				}
			} finally {
				this.loading = false;
			}
		},
		async completeLogin(data, demo, oauth = false) {
			sessionStorage.setItem('demoSession', demo ? '1' : '0');
			if (!demo && !oauth) localStorage.setItem('username', this.loginForm.userName);
			localStorage.removeItem('password');
			if (data.companyCode) {
				localStorage.setItem('companyCode', String(data.companyCode).trim());
				localStorage.setItem('companyScopeActive', '1');
			}
			sessionStorage.setItem('loginEntrySaasMode', this.configStore && this.configStore.saasMode ? '1' : '0');
			sessionStorage.setItem('accessToken', data.accessToken);
			sessionStorage.setItem('refreshToken', data.refreshToken);
			const preferenceResult = demo || oauth ? null : await this.persistLoginPreference();
			if (preferenceResult && preferenceResult.warningMessage) {
				this.$message.warning(preferenceResult.warningMessage);
			} else {
				this.$message.success('登录成功');
			}
			try {
				await this.configStore.loadConfig({ force: true });
			} finally {
				await this.$router.push('/home/chat');
			}
		},
		async confirmLoginLocationCollection() {
			try {
				await this.$confirm(
					'已启用登录安全校验。',
					'登录安全校验',
					{
						confirmButtonText: '继续登录',
						cancelButtonText: '取消',
						type: 'info'
					}
				);
				return true;
			} catch (error) {
				return false;
			}
		},
		isCredentialRejected(error) {
			const responseStatus = Number(error && error.response && error.response.status);
			const businessCode = Number(error && error.code);
			return [400, 401, 403, 422].includes(responseStatus)
				|| [400, 401, 403, 422].includes(businessCode);
		},
		async persistLoginPreference() {
			const account = this.getCurrentAccount();
			let effectiveRememberPassword = this.rememberPassword;
			let effectiveAutoLogin = this.isAutoLogin;
			let saveResult = null;
			if (!this.credentialCapability.available || !this.rememberPassword) {
				effectiveRememberPassword = false;
				effectiveAutoLogin = false;
				if (this.credentialCapability.available) await clearLoginCredential(account);
			} else {
				saveResult = await saveLoginCredentialWithResult({
					...account,
					password: this.loginForm.password
				});
				if (!saveResult.ok) {
					effectiveRememberPassword = false;
					effectiveAutoLogin = false;
					this.credentialCapability = {
						checked: true,
						available: false,
						runtime: saveResult.runtime,
						reason: saveResult.reason
					};
				}
			}
			this.rememberPassword = effectiveRememberPassword;
			this.isAutoLogin = effectiveAutoLogin;
			const historyResult = recordLoginAccount({
				...account,
				companyName: (localStorage.getItem('companyName') || '').trim(),
				rememberPassword: effectiveRememberPassword,
				autoLogin: effectiveAutoLogin,
				lastLoginAt: Date.now()
			});
			saveLoginPreferences({
				...account,
				rememberPassword: effectiveRememberPassword,
				autoLogin: effectiveAutoLogin
			});
			for (const evictedAccount of historyResult.evicted) {
				await clearLoginCredential(evictedAccount);
			}
			this.refreshAccountHistory();
			const shouldWarn = saveResult && !saveResult.ok && claimLoginCredentialWarning(saveResult);
			return {
				warningMessage: shouldWarn ? resolveLoginCredentialSaveMessage(saveResult) : ''
			};
		},
		async refreshLoginCredentialCapability() {
			const capability = await getLoginCredentialCapability();
			this.credentialCapability = { checked: true, ...capability };
			if (!capability.available) {
				this.rememberPassword = false;
				this.isAutoLogin = false;
			}
		},
		async onRememberPasswordChange(value) {
			if (!this.credentialCapability.available) return;
			const account = this.getCurrentAccount();
			if (!value) {
				this.isAutoLogin = false;
				await clearLoginCredential(account);
			}
			saveLoginPreferences({ ...account, rememberPassword: value, autoLogin: this.isAutoLogin });
			this.refreshAccountHistory();
		},
		onAutoLoginChange(value) {
			if (!this.credentialCapability.available) return;
			if (value) this.rememberPassword = true;
			saveLoginPreferences({ ...this.getCurrentAccount(), rememberPassword: this.rememberPassword, autoLogin: value });
			this.refreshAccountHistory();
		},
		getCurrentAccount() {
			return {
				userName: String(this.loginForm.userName || '').trim(),
				companyCode: this.getLoginScopeCompanyCode()
			};
		},
		getLoginScopeCompanyCode() {
			return this.configStore && this.configStore.saasMode
				? (localStorage.getItem('companyCode') || '').trim()
				: '';
		},
		refreshAccountHistory() {
			this.accountHistory = getLoginAccountHistory({
				companyCode: this.getLoginScopeCompanyCode()
			});
		},
		queryAccountHistory(queryString, callback) {
			const keyword = String(queryString || '').trim().toLowerCase();
			const showAll = !keyword || this.accountHistory.some((item) => item.userName.toLowerCase() === keyword);
			const results = showAll
				? this.accountHistory
				: this.accountHistory.filter((item) => item.userName.toLowerCase().includes(keyword));
			callback(results.map((item) => ({ ...item, value: item.userName })));
		},
		historyAccountMeta(account = {}) {
			const date = new Date(Number(account.lastLoginAt) || 0);
			const year = String(date.getFullYear()).slice(-2);
			const pad = (value) => String(value).padStart(2, '0');
			const timeText = account.lastLoginAt
				? `${year}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
				: '';
			return timeText;
		},
		onUserNameInput(userName) {
			const normalizedUserName = String(userName || '').trim();
			const matched = this.accountHistory.find((item) => item.userName === normalizedUserName);
			this.loginForm.password = '';
			const preferences = getLoginPreferences({
				userName: normalizedUserName,
				companyCode: this.getLoginScopeCompanyCode()
			});
			this.rememberPassword = this.credentialCapability.available && !!(matched && preferences.rememberPassword);
			this.isAutoLogin = this.credentialCapability.available && !!(matched && preferences.autoLogin);
		},
		async onHistoryAccountSelect(account) {
			this.loginForm.userName = account.userName;
			this.loginForm.password = '';
			this.rememberPassword = this.credentialCapability.available && !!account.rememberPassword;
			this.isAutoLogin = this.credentialCapability.available && !!account.autoLogin;
			localStorage.setItem('username', account.userName);
			if (!this.rememberPassword) return;
			const credential = await loadLoginCredential(account);
			if (credential) this.loginForm.password = credential.password;
		},
		async onRemoveHistoryAccount(account) {
			removeLoginAccount(account);
			await clearLoginCredential(account);
			if (this.getCurrentAccount().userName === account.userName) {
				this.loginForm.password = '';
				this.rememberPassword = false;
				this.isAutoLogin = false;
				saveLoginPreferences({ rememberPassword: false, autoLogin: false });
				if ((localStorage.getItem('username') || '').trim() === account.userName) {
					localStorage.removeItem('username');
				}
			}
			this.refreshAccountHistory();
			if (this.$refs.accountInput && typeof this.$refs.accountInput.close === 'function') {
				this.$refs.accountInput.close();
			}
		},
		async onClearAccountHistory() {
			try {
				await this.$confirm('确定清空当前服务器的历史登录账号和已保存密码吗？', '清空历史', { type: 'warning' });
			} catch (error) {
				return;
			}
			const removedAccounts = clearLoginAccountHistory({
				companyCode: this.getLoginScopeCompanyCode()
			});
			for (const account of removedAccounts) {
				await clearLoginCredential(account);
			}
			localStorage.removeItem('username');
			this.loginForm.userName = '';
			this.loginForm.password = '';
			this.rememberPassword = false;
			this.isAutoLogin = false;
			saveLoginPreferences({ rememberPassword: false, autoLogin: false });
			this.refreshAccountHistory();
		},
		async restoreRememberedLogin() {
			if (sessionStorage.getItem('accessToken')) {
				this.$router.replace('/home/chat').catch(() => {});
				return;
			}
			const testBuild = (this.configStore && this.configStore.testBuild) ? this.configStore.testBuild : {};
			if (testBuild.enabled) return;
			this.refreshAccountHistory();
			const currentCompanyCode = this.getLoginScopeCompanyCode();
			const cachedUserName = String(this.loginForm.userName || '').trim();
			const selectedAccount = this.accountHistory.find((item) => item.userName === cachedUserName)
				|| this.accountHistory[0]
				|| { userName: cachedUserName, companyCode: currentCompanyCode };
			if (selectedAccount.userName) this.loginForm.userName = selectedAccount.userName;
			const preferences = getLoginPreferences(selectedAccount);
			this.rememberPassword = this.credentialCapability.available && preferences.rememberPassword;
			this.isAutoLogin = this.credentialCapability.available && preferences.autoLogin;
			if (!this.rememberPassword) return;
			const credential = await loadLoginCredential(selectedAccount);
			if (!credential) return;
			if (credential.companyCode.toUpperCase() !== currentCompanyCode.toUpperCase()) return;
			this.loginForm.userName = credential.userName;
			this.loginForm.password = credential.password;
			if (this.isAutoLogin && claimAutoLoginAttempt()) {
				await this.$nextTick();
				this.submitForm({ automatic: true });
			}
		},
		resetForm(formName) { this.$refs[formName].resetFields(); },
		getCookie(name) {
			let reg = new RegExp("(^| )" + name + "=([^;]*)(;|$)");
			let arr = document.cookie.match(reg)
			if (arr) return unescape(arr[2]);
			return '';
		},
		setCookie(name, value) { document.cookie = name + "=" + escape(value); },
		toggleLoginMode() { this.loginMode = this.loginMode === 'password' ? 'qr' : 'password'; },
		goBackToPassword() { this.loginMode = 'password'; },
		goSwitchServer() { this.$router.push({ path: '/server-id', query: { next: '/login' } }); },
		migrateLegacyServerName() {
			const companyName = (localStorage.getItem('companyName') || '').trim();
			if (companyName) {
				localStorage.removeItem('serverName');
				return;
			}
			const legacyServerName = (localStorage.getItem('serverName') || '').trim();
			if (!legacyServerName) {
				return;
			}
			localStorage.setItem('companyName', legacyServerName);
			localStorage.removeItem('serverName');
		},
		applyTestBuildDefaults() {
			const testBuild = (this.configStore && this.configStore.testBuild) ? this.configStore.testBuild : {};
			if (!testBuild.enabled) return;


			if (testBuild.serverId) {
				localStorage.setItem('companyCode', testBuild.serverId);
				localStorage.setItem('companyScopeActive', '1');
				this.loginForm.companyCode = testBuild.serverId;
				sessionStorage.setItem('saasGatePassed', '1');
			}
		}
	},
	mounted() {
		this.migrateLegacyServerName();
		this.loginForm.userName = localStorage.getItem("username") || '';
		this.loginForm.password = '';
		localStorage.removeItem('password');
		const preferences = getLoginPreferences();
		this.rememberPassword = preferences.rememberPassword;
		this.isAutoLogin = preferences.autoLogin;
		this.applyTestBuildDefaults();
		const credentialCapabilityPromise = this.refreshLoginCredentialCapability();
		this.configStore.loadConfig().then(async () => {
			this.applyTestBuildDefaults();
		    if (this.configStore.saasMode) {
		        const cc = (localStorage.getItem('companyCode') || '').trim();
		        const required = !!this.configStore.saasCompanyCodeRequired;
		        const defaultCode = (this.configStore && this.configStore.saasDefaultCompanyCode) ? String(this.configStore.saasDefaultCompanyCode || '').trim() : '';
		        const testBuild = (this.configStore && this.configStore.testBuild) ? this.configStore.testBuild : {};
		        const preferredCode = (testBuild.enabled && testBuild.serverId) ? testBuild.serverId : defaultCode;
		        if (!cc) {
		            if (required) {
		                this.$router.replace({ path: '/server-id', query: { next: '/login' } });
						return;
		            } else if (preferredCode) {
		                localStorage.setItem('companyCode', preferredCode);
		                localStorage.setItem('companyScopeActive', '1');
		            }
		        }
		    } else {
		        localStorage.removeItem('companyCode');
		        localStorage.removeItem('companyName');
		        localStorage.removeItem('serverName');
		        localStorage.removeItem('companyScopeActive');
		        sessionStorage.removeItem('saasGatePassed');
		    }
			await credentialCapabilityPromise;
			if (!await this.initOAuth()) await this.restoreRememberedLogin();
		}).catch((error) => {
			if (Number(error && error.code) === 10016) {
				this.isAutoLogin = false;
				this.$message.error(error.message || this.configStore.clientFreezeMessage || '当前客户端已停用');
			}
		});
		window.electronAPI && window.electronAPI.sendEvent('resize', { width: 410, height: 510, maximizable: false })
	},
	computed: {
		credentialCapabilityHint() {
			if (!this.credentialCapability.checked || this.credentialCapability.available) return '';
			return resolveLoginCredentialCapabilityHint(this.credentialCapability);
		},
		loginNamePlaceholder() {
		    const mode = (this.configStore.registration && this.configStore.registration.mode) ? this.configStore.registration.mode : [];
		    let strText = "用户名";
		    if (mode.includes("phone")) strText += "/手机号";
		    if (mode.includes("email")) strText += "/邮箱";
		    return strText;
		},
		containsPhoneMode() { return this.modes.includes("phone") },
		containsEmailMode() { return this.modes.includes("email") },
		modes() { return this.configStore.registration.mode || [] },
		currentServerName() {
			const testBuild = (this.configStore && this.configStore.testBuild) ? this.configStore.testBuild : {};
			const fixedCode = (this.configStore && this.configStore.fixedCompanyCode) ? String(this.configStore.fixedCompanyCode || '').trim() : '';
			if (fixedCode) return '(' + fixedCode + ')';
			if (testBuild.enabled && testBuild.serverId) return '(' + testBuild.serverId + ')';
			const serverName = (localStorage.getItem("companyName") || "").trim();
			if (serverName) return '(' + serverName + ')';
			const companyCode = (localStorage.getItem("companyCode") || "").trim();
			if (companyCode) return '(' + companyCode + ')';
			const defaultCode = (this.configStore && this.configStore.saasDefaultCompanyCode) ? String(this.configStore.saasDefaultCompanyCode || '').trim() : '';
			return defaultCode ? '(' + defaultCode + ')' : '';
		}
	}
}
</script>
<style scoped lang="scss">
.oauth-choice {
	text-align: center;
	h2 { margin: 0; font-size: 17px; line-height: 24px; outline: none; }
	p { margin: 8px 0 18px; font-size: 13px; line-height: 1.65; color: var(--im-text-color-light); }
}
.oauth-path {
	display: flex;
	align-items: center;
	width: 100%;
	gap: 12px;
	margin-top: 10px;
	padding: 14px 12px;
	background: var(--auth-fill, #f8f9fb);
	color: var(--im-text-color);
	border: 1px solid var(--auth-line, #e4e7ef);
	border-radius: 12px;
	cursor: pointer;
	text-align: left;
	font: inherit;
	font-size: 15px;
	font-weight: 600;
	&:hover, &:focus-visible { border-color: var(--im-color-primary); }
	i:first-child { padding: 9px; font-size: 19px; border-radius: 50%; background: var(--auth-peach, #e9f0ff); color: var(--im-color-primary); }
	i:last-child { margin-left: auto; color: var(--im-text-color-light); }
	small { display: block; margin-top: 4px; line-height: 1.5; color: var(--im-text-color-light); font-size: 12px; font-weight: 400; }
}
.oauth-back {
	display: block;
	margin: 10px auto 0;
	min-height: 44px;
	background: transparent;
	color: var(--im-color-primary);
	border: 0;
	cursor: pointer;
	font-size: 14px;
}
.experience {
	margin-bottom: 20px;
	padding-bottom: 15px;
	border-bottom: 1px solid var(--auth-line, #e4e7ef);
	h2 { margin: 0 0 10px; font-size: 14px; line-height: 20px; font-weight: 600; }
	p { margin: 9px 0 0; color: var(--im-text-color-light, #636573); font-size: 12px; line-height: 18px; }
}
.experience-choices {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 7px;
	button {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		height: 46px;
		padding: 0;
		font: inherit;
		font-size: 14px;
		font-weight: 600;
		color: var(--im-text-color);
		cursor: pointer;
		background: var(--auth-fill, #f7f8fd);
		border: 1px solid var(--auth-line, #e3e6f3);
		border-radius: 10px;
		&:hover:not(:disabled), &:focus-visible { border-color: var(--im-color-primary); color: var(--im-color-primary); }
		&:disabled { opacity: .55; cursor: not-allowed; }
		img { border-radius: 50%; object-fit: cover; }
	}
}
.login-view:not(.white-backgroup) {
	overflow-y: auto;
	.content { align-items: flex-start; height: max-content; padding: 18px 14px 60px; }
	.content .form { margin: auto; max-width: 100%; padding: 18px; }
	.content .form .title {
		margin: 0 0 12px;
		&::before {
			content: "";
			display: inline-block;
			width: 36px;
			height: 36px;
			margin: -3px 10px 0 0;
			vertical-align: middle;
			background: url('../assets/image/auth-chat.svg') center / contain no-repeat;
		}
	}
}
.connection-status {
	margin-bottom: 16px;
	padding: 10px 12px;
	color: #76361d;
	background: #fcf1e9;
	border-radius: 9px;
	font-size: 13px;
	line-height: 1.6;
	text-align: left;
	overflow-wrap: anywhere;
	button {
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-decoration: underline;
		cursor: pointer;
		padding: 0;
	}
}
#app > .login-view .submit-btn:disabled { opacity: .55; cursor: not-allowed; }

.login-view {
	width: 100%;
	height: 100%;
	box-sizing: border-box;
	display: flex;
	background: linear-gradient(15deg, var(--im-color-primary-light-9) 0%, var(--im-color-primary-light-4) 100%);

	&.white-backgroup {
		background: white;
	}

	/* 装饰性元素 */
	.decoration {
		position: absolute;
		border-radius: 50%;
		background: rgba(255, 255, 255, 0.25);
	}

	.decoration-1 {
		width: 150px;
		height: 150px;
		background: rgba(255, 255, 255, 0.2);
		top: -150px;
		right: 0px;
		animation: float 16s infinite ease-in-out;
	}

	.decoration-2 {
		width: 200px;
		height: 200px;
		background: rgba(255, 255, 255, 0.18);
		bottom: -100px;
		left: -50px;
		animation: float 12s infinite ease-in-out;
	}

	.decoration-3 {
		width: 100px;
		height: 100px;
		background: rgba(255, 255, 255, 0.15);
		top: 50%;
		right: 50px;
		animation: float 8s infinite ease-in-out;
	}

	@keyframes float {

		0%,
		100% {
			transform: translateY(0) translateX(0);
		}

		25% {
			transform: translateY(-60px) translateX(30px);
		}

		50% {
			transform: translateY(30px) translateX(-45px);
		}

		75% {
			transform: translateY(-30px) translateX(-30px);
		}
	}


	.content {
		position: relative;
		display: flex;
		justify-content: center;
		align-items: center;
		width: 100%;
		min-height: 100%;
		padding: 32px 24px 76px;
		box-sizing: border-box;

		.form {
			width: 360px;
			min-height: 460px;
			padding: 25px;
			background: rgba(255, 255, 255, 0.95);
			border-radius: 3%;
			overflow: visible;
			box-sizing: border-box;

			// 优化输入框样式
			::v-deep .el-form-item {
				margin-bottom: 20px;

				.el-input__inner {
					height: 50px;
					border-radius: 25px;
					border: 2px solid transparent;
					background: rgba(255, 255, 255, 0.9);
					box-shadow: 0 4px 20px rgba(0, 0, 0, 0.05);
					transition: all 0.3s ease;
					padding-left: 50px;
					font-size: var(--im-font-size-large);

					&:focus {
						border-color: var(--im-color-primary);
						box-shadow: 0 8px 32px rgba(62, 69, 215, 0.15);
					}

					&::placeholder {
						color: var(--im-text-color-light);
						font-size: var(--im-font-size);
					}
				}

				.el-input__prefix {
					left: 15px;

					.el-input__icon {
						color: var(--im-color-primary);
						font-size: 18px;
					}
				}

				.el-input__suffix {
					display: none;
				}
			}


			.title {
				line-height: 50px;
				margin: 30px 0;
				font-size: 24px;
				font-weight: 700;
				color: var(--im-color-primary);
				letter-spacing: 1px;
				text-align: center;
			}

			.submit-btn {
				width: 100%;
				height: 46px;
				border-radius: 23px;
				border: none;
				background: var(--im-color-primary);
				color: white;
				font-size: var(--im-font-size-large);
				font-weight: 600;
				transition: all 0.3s ease;
				letter-spacing: 5px;

				&:hover {
					background: var(--im-color-primary-light-1);
				}
			}

			.qr-switch-btn {
				width: 100%;
				margin-top: 10px;
				margin-left: 0;
				height: 46px;
				border-radius: 23px;
				border: 2px solid var(--im-color-primary);
				background: transparent;
				color: var(--im-color-primary);
				font-size: var(--im-font-size-large);
				font-weight: 600;
				box-shadow: none;
				transition: all 0.3s ease;
				display: flex;
				align-items: center;
				justify-content: center;
				cursor: pointer;
				box-sizing: border-box;

				&:hover {
					background: var(--im-color-primary-light-1);
					color: white;
					transform: translateY(-2px);

				}

				i {
					margin-right: 6px;
					font-size: 18px;
				}
			}

			.nav-tool-bar {
				display: flex;
				justify-content: space-between;

				.forgot-pwd {
					text-decoration: none;
					color: #6a6a6a;
					font-size: var(--im-font-size-small);
					transition: all 0.3s ease;

					&:hover {
						color: var(--im-color-primary);
					}
				}
			}

			.login-options-item {
				margin-bottom: 16px;
			}

			.login-location-notice {
				margin: -4px 8px 16px;
				color: #8a94a6;
				font-size: 12px;
				line-height: 1.5;
			}

			.login-credential-hint {
				margin: -8px 8px 14px;
				color: #8a94a6;
				font-size: 12px;
				line-height: 1.5;
			}

			.login-options {
				justify-content: flex-start;
				gap: 22px;
				padding: 0 8px;
			}

			.account-input {
				width: 100%;
			}

			.clear-history-btn {
				margin-left: auto;
				padding: 0;
				font-size: 12px;
			}

			.register {
				display: flex;
				flex-direction: row-reverse;
				line-height: 40px;
				text-align: left;
				margin-top: 16px;
				padding-left: 20px;
				position: relative;
				z-index: 2;

				a {
					color: #6a6a6a;
					text-decoration: none;
					font-size: var(--im-font-size);
					transition: all 0.3s ease;

					&:hover {
						color: var(--im-color-primary);
					}
				}
			}
		}
	}
}

.account-history-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	min-width: 260px;
	gap: 12px;
}

.account-history-main {
	display: flex;
	min-width: 0;
	flex: 1;
	flex-direction: column;
	line-height: 1.35;
}

.account-history-name {
	overflow: hidden;
	color: var(--im-text-color);
	font-weight: 600;
	text-overflow: ellipsis;
}

.account-history-meta {
	overflow: hidden;
	color: var(--im-text-color-light);
	font-size: 11px;
	text-overflow: ellipsis;
}

.account-history-remove {
	padding: 8px;
	color: var(--im-text-color-light);
	cursor: pointer;
}

.account-history-remove:hover {
	color: var(--im-color-danger);
}

.switch-server {
	position: fixed;
	right: 0;
	top: 50%;
	z-index: 20;
	display: grid;
	grid-template-columns: auto 1fr;
	grid-template-rows: auto auto;
	align-items: center;
	column-gap: 7px;
	row-gap: 3px;
	min-height: 48px;
	padding: 8px 16px 8px 14px;
	border: 1px solid rgba(64, 158, 255, 0.18);
	border-right: 0;
	border-radius: 24px 0 0 24px;
	background: rgba(255, 255, 255, 0.92);
	box-shadow: 0 10px 30px rgba(39, 87, 160, 0.16);
	color: var(--im-color-primary);
	cursor: pointer;
	user-select: none;
	transform: translate(8px, -50%);
	transition: transform 0.2s ease, box-shadow 0.2s ease, background-color 0.2s ease;

	&::before {
		content: "\e6d9";
		font-family: "element-icons";
		grid-row: 1 / 3;
		font-size: 16px;
	}

	.switch-server__action {
		font-size: 14px;
		font-weight: 600;
		line-height: 1;
	}

	.switch-server__name {
		max-width: 150px;
		overflow: hidden;
		color: #6b7280;
		font-size: 11px;
		font-weight: 500;
		line-height: 1.15;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	&:hover {
		background: #fff;
		box-shadow: 0 14px 34px rgba(39, 87, 160, 0.24);
		transform: translate(0, -50%);
	}
}

</style>
