import Vue from 'vue'
import App from './App'
import router from './router'
import ElementUI from 'element-ui';
import './assets/style/im.scss';
import './assets/style/desktop-auth.scss';
import './assets/iconfont/iconfont.css';
import { createPinia, PiniaVuePlugin } from 'pinia'
import httpRequest from './api/httpRequest';
import * as socketApi from './api/wssocket';
import * as messageType from './api/messageType';
import emotion from './api/emotion.js';
import url from './api/url.js';
import str from './api/str.js';
import element from './api/element.js';
import * as enums from './api/enums.js';
import * as dict from './api/dict.js';
import * as date from './api/date.js';
import './utils/directive/dialogDrag';
import { buildChunkRetryUrl, isChunkLoadError } from './utils/chunkReload';
import { openComponentRef, openComponentRefNextTick } from './utils/uiOpen';
import useChatStore from './store/chatStore.js'
import useFriendStore from './store/friendStore.js'
import useGroupStore from './store/groupStore.js'
import useUserStore from './store/userStore.js'
import useConfigStore from './store/configStore.js'

import { retireLocalSession } from './utils/retireLocalSession.mjs'

retireLocalSession(sessionStorage, localStorage)
Vue.use(PiniaVuePlugin)
const pinia = createPinia()

Vue.use(ElementUI);

// 挂载全局能力
Vue.prototype.$wsApi = socketApi;
Vue.prototype.$msgType = messageType
Vue.prototype.$date = date;
Vue.prototype.$http = httpRequest // http请求方法
Vue.prototype.$emo = emotion; // emo表情
Vue.prototype.$url = url; // url转换
Vue.prototype.$str = str; // 字符串相关
Vue.prototype.$elm = element; // 元素操作
Vue.prototype.$enums = enums; // 枚举
Vue.prototype.$dict = dict; // 字典
Vue.prototype.$eventBus = new Vue(); // 全局事件
Vue.prototype.$openRef = function (refName, ...args) {
  return openComponentRef(this, refName, ...args);
};
Vue.prototype.$openRefNextTick = function (refName, ...args) {
  return openComponentRefNextTick(this, refName, ...args);
};
Vue.config.productionTip = false;

const chatStore = useChatStore(pinia);
const friendStore = useFriendStore(pinia);
const groupStore = useGroupStore(pinia);
const userStore = useUserStore(pinia);
const configStore = useConfigStore(pinia);

Vue.prototype.chatStore = chatStore;
Vue.prototype.friendStore = friendStore;
Vue.prototype.groupStore = groupStore;
Vue.prototype.userStore = userStore;
Vue.prototype.configStore = configStore;

const DEFAULT_SEO = {
  title: '简聊IM - 安全稳定的即时通讯软件',
  description: '简聊IM是一款安全、稳定的即时通讯软件，支持端到端加密、语音视频聊天与多端同步，适用于社交通讯与企业协作。',
  keywords: '简聊IM,即时通讯,IM即时通讯软件,即时聊天软件,企业即时通讯软件,语音聊天软件,语音视频聊天,端到端加密,多端同步,私有化部署,聊天应用',
  robots: 'index,follow'
}

function upsertMetaByName(name, content) {
  if (!content) return;
  let node = document.head.querySelector(`meta[name="${name}"]`);
  if (!node) {
    node = document.createElement('meta');
    node.setAttribute('name', name);
    document.head.appendChild(node);
  }
  node.setAttribute('content', content);
}

function upsertMetaByProperty(property, content) {
  if (!content) return;
  let node = document.head.querySelector(`meta[property="${property}"]`);
  if (!node) {
    node = document.createElement('meta');
    node.setAttribute('property', property);
    document.head.appendChild(node);
  }
  node.setAttribute('content', content);
}

router.afterEach((to) => {
  const seoMeta = [...to.matched]
    .reverse()
    .find(route => route.meta && route.meta.seo)?.meta?.seo || {};
  const seo = { ...DEFAULT_SEO, ...seoMeta };

  document.title = seo.title;
  upsertMetaByName('description', seo.description);
  upsertMetaByName('keywords', seo.keywords);
  upsertMetaByName('robots', seo.robots);
  upsertMetaByProperty('og:type', 'website');
  upsertMetaByProperty('og:title', seo.title);
  upsertMetaByProperty('og:description', seo.description);
});

// SaaS 入口门禁：登录/注册前先处理服务器 ID 逻辑
const configStoreForGuard = useConfigStore(pinia);
let configLoadedForGuard = false;
let configLoadingPromiseForGuard = null;
let configScopeKeyForGuard = '';
let configLoadingScopeKeyForGuard = '';

const getConfigScopeKey = () => {
  const companyCode = (localStorage.getItem('companyCode') || '').trim();
  const scopeActive = localStorage.getItem('companyScopeActive') === '1'
    || sessionStorage.getItem('saasGatePassed') === '1'
    || !!sessionStorage.getItem('accessToken');
  const tokenFlag = sessionStorage.getItem('accessToken') ? 'login' : 'guest';
  return `${tokenFlag}|${scopeActive ? companyCode : ''}`;
};

