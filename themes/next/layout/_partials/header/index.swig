{% include '_partials/header/brand.swig' %}
{{ partial('_partials/header/menu.swig', {}, {cache: theme.cache.enable}) }}
<div class="site-tools">
  <button type="button" class="popup-trigger" aria-label="搜索笔记">
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/></svg>
    <span>搜索笔记</span>
  </button>
  <div id="blog-ai-agent-root"></div>
  <div class="site-nav-toggle">
    <button type="button" class="toggle" aria-label="{{ __('accessibility.nav_toggle') }}" aria-controls="menu" aria-expanded="false">
      <span class="toggle-line toggle-line-first"></span>
      <span class="toggle-line toggle-line-middle"></span>
      <span class="toggle-line toggle-line-last"></span>
    </button>
  </div>
</div>
{{ partial('_partials/search/index.swig', {}, {cache: theme.cache.enable}) }}
{{- next_inject('header') }}
