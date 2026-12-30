// 设备类别保持稳定，窗口宽度只交给各页的响应式布局处理。
// 该判断不授予原生能力，也不参与客户端身份、登录或端点选择。
export function isDesktopBrowser(browser) {
  if (!browser || !browser.userAgent) return false;
  if (browser.userAgentData && browser.userAgentData.mobile) return false;
  if (/Android|iPhone|iPad|iPod|Mobile|Tablet|Silk\/|Kindle/i.test(browser.userAgent)) return false;
  // iPadOS 请求桌面站点时也会报告 MacIntel。
  return !(browser.platform === 'MacIntel' && browser.maxTouchPoints > 1);
}
