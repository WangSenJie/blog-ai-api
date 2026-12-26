'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Keep formula rendering independent of external CDNs. The journal loads
// these files only when an entry or preview actually contains math.
hexo.extend.generator.register('journal-math', () => {
  const dist = path.dirname(require.resolve('katex'));
  const files = ['katex.min.js', 'katex.min.css',
    ...fs.readdirSync(path.join(dist, 'fonts')).filter(name => name.endsWith('.woff2')).map(name => 'fonts/' + name)];
  return [...files, 'LICENSE'].map(name => ({
    path: 'lib/journal-math/' + name,
    data: () => fs.createReadStream(path.join(dist, name === 'LICENSE' ? '../LICENSE' : name))
  }));
});
