'use strict';

// 无 DOM 的发布规则，构建、单元测试和打包后的 WebView 使用同一份逻辑。
(function () {
  const triplet = /^(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$/;

  function versionCode(name) {
    const parts = typeof name === 'string' && triplet.exec(name);
    if (!parts) return 0;
    return Number(parts[1]) * 1000000 + Number(parts[2]) * 1000 + Number(parts[3]);
  }

  function metadata({repository, versionName}) {
    if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(repository)) {
      throw new Error('请在 apk/app.json 中填写 GitHub 用户名/仓库名');
    }
    const code = versionCode(versionName);
    if (!code) throw new Error('APK 版本需为 X.Y.Z，每段为 0 到 999 的整数且不能全为零');
    const releases = 'https://github.com/' + repository + '/releases';
    return { repository, versionName, versionCode: code, releases, tag: 'apk-v' + versionName, asset: 'Elstool.apk' };
  }

  // 只认独立的 Android 发布标签。忽略网页版本、草稿、预发布、未完成的附件和任意外链。
  function selectRelease(config, list) {
    if (!Array.isArray(list)) throw new TypeError('GitHub 响应格式错误');
    let best = null, pending = 0;
    for (const release of list) {
      if (!release || release.draft !== false || release.prerelease !== false) continue;
      const tag = release.tag_name;
      if (typeof tag !== 'string' || !tag.startsWith('apk-v')) continue;
      const name = tag.slice(5);
      const code = versionCode(name);
      if (!code || (best && best.code >= code)) continue;
      const expected = config.releases + '/download/' + tag + '/' + config.asset;
      const file = Array.isArray(release.assets) && release.assets.find(a =>
        a?.name === config.asset && a.state === 'uploaded' && Number.isSafeInteger(a.size) &&
        a.size > 0 && a.browser_download_url === expected
      );
      if (!file) {
        pending = Math.max(pending, code);
        continue;
      }
      best = {
        name, code, download: expected, size: file.size,
        digest: typeof file.digest === 'string' ? file.digest : '',
        details: config.releases + '/tag/' + tag,
        notes: typeof release.body === 'string' ? release.body.trim().slice(0, 1200) : ''
      };
    }
    if (best && best.code > config.versionCode) return {status:'available', release:best};
    if (pending > config.versionCode || (!best && pending)) return {status:'pending'};
    if (!best) return {status:'empty'};
    return {status:best.code === config.versionCode ? 'current' : 'ahead', release:best};
  }

  async function check(config, request = fetch, timeout = 9000) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timeout);
    try {
      const url = 'https://api.github.com/repos/' + config.repository + '/releases?per_page=100';
      const response = await request(url, {
        headers:{Accept:'application/vnd.github+json'}, signal:abort.signal,
        cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer', redirect:'error'
      });
      if (response.status === 429 || response.status === 403) return {status:'limited'};
      if (response.status === 404) return {status:'missing'};
      if (!response.ok) return {status:'service'};
      const releases = await response.json();
      return selectRelease(config, releases);
    } catch (error) {
      if (abort.signal.aborted) return {status:'timeout'};
      return {status: error instanceof SyntaxError ? 'service' : 'network'};
    } finally { clearTimeout(timer); }
  }

  const api = {versionCode, metadata, selectRelease, check};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.ElstoolReleases = Object.freeze(api);
})();