const ensureConfigLoaded = async () => {
  const scopeKey = getConfigScopeKey();
  if (configLoadedForGuard && configScopeKeyForGuard === scopeKey) return;
  if (configLoadingPromiseForGuard) {
    if (configLoadingScopeKeyForGuard === scopeKey) {
      return configLoadingPromiseForGuard;
    }
    await configLoadingPromiseForGuard;
    return ensureConfigLoaded();
  }
  configLoadingScopeKeyForGuard = scopeKey;
  const loadingPromise = configStoreForGuard.loadConfig({ force: configLoadedForGuard })
    .then(() => {
      configLoadedForGuard = true;
      configScopeKeyForGuard = scopeKey;
    })
    .catch(() => {
      // 加载失败时不置为 loaded，后续路由跳转可继续重试
    })
    .finally(() => {
      if (configLoadingPromiseForGuard === loadingPromise) {
        configLoadingPromiseForGuard = null;
        configLoadingScopeKeyForGuard = '';
      }
    });
  configLoadingPromiseForGuard = loadingPromise;
  return loadingPromise;
};

router.beforeEach(async (to, from, next) => {
  await ensureConfigLoaded();

  const shouldGate = !!configStoreForGuard.saasMode;
  const required = !!configStoreForGuard.saasCompanyCodeRequired;
  const defaultCode = configStoreForGuard && configStoreForGuard.saasDefaultCompanyCode
    ? String(configStoreForGuard.saasDefaultCompanyCode || '').trim()
    : '';
  const fixedCode = configStoreForGuard && configStoreForGuard.fixedCompanyCode
    ? String(configStoreForGuard.fixedCompanyCode || '').trim()
    : '';

  const token = sessionStorage.getItem("accessToken");
  const isLoggedIn = !!token;
  const companyCode = (localStorage.getItem('companyCode') || '').trim();
  const gatePassed = sessionStorage.getItem('saasGatePassed') === '1';
  const p = to && to.path ? to.path : '';
  const testBuild = (configStoreForGuard && configStoreForGuard.testBuild) ? configStoreForGuard.testBuild : {};

  if (testBuild.enabled && (p === '/register' || p === '/password/reset')) {
    next('/login');
    return;
  }

  if (!shouldGate && !configStoreForGuard.configLoadFailed && p === '/server-id') {
    localStorage.removeItem('companyCode');
    localStorage.removeItem('companyName');
    localStorage.removeItem('serverName');
    localStorage.removeItem('companyScopeActive');
    sessionStorage.removeItem('saasGatePassed');
    next('/login');
    return;
  }

  if (!shouldGate && !configStoreForGuard.configLoadFailed && !isLoggedIn) {
    localStorage.removeItem('companyCode');
    localStorage.removeItem('companyName');
    localStorage.removeItem('serverName');
    localStorage.removeItem('companyScopeActive');
    sessionStorage.removeItem('saasGatePassed');
  }

  if (shouldGate && !isLoggedIn) {
    const isAppRoute = p === "/login" || p === "/register" || p === "/password/reset" || p.indexOf("/home") === 0;
    const preferredCode = fixedCode || ((testBuild.enabled && testBuild.serverId) ? testBuild.serverId : defaultCode);

    if (required) {
      if (fixedCode && companyCode !== fixedCode) {
        localStorage.setItem('companyCode', fixedCode);
        localStorage.setItem('companyScopeActive', '1');
        sessionStorage.setItem('saasGatePassed', '1');
        if (p.indexOf('/home') === 0) {
          next('/login');
        } else {
          next();
        }
        return;
      }
      if (!companyCode && testBuild.enabled && testBuild.serverId) {
        localStorage.setItem('companyCode', testBuild.serverId);
        localStorage.setItem('companyScopeActive', '1');
        sessionStorage.setItem('saasGatePassed', '1');
        if (p.indexOf('/home') === 0) {
          next('/login');
        } else {
          next();
        }
        return;
      }
      if (isAppRoute && p !== '/server-id' && !gatePassed) {
        next({ path: '/server-id', query: { next: p || '/login' } });
        return;
      }
    } else {
      if (!companyCode) {
        if (preferredCode) {
          localStorage.setItem('companyCode', preferredCode);
          localStorage.setItem('companyScopeActive', '1');
        }
      }
      sessionStorage.setItem('saasGatePassed', '1');
    }
  }

  if (!isLoggedIn && p.indexOf('/home') === 0) {
    next('/login');
    return;
  }

  next();
});

const CHUNK_RELOAD_MARK_KEY = '__im_chunk_reload__';

router.onError((error) => {
  if (!isChunkLoadError(error)) {
    throw error;
  }
  const currentPath = (router && router.currentRoute && router.currentRoute.fullPath) || window.location.pathname || '/';
  const lastReloadPath = sessionStorage.getItem(CHUNK_RELOAD_MARK_KEY);
  if (lastReloadPath === currentPath) {
    sessionStorage.removeItem(CHUNK_RELOAD_MARK_KEY);
    console.error('[router] chunk reload retry failed:', error);
    return;
  }
  sessionStorage.setItem(CHUNK_RELOAD_MARK_KEY, currentPath);
  window.location.replace(buildChunkRetryUrl());
});

router.afterEach(() => {
  sessionStorage.removeItem(CHUNK_RELOAD_MARK_KEY);
});

new Vue({
  el: '#app',
  router,
  pinia,
  render: h => h(App)
})
