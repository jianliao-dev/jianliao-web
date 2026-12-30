<template>
    <div class="electron-menu" v-if="configStore.electronMode">
        <div class="drag-ctrl"></div>
        <div class="icon iconfont icon-minimize" @click="onMinimize()"> </div>
        <div v-if="isShowMaximize && isFullScreen" class="icon iconfont icon-unmaximize" @click="onUnmaximize()"></div>
        <div v-if="isShowMaximize && !isFullScreen" class="icon iconfont icon-maximize" @click="onMaximize()"></div>
        <div class="icon iconfont icon-close" @click="onClose()"> </div>
    </div>
</template>
<script>
import useConfigStore from '../../store/configStore'
export default {
    name: "electronMenu",
    methods: {
        sendEvent(eventName) {
            if (window.electronAPI && window.electronAPI.sendEvent) {
                try {
                    window.electronAPI.sendEvent(eventName);
                } catch (error) {
                    console.error(`[ElectronMenu] Failed to send event "${eventName}":`, error);
                }
            }
        },
        onMinimize() {
            this.sendEvent('minimize');
        },
        onUnmaximize() {
            this.sendEvent('unmaximize');
        },
        onMaximize() {
            this.sendEvent('maximize');
        },
        onClose() {
            this.sendEvent('close');
        }
    },
    computed: {
        isFullScreen() {
            return useConfigStore().fullScreen;
        },
        isShowMaximize() {
            return this.$route.name != 'Login' && this.$route.name != 'Register' && this.$route.name != 'ResetPwd'
        }
    },
    mounted() {
        if (window.electronAPI && window.electronAPI.receive) {
            window.electronAPI.receive('windowMaximized', () => {
                useConfigStore().setFullScreen(true);
            });
            window.electronAPI.receive('windowUnmaximized', () => {
                useConfigStore().setFullScreen(false);
            });
        }
    }
}
</script>
<style scoped lang="scss">
.electron-menu {
    position: fixed;
    top: 0;
    display: flex;
    width: 100%;
    height: 25px;
    z-index: 9999;
    align-items: center;


    .drag-ctrl {
        flex: 1;
        height: 100%;
        -webkit-app-region: drag;
        cursor: move;
    }

    .icon {
        margin: 0 8px;
        color: var(--im-text-color);
        font-weight: 600;
        font-size: 14px;
        cursor: pointer;
        padding: 2px;
        border-radius: 5px;
        -webkit-app-region: no-drag;
        &:hover {
            background: #ddd;
        }
    }
}
</style>
