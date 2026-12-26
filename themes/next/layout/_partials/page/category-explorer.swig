{% macro branch(node, root = false) %}
  <li class="category-explorer__branch{% if root %} is-open{% endif %}">
    <div class="category-explorer__branch-head">
      <button class="category-explorer__branch-toggle" type="button" aria-expanded="{{ root }}" aria-label="切换 {{ node.name | escape }}">
        <i aria-hidden="true"></i>
      </button>
      <a class="category-explorer__branch-link" href="{{ url_for(node.path) | escape }}">{{ node.name | escape }}</a>
      <span class="category-explorer__branch-count">{{ node.total }}</span>
    </div>
    <div class="category-explorer__branch-body"{% if not root %} inert{% endif %}>
      <div>
        {% if node.children.length %}
          <ul class="category-explorer__tree">
            {% for child in node.children %}{{ branch(child) }}{% endfor %}
          </ul>
        {% endif %}
        {% if node.articles.length %}
          <ul class="category-explorer__articles">
            {% for post in node.articles %}
              <li class="category-explorer__article"><a href="{{ url_for(post.path) | escape }}">{{ post.title | escape }}</a></li>
            {% endfor %}
          </ul>
        {% endif %}
      </div>
    </div>
  </li>
{% endmacro %}

{% set roots = category_explorer_tree(site.categories) %}
<div class="category-all-page">
  <div class="category-all-title">共 {{ roots.length }} 个大类</div>
  <div class="category-all">
    {% if roots.length %}
      <section class="category-explorer" aria-label="分类导航">
        <aside class="category-explorer__catalog" aria-label="全部分类">
          <div class="category-explorer__catalog-label">全部分类</div>
          <div class="category-explorer__picker-list">
            {% for node in roots %}
              <button class="category-explorer__picker{% if loop.first %} is-active{% endif %}"
                      type="button" aria-controls="category-panel-{{ loop.index }}" aria-pressed="{{ loop.first }}">
                <span>{{ ('AI 应用开发' if node.name == '从零开始——AI应用开发' else node.name) | escape }}</span>
                <em>{{ node.total }}</em>
              </button>
            {% endfor %}
          </div>
        </aside>
        {% for node in roots %}
          <div class="category-explorer__detail" id="category-panel-{{ loop.index }}"{% if not loop.first %} hidden{% endif %}>
            <div class="category-explorer__detail-heading">
              <span>知识路径</span>
              <h2>{{ node.name | escape }}</h2>
              <p>展开分类分支，直达对应的文章。</p>
            </div>
            <ul class="category-explorer__tree category-explorer__tree--root">{{ branch(node, true) }}</ul>
          </div>
        {% endfor %}
      </section>
    {% else %}
      <p class="category-explorer__empty">暂时还没有分类内容。</p>
    {% endif %}
  </div>
</div>
