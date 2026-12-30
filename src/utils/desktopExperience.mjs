// 设备分类仅用于桌面历史会话恢复。所有设备共用视觉样式，布局随可用宽度调整。
// 该判断不授予原生能力，也不参与客户端身份、登录或端点选择。
export function isDesktopBrowser(browser) {
  if (!browser || !browser.userAgent) return false;
  if (browser.userAgentData && browser.userAgentData.mobile) return false;
  if (/Android|iPhone|iPad|iPod|Mobile|Tablet|Silk\/|Kindle/i.test(browser.userAgent)) return false;
  // iPadOS 请求桌面站点时也会报告 MacIntel。
  return !(browser.platform === 'MacIntel' && browser.maxTouchPoints > 1);
}
