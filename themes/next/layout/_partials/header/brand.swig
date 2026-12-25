<a href="{{ config.root }}" class="brand" rel="start" aria-label="{{ title }} 首页">
  <svg width="42" height="42" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#1c4562" d="M23 3 6 30l16-4z"/>
    <path fill="#14838e" d="m26 9 1 17 14 4z"/>
    <path fill="#1c4562" d="M4 32h40l-6 6H11z"/>
    <path fill="none" stroke="#14838e" stroke-linecap="round" stroke-width="2.4" d="M6 43Q11 40 16 42T26 42T36 42L41 43"/>
  </svg>
  {% if not is_home() or page.current > 1 %}<span class="site-title">{{ title }}</span>{% endif %}
</a>
