{% extends '_layout.swig' %}
{% import '_macro/sidebar.swig' as sidebar_template with context %}

{% block title %}{{ title }}{%- if theme.index_with_subtitle and subtitle %} - {{ subtitle }}{%- endif %}{% endblock %}
{% block class %}index posts-expand{% endblock %}

{% block banner %}
{% if not page.prev %}
  <section class="home-hero" aria-labelledby="home-title">
    <div class="home-intro">
      <h1 id="home-title">{{ title }}</h1>
      <p>{{ subtitle }}</p>
      <nav class="home-topics" aria-label="常用分类">
        <a href="{{ url_for('categories/数学/') }}">数学</a>
        <a href="{{ url_for('categories/机器学习与深度学习/') }}">机器学习</a>
        <a href="{{ url_for('categories/算法题/') }}">算法题</a>
        <a href="{{ url_for('categories/从零开始——AI应用开发/') }}">AI 应用</a>
      </nav>
    </div>
  </section>
{% endif %}
{% endblock %}

{% block content %}
  <header class="notes-heading">
    {% if page.prev %}<h1>往期笔记 <small>第 {{ page.current }} 页</small></h1>{% else %}<h2>最新笔记</h2>{% endif %}
    <a href="{{ url_for(config.archive_dir + '/') }}">全部归档 <span aria-hidden="true">→</span></a>
  </header>
  {%- for post in page.posts.toArray() %}
    <article itemscope itemtype="http://schema.org/Article" class="note-row post-block">
      <time itemprop="datePublished" datetime="{{ moment(post.date).format() }}">{{ date(post.date, 'YYYY.MM.DD') }}</time>
      <div class="note-text">
        <h3 class="post-title" itemprop="headline">
          {{ next_url(post.link or post.path, post.title or __('post.untitled'), {class: 'post-title-link', itemprop: 'url'}) }}
        </h3>
        {% if post.description or post.excerpt %}
          <p itemprop="description">{{ post.description or truncate(strip_html(post.excerpt), {length: 100}) }}</p>
        {% endif %}
      </div>
      {% if post.categories and post.categories.length %}
        {% set cat = post.categories.last() %}
        <a class="note-category" href="{{ url_for(cat.path) }}" rel="index">{{ cat.name }}</a>
      {% endif %}
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>
    </article>
  {%- endfor %}
  {% include '_partials/pagination.swig' %}
{% endblock %}

{% block sidebar %}{{ sidebar_template.render(false) }}{% endblock %}
