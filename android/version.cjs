'use strict';
const { metadata } = require('../apk/updates.js');
const app = require('../apk/app.json');

function fromTag(tag) {
  if (typeof tag !== 'string' || !/^apk-v[0-9]+\.[0-9]+\.[0-9]+$/.test(tag))
    throw Error('Expected apk-vX.Y.Z');
  const config = metadata({ ...app, versionName: tag.slice(5) });
  if (config.tag !== tag || config.versionCode < metadata(app).versionCode)
    throw Error('Invalid tag or version below the local baseline');
  return config;
}
module.exports = { fromTag };
