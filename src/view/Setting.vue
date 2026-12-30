<template>
	<el-container class="setting-page" :class="{ 'is-single-column': singleColumn }">
		<el-aside v-show="!singleColumn || menuOpen" width="230px" class="setting-aside" :class="{ fullscreen: configStore.fullScreen }">
			<div class="desktop-heading">
				<div class="desktop-brand">{{ appName }}</div>
				<h1>设置</h1>
				<button type="button" class="mobile-profile" aria-label="个人信息" @click="$emit('profile')">
					<head-image :size="40" :name="userStore.userInfo.nickName" :url="userStore.userInfo.headImageThumb"
						radius="10px" :is-show-user-info="false" />
				</button>
			</div>
			<div class="nav-menu">
				<div
					v-for="item in visibleMenuItems"
					:key="item.component"
					class="nav-item"
					role="button"
					tabindex="0"
					:aria-current="currentTab === item.component ? 'page' : null"
					:class="{ active: currentTab === item.component }"
					@keydown.enter.prevent="switchTab(item.component)"
					@keydown.space.prevent="switchTab(item.component)"
					@click="switchTab(item.component)">
					<i :class="item.icon"></i>
					<span>{{ item.label }}</span>
				</div>
				<button class="mobile-account nav-item" type="button" @click="$emit('logout')">
					<i class="icon iconfont icon-exit" aria-hidden="true"></i>退出
				</button>
			</div>
		</el-aside>

		<el-container v-show="!singleColumn || !menuOpen" class="setting-main">
			<div class="header">
				<button v-if="singleColumn" class="settings-back el-icon-arrow-left" type="button"
					aria-label="返回设置菜单" @click="menuOpen = true"></button>
				{{ currentLabel }}
			</div>
			<div class="content-wrapper header-menu-wrap">
				<div v-show="currentTab === 'personalInfo'" class="tab-content">
					<personal-info ref="personalInfo" @switch-tab="onSwitchTab"></personal-info>
				</div>

				<div v-show="currentTab === 'userConfig'" class="tab-content">
					<user-config ref="userConfig"></user-config>
				</div>

				<div v-show="currentTab === 'bindPhone'" class="tab-content">
					<bind-phone ref="bindPhone"></bind-phone>
				</div>

				<div v-show="currentTab === 'bindEmail'" class="tab-content">
					<bind-email ref="bindEmail"></bind-email>
				</div>

				<div v-show="currentTab === 'modifyPassword'" class="tab-content">
					<modify-password ref="modifyPassword"></modify-password>
				</div>

				<div v-show="currentTab === 'modifyUserName'" class="tab-content">
					<modify-user-name ref="modifyUserName"></modify-user-name>
				</div>

				<div v-show="currentTab === 'realnameAuth'" class="tab-content">
					<realname-auth ref="realnameAuth"></realname-auth>
				</div>
			</div>
		</el-container>
	</el-container>
</template>

<script>
import HeadImage from '../components/common/HeadImage.vue';
import ModifyPassword from '../components/setting/ModifyPassword.vue';
import ModifyUserName from '../components/setting/ModifyUserName.vue';
import PersonalInfo from '../components/setting/PersonalInfo.vue';
import UserConfig from '../components/setting/UserConfig.vue';
import BindPhone from '../components/setting/BindPhone.vue';
import BindEmail from '../components/setting/BindEmail.vue';
import RealnameAuth from '../components/setting/RealnameAuth.vue';
import { createElementWidthObserver, resolveChatPageLayout } from '../utils/chatLayoutPolicy.mjs';
import { resolveBasePageTitle } from '../utils/pageTitle.mjs';
import '../assets/style/desktop-settings.scss';

