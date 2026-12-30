import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { isDesktopBrowser } from '../src/utils/desktopExperience.mjs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('电脑浏览器按设备识别，窄窗口和触屏笔记本也保留桌面布局', () => {
  for (const browser of [
    { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/131', maxTouchPoints: 10, userAgentData: { mobile: false } },
    { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Firefox/127' },
    { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X) Safari/605', platform: 'MacIntel', maxTouchPoints: 0 }
  ]) {
    assert.equal(isDesktopBrowser(browser), true);
  }
});

test('手机、平板和桌面模式 iPad 不启用电脑端样式及会话补缺', () => {
  for (const browser of [
    null, {}, { userAgent: 'Mozilla/5.0', userAgentData: { mobile: true } },
    { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS) Mobile/15E148' },
    { userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/133', userAgentData: { mobile: false } },
    { userAgent: 'Mozilla/5.0 (iPad; CPU OS)' },
    { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X) Safari/605', platform: 'MacIntel', maxTouchPoints: 5 }
  ]) {
    assert.equal(isDesktopBrowser(browser), false);
  }
});

test('电脑网页和 Electron 共用界面、补缺和恢复期间的移除保护', () => {
  assert.match(read('src/store/configStore.js'), /desktopMode: state => state\.electronMode \|\| isDesktopBrowser/);
  assert.match(read('src/App.vue'), /toggle\('desktop-overlays', configStore\.desktopMode\)/);
  for (const page of ['Login', 'Register', 'ResetPwd', 'ServerId', 'Chat', 'Friend', 'Group', 'Setting']) {
    assert.match(read('src/view/' + page + '.vue'), /configStore\.desktopMode/);
  }
  assert.match(read('src/view/Home.vue'), /restoreDesktopConversations\(\) \{\s*if \(!this\.configStore\.desktopMode/);
  assert.match(read('src/store/chatStore.js'), /useConfigStore\(\)\.desktopMode && !this\.desktopRecovered/);
});

test('原生标题栏和截图仅在 Electron 显示，网页保留全屏开关', () => {
  assert.match(read('src/components/common/ElectronMenu.vue'), /v-if="configStore\.electronMode"/);
  assert.match(read('src/components/chat/ChatBox.vue'), /v-if="configStore\.electronMode" title="截图/);
  assert.match(read('src/view/Home.vue'), /v-if="!configStore\.electronMode"[^>]*onSwtichFullScreen/);
  for (const file of ['api/clientRuntime.js', 'api/runtimeEndpoint.js', 'components/common/ElectronMenu.vue']) {
    assert.doesNotMatch(read('src/' + file), /desktopMode/);
  }
});
