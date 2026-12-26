{% include '_partials/header/brand.swig' %}
{{ partial('_partials/header/menu.swig', {}, {cache: theme.cache.enable}) }}
<div class="site-tools">
  <button type="button" class="popup-trigger" aria-label="搜索笔记">
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/></svg>
    <span>搜索笔记</span>
  </button>
  <div id="blog-ai-agent-root">
    <button type="button" class="blog-ai-agent__toggle" aria-expanded="false" aria-label="站内向导">
      <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" fill="none" aria-hidden="true">
        <path d="M10.5 4c1.5 6.8 2.5 7.8 9 9-6.5 1.2-7.5 2.2-9 9-1.3-6.8-2.3-7.8-9-9 6.7-1.2 7.7-2.2 9-9Z"/><path d="M19 1v7M15.5 4.5h7"/>
      </svg>
      <span>站内向导</span>
    </button>
  </div>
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
