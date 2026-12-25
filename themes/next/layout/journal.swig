{% extends '_layout.swig' %}
{% import '_macro/sidebar.swig' as sidebar_template with context %}

{% block title %}随记 | {{ title }}{% endblock %}
{% block class %}journal{% endblock %}
{% block content %}
  <div class="journal-head">
    <h1>随记</h1>
    <div class="journal-actions">
      <button id="journal-login" hidden>作者登录</button>
      <button id="journal-export" aria-label="导出全部随记" hidden>导出</button>
      <button id="journal-logout" hidden>退出</button>
      <button id="journal-new" class="journal-primary" hidden>写随记</button>
    </div>
  </div>
  <p class="journal-intro">{{ page.description }}</p>
  <div class="journal-filters" role="group" aria-label="按类型浏览">
    <button data-kind="all" aria-pressed="true">全部</button>
    <button data-kind="life" aria-pressed="false">日常</button>
    <button data-kind="thought" aria-pressed="false">想法</button>
  </div>
  <p id="journal-notice" role="status"></p>
  <div id="journal-feed"></div>
  <div id="journal-empty" hidden>
    <svg width="238" height="124" viewBox="0 0 238 124" fill="none" aria-hidden="true">
      <circle cx="134" cy="60" r="53" fill="#edf7fa"/>
      <circle cx="167" cy="34" r="11" fill="#ffcf96"/>
      <g stroke-linecap="round" stroke-linejoin="round" stroke-width="2">
        <path d="M23 88H211M46 95H90M147 95h52M84 102h52M77 46h-9a7 7 0 0 0-14 0H40M192 67l-15-11-24 15-13-7-33 23" stroke="#afceda"/>
        <path fill="#fff" stroke="#184761" d="M112 23v50H78Q99 57 112 23Z"/>
        <path fill="#19909a" d="M118 36v37h23q-9-19-23-37"/>
        <path fill="#184761" d="M71 77h78l-11 11H85Z"/>
        <path d="M139 18q5 0 7 5 3-5 7-5M34 88h160" stroke="#167784"/>
      </g>
    </svg>
    <p></p>
  </div>
  <button id="journal-more" hidden>加载更多</button>
  <noscript>请启用 JavaScript 浏览随记。</noscript>
  <dialog id="journal-auth" aria-labelledby="journal-auth-title">
    <form method="dialog">
      <h2 id="journal-auth-title">作者登录</h2>
      <input type="text" name="username" value="DMH" autocomplete="username" hidden>
      <label for="journal-key">写作密钥</label>
      <input id="journal-key" type="password" autocomplete="current-password" required autofocus>
      <p role="alert"></p>
      <div class="journal-actions">
        <button type="button" data-cancel>取消</button>
        <button class="journal-primary">登录</button>
      </div>
    </form>
  </dialog>
  <dialog id="journal-editor" aria-labelledby="journal-editor-title">
    <form method="dialog">
      <h2 id="journal-editor-title">写随记</h2>
      <div class="journal-options">
        <label><input type="radio" name="kind" value="life" checked> 日常</label>
        <label><input type="radio" name="kind" value="thought"> 想法</label>
      </div>
      <textarea aria-label="随记正文" rows="7" maxlength="3000" placeholder="今天想记下什么？" required autofocus></textarea>
      <div class="journal-counter"><span>发布后所有人可见</span><output></output></div>
      <p role="alert"></p>
      <div class="journal-actions">
        <button type="button" data-cancel>取消</button>
        <button class="journal-primary">公开发布</button>
      </div>
    </form>
  </dialog>
  <script defer src="{{ url_for('js/journal.js') }}"></script>
{% endblock %}
{% block sidebar %}{{ sidebar_template.render(false) }}{% endblock %}
