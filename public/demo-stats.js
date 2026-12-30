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
    if (params.has('link') || (download && download !== base + 'downloads/Jianliao-Desktop-1.3.0-win-x64.zip')) return '';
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
