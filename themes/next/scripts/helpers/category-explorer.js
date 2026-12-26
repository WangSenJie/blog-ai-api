/* global hexo */
'use strict';

// Use Hexo's published posts and canonical paths so the explorer is ready
// in the first HTML response, independently of the AI search index.
hexo.extend.helper.register('category_explorer_tree', categories => {
  const roots = [];
  const nodes = new Map();
  const byName = (a, b) => a.name.localeCompare(b.name, 'zh-CN');

  for (const category of categories.toArray()) {
    const articles = category.posts.toArray();
    if (!articles.length) continue;
    nodes.set(category._id, {
      name: category.name,
      path: category.path,
      parent: category.parent,
      children: [],
      total: articles.length,
      articles
    });
  }

  for (const node of nodes.values()) {
    const parent = nodes.get(node.parent);
    (parent ? parent.children : roots).push(node);
  }

  // Hexo includes descendants' posts on every ancestor. Only list each
  // article at the deepest matching level, keeping the full counts above.
  function prepare(node) {
    const nested = new Set(node.children.flatMap(child => child.articles.map(post => post._id)));
    node.articles = node.articles.filter(post => !nested.has(post._id)).sort((a, b) =>
      b.date - a.date || a.title.localeCompare(b.title, 'zh-CN'));
    node.children.sort(byName).forEach(prepare);
  }
  roots.sort(byName).forEach(prepare);
  return roots;
});
