<template>
  <div id="app">
    <electron-menu></electron-menu>
    <router-view></router-view>
    <div v-if="versionGate.visible" class="client-version-gate" role="dialog" aria-modal="true">
      <div class="client-version-gate__card">
        <i class="el-icon-warning-outline client-version-gate__icon"></i>
        <h2>客户端需要更新</h2>
        <p>当前版本 {{ versionGate.currentVersion || '未知' }} 已停止支持，请升级后继续使用。</p>
        <p v-if="versionGate.latestVersion" class="client-version-gate__meta">
          最新版本：{{ versionGate.latestVersion }}
        </p>
        <el-button type="primary" @click="openClientUpdate">立即更新</el-button>
      </div>
    </div>
  </div>
</template>

<script>
import ElectronMenu from './components/common/ElectronMenu.vue';
import './assets/style/desktop-overlays.scss';
import './assets/style/desktop-landing.scss';
import useConfigStore from './store/configStore';
import { getClientRuntime, getVersionCheckParams } from './api/clientRuntime';


export default {
  name: 'App',
  components: { ElectronMenu },
  data() {
    return {
      versionGate: {
        visible: false,
        platform: '',
        currentVersion: '',
        latestVersion: '',
        updateUrl: ''
      }
    };
  },
  mounted() {
    const configStore = useConfigStore();
    const hasElectronApi = !!(window.electronAPI && window.electronAPI.sendEvent && window.electronAPI.invoke);
    window.addEventListener('client-version-required', this.handleClientVersionRequired);
    this.checkClientVersion();

    // 方式1: 直接通过 electronAPI 检测（正常路径）
    if (hasElectronApi) {
      configStore.setElectronMode(true)
      window.electronAPI.invoke('isFullScreen').then(fullScreen => {
        configStore.setFullScreen(fullScreen);
      })
    }
    // 方式2: 兜底方案 - 通过 userAgent 检测是否在 Electron）
    else if (/electron/i.test(navigator.userAgent)) {
      console.warn('[App] Electron detected via userAgent, but window.electronAPI not available');
      configStore.setElectronMode(true)
      // 尝试延迟再次检查 electronAPI（可能是加载延迟）
      setTimeout(() => {
        if (window.electronAPI && window.electronAPI.invoke) {
          window.electronAPI.invoke('isFullScreen').then(fullScreen => {
            configStore.setFullScreen(fullScreen);
          })
        } else {
          console.warn('[App] electronAPI still not available after delay');
        }
      }, 500)
    }

    // 全局消息和部分弹窗由 Element UI 直接挂载到 body。
    document.body.classList.toggle('desktop-overlays', configStore.desktopMode);
    document.body.classList.toggle('desktop-web', configStore.desktopMode && !configStore.electronMode);

    // 监听路由变化，通知主进程调整窗口大小

    // SaaS entry gate moved to router.beforeEach (see src/main.js)

    if (!hasElectronApi) {
      return;
    }

    this.$router.afterEach((to) => {
      const routeName = to.name || '';
      const routePath = to.path || '';
      const routeFullPath = to.fullPath || '';

      // 通过IPC通知主进程
      if (window.electronAPI && window.electronAPI.sendEvent) {
        try {
          window.electronAPI.sendEvent('routeChange', routePath);
        } catch (error) {
          console.error('[App] Failed to send routeChange:', error);
        }
      } else {
        console.warn('[App] electronAPI not available for routeChange');
      }
    });
  },
  beforeDestroy() {
    document.body.classList.remove('desktop-overlays');
    document.body.classList.remove('desktop-web');
    window.removeEventListener('client-version-required', this.handleClientVersionRequired);
  },
  methods: {
    checkClientVersion() {
      const params = getVersionCheckParams();
      if (!params.versionName || !['WEB', 'WINDOWS'].includes(params.platform)) {
        return;
      }
      this.$http.get('/system/checkVersion', {
        params,
        hideErrorMessage: true,
        includeBootstrapCandidates: true
      }).then((result) => {
        if (!result || !result.clientConfigMatched || !result.updateAvailable) {
          return;
        }
        if (result.forceUpdate || result.versionBlocked) {
          this.showVersionGate(result);
          return;
        }
        const noticeKey = `client-version-notice:${params.platform}:${params.versionName}:${params.buildId || ''}:${result.latestVersion || ''}`;
        if (sessionStorage.getItem(noticeKey) || !result.updateUrl) {
          return;
        }
        sessionStorage.setItem(noticeKey, '1');
        this.$confirm(`发现新版本 ${result.latestVersion || ''}，是否立即更新？`, '版本更新', {
          confirmButtonText: '立即更新',
          cancelButtonText: '稍后再说',
          type: 'info'
        }).then(() => this.openUpdateUrl(result.updateUrl)).catch(() => {});
      }).catch(() => {});
    },
    handleClientVersionRequired(event) {
      this.showVersionGate((event && event.detail) || {});
    },
    showVersionGate(result) {
      const runtime = getClientRuntime();
      this.versionGate = {
        visible: true,
        platform: result.platform || runtime.platform,
        currentVersion: result.currentVersion || runtime.version,
        latestVersion: result.latestVersion || '',
        updateUrl: result.updateUrl || ''
      };
    },
    openClientUpdate() {
      if (this.versionGate.updateUrl) {
        this.openUpdateUrl(this.versionGate.updateUrl);
        return;
      }
      if (this.versionGate.platform === 'WEB') {
        window.location.reload();
        return;
      }
      this.$message.warning('请联系管理员获取最新版客户端');
    },
    openUpdateUrl(url) {
      const value = String(url || '').trim();
      if (/^https:\/\//i.test(value)) {
        window.open(value, '_blank', 'noopener,noreferrer');
      }
    }
  }
}
</script>

<style lang="scss">
#app {
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  position: absolute !important;
  top: 0 !important;
  left: 0 !important;
  right: 0 !important;
  bottom: 0 !important;
  height: 100% !important;
  width: 100% !important;
  margin: 0 !important;
  padding: 0 !important;
  border: none !important;
  background: white !important;
  color: var(--im-text-color);
  font-family: var(--im-font-family);
  overflow: hidden !important;
}

.client-version-gate {
  position: fixed;
  inset: 0;
  z-index: 100000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(15, 23, 42, 0.72);
  backdrop-filter: blur(6px);
}

.client-version-gate__card {
  width: min(420px, 100%);
  padding: 34px 30px;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 24px 70px rgba(15, 23, 42, 0.28);
  text-align: center;
}

.client-version-gate__icon {
  color: #e6a23c;
  font-size: 46px;
}

.client-version-gate__card h2 {
  margin: 16px 0 10px;
  color: #1f2937;
  font-size: 22px;
}

.client-version-gate__card p {
  margin: 0 0 18px;
  color: #606266;
  line-height: 1.7;
}

.client-version-gate__card .client-version-gate__meta {
  margin-top: -10px;
  color: #909399;
  font-size: 13px;
}
</style>