export default {
	name: "SettingPage",
	components: {
		HeadImage,
		PersonalInfo,
		UserConfig,
		BindPhone,
		BindEmail,
		ModifyPassword,
		ModifyUserName,
		RealnameAuth
	},
	data() {
		return {
			appName: resolveBasePageTitle({ configuredTitle: process.env.VUE_APP_NAME }),
			singleColumn: false,
			menuOpen: true,
			currentTab: 'personalInfo',
			menuItems: [
				{
					label: '个人资料',
					icon: 'el-icon-user',
					component: 'personalInfo'
				},
				{
					label: '用户设置',
					icon: 'el-icon-setting',
					component: 'userConfig'
				},
				{
					label: '绑定手机',
					icon: 'el-icon-mobile-phone',
					component: 'bindPhone'
				},
				{
					label: '绑定邮箱',
					icon: 'el-icon-message',
					component: 'bindEmail'
				},
				{
					label: '修改用户名',
					icon: 'el-icon-user-solid',
					component: 'modifyUserName'
				},
				{
					label: '修改密码',
					icon: 'el-icon-lock',
					component: 'modifyPassword'
				},
				{
					label: '实名认证',
					icon: 'el-icon-postcard',
					component: 'realnameAuth'
				}
			]
		};
	},
	computed: {
		currentLabel() {
			return this.menuItems.find(item => item.component === this.currentTab).label;
		},
		visibleMenuItems() {
			return this.menuItems.filter((item) => !item.show || item.show());
		}
	},
	mounted() {
		this.stopWidthObserver = createElementWidthObserver(this.$el, width => {
			this.singleColumn = resolveChatPageLayout(width).singleColumn;
			if (!this.singleColumn) this.menuOpen = false;
		});
		this.init();
		this.$eventBus.$on('switchToPersonalInfo', this.onSwitchToPersonalInfo);
	},
	methods: {
		onSwitchToPersonalInfo() {
			this.switchTab('personalInfo');
		},
		init() {
			const tab = this.$route.query.tab;
			const matched = this.menuItems.find((item) => item.component === tab);
			if (matched) {
				this.menuOpen = false;
				this.currentTab = matched.component;
			}
			this.$nextTick(() => this.onClickTab());
		},
		switchTab(componentName) {
			this.menuOpen = false;
			this.currentTab = componentName;
			this.$nextTick(() => this.onClickTab());
		},
		onClickTab() {
			const componentName = this.currentTab;
			if (componentName && this.$refs[componentName] && this.$refs[componentName].init) {
				this.$refs[componentName].init();
			}
		},
		onSwitchTab(tabValue) {
			const tabString = String(tabValue);
			const matchedByName = this.menuItems.find((item) => item.component === tabString);
			if (matchedByName) {
				this.currentTab = matchedByName.component;
			} else {
				const idx = Number(tabValue);
				if (!Number.isNaN(idx) && this.menuItems[idx]) {
					this.currentTab = this.menuItems[idx].component;
				}
			}
			this.$nextTick(() => this.onClickTab());
		}
	},
	beforeDestroy() {
		if (this.stopWidthObserver) this.stopWidthObserver();
		this.$eventBus.$off('switchToPersonalInfo', this.onSwitchToPersonalInfo);
	}
}
</script>

<style lang="scss" scoped>
.setting-page {
	height: 100vh;
	background: #f5f6fa;

	.setting-aside {
		display: flex;
		flex-direction: column;
		border-right: 1px solid rgba(0, 0, 0, 0.08);
		box-shadow: 2px 0 8px rgba(0, 0, 0, 0.05);
		background: white;

		&.fullscreen {
			width: 260px !important;

			@media (min-width: 1200px) {
				width: 290px !important;
			}
		}

		.nav-menu {
			.nav-item {
				display: flex;
				align-items: center;
				gap: 12px;
				padding: 16px 20px;
				cursor: pointer;
				transition: all 0.3s ease;
				color: #666;
				font-weight: 500;
				border-left: 3px solid transparent;
				margin: 2px 0;

				&:hover {
					background: var(--im-background-active);
					color: var(--im-color-primary);
				}

				&.active {
					background: var(--im-background-active-dark);
					color: var(--im-color-primary);
					border-left-color: var(--im-color-primary);
					font-weight: 600;
				}

				i {
					font-size: 18px;
					width: 20px;
					text-align: center;
				}

				span {
					font-size: 14px;
				}
			}
		}
	}

	.setting-main {
		background: #fcfdff;
		overflow: hidden;

		.content-wrapper {
			height: 100%;
			overflow-y: auto;
			width: 100%;

			.tab-content {
				height: 100%;
				overflow-y: auto;
				padding: 0;
				border-radius: 8px;
				box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
			}
		}
	}
}
</style>
