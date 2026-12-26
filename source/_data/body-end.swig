<script>
document.addEventListener('click', async event => {
  const button = event.target.closest('.post-share-btn');
  if (!button) return;

  const shareBox = button.closest('.post-share');
  if (!shareBox) return;

  const url = shareBox.dataset.shareUrl;
  const title = shareBox.dataset.shareTitle;
  const status = shareBox.querySelector('.post-share-status');
  const action = button.dataset.shareAction;

  const setStatus = message => {
    if (status) status.textContent = message;
  };

  if (action === 'copy') {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const input = document.createElement('textarea');
        input.value = url;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setStatus('链接已复制');
    } catch (error) {
      setStatus('复制失败，请手动复制地址');
    }
    return;
  }

  if (action === 'native') {
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        setStatus('已打开系统分享');
      } catch (error) {
        if (error && error.name !== 'AbortError') {
          setStatus('系统分享失败，请改用复制链接');
        }
      }
    } else {
      setStatus('当前浏览器不支持系统分享，请使用复制链接');
    }
  }
});
</script>

<script>
window.__BLOG_AI_CONFIG__ = window.__BLOG_AI_CONFIG__ || {
  apiBaseUrl: 'https://blog-ai-api.vercel.app',
  dataBasePath: '/ai-data',
  apiTimeoutMs: 20000,
  memoryV1Enabled: true,
  memoryTimeoutMs: 5000
};
</script>
<template id="guide-scripts">
  <script src="/js/blog-ai-retrieval.js"></script>
  <script src="/js/blog-ai-agent.js"></script>
</template>
<script>
(() => {
  const scripts = document.querySelector('#guide-scripts').content.querySelectorAll('script');
  const button = document.querySelector('#blog-ai-agent-root button');
  if (!button) return;
  const load = src => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
  button.onclick = async () => {
    button.disabled = true;
    button.querySelector('span').textContent = '加载中…';
    try {
      for (const source of scripts) {
        if (source.dataset.loaded) continue;
        await load(source.getAttribute('src'));
        source.dataset.loaded = 'true';
      }
      const toggle = document.querySelector('#blog-ai-agent-root button');
      if (toggle === button) throw new Error();
      toggle.click();
    } catch {
      button.disabled = false;
      button.querySelector('span').textContent = '重试向导';
    }
  };
})();
</script>
{% if page.type == 'categories' %}<script async src="/js/category-explorer.js"></script>{% endif %}
