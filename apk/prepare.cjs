'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {metadata} = require('./updates.js');

// 只在 APK 构建时扩展共用首页。ESA 的网页构建不包含更新脚本、按钮或网络请求。
module.exports = (root, files) => {
  const config = process.env.ELSTOOL_BUILD_TAG
    ? require('../android/version.cjs').fromTag(process.env.ELSTOOL_BUILD_TAG)
    : metadata(require('./app.json'));
  const read = file => fs.readFileSync(path.join(root, file), 'utf8');
  let html = read('index.html');
  function insert(before, content) {
    if (html.split(before).length !== 2) throw new Error('请核对共用首页中的插入位置 ' + before);
    html = html.replace(before, () => content + '\n' + before);
  }

  for (const file of ['updates.js', 'panel.js', 'panel.css']) files.add('apk/' + file);
  insert('</head>', [
    '  <link rel="stylesheet" href="./apk/panel.css">',
    '  <script defer src="./apk/updates.js"></script>',
    '  <script defer src="./apk/panel.js" data-repository="' + config.repository +
      '" data-version="' + config.versionName + '"></script>'
  ].join('\n'));
  insert('        <button class="icon-btn" id="theme"', '        <button id="app-update" aria-haspopup="dialog" aria-controls="app-versions">检查更新</button>');
  insert('</body>', read('apk/panel.html').trimEnd());
  console.log('APK 网页资源 ' + config.versionName + '，Android versionCode ' + config.versionCode);
  return {
    'index.html': html,
    'apk/version.json': JSON.stringify(config, null, 2) + '\n'
  };
};
