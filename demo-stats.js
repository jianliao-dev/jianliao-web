(function () {
  if (location.origin !== 'https://jianliao-dev.github.io' || !location.pathname.startsWith('/jianliao-web/')) return;

  const queue = window._paq = window._paq || [];
  const tracker = 'https://data.atlasmesh.io/';
  const base = location.origin + '/jianliao-web/';
  queue.push(['setTrackerUrl', tracker + 'collect']);
  queue.push(['setSiteId', '21']);
  queue.push(['disableCookies']);
  queue.push(['setCustomUrl', base]);
  queue.push(['setReferrerUrl', '']);
  queue.push(['setDocumentTitle', '简聊 Web']);
  // 仅统计公开页面和官方安装包，排除聊天链接和附件。
  queue.push(['setCustomRequestProcessing', function (query) {
    const params = new URLSearchParams(query);
    const download = params.get('download');
    const packages = ['1.3.0', '1.3.1'].map(version => base + 'downloads/Jianliao-Desktop-' + version + '-win-x64.zip');
    if (params.has('link') || (download && !packages.includes(download))) return '';
    params.delete('urlref');
    params.set('url', base);
    params.set('action_name', '简聊 Web');
    return params.toString();
  }]);
  queue.push(['trackPageView']);
  queue.push(['enableLinkTracking']);
  const script = document.createElement('script');
  script.async = true;
  script.src = tracker + 's.js';
  document.head.appendChild(script);
})();
