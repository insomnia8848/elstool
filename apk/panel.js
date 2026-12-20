'use strict';

(() => {
  const api = window.ElstoolReleases;
  const data = document.currentScript.dataset;
  const config = api.metadata({repository:data.repository, versionName:data.version});
  const get = id => document.getElementById(id);
  const button = get('app-update');
  const dialog = get('app-versions');
  const retry = get('update-retry');
  const download = get('update-download');
  const notes = get('update-notes');
  let pending = null;
  let last = null;
  let lastStart = -Infinity;
  let lastNotice = '';
  const messages = {
    checking:['正在检查更新…','正在连接 GitHub，关闭窗口后仍可使用工具。'],
    empty:['暂未发布安装包','此仓库还没有可用的 Android 正式版。'],
    pending:['安装包尚未就绪','已找到版本记录，暂未找到匹配的正式安装包。请稍后重试。'],
    current:['已是最新版本','当前安装的版本与 GitHub 正式版一致。'],
    ahead:['没有更高版本','当前版本高于已发布的版本，无需降级。'],
    missing:['无法找到发布仓库','请确认仓库仍然公开，或在 GitHub 查看版本。'],
    network:['无法连接 GitHub','请检查网络后重试。已安装的工具仍可离线使用。'],
    timeout:['检查超时','GitHub 未能及时响应。请稍后重试。'],
    service:['暂时无法检查','GitHub 服务或返回的数据异常。请稍后重试。'],
    limited:['GitHub 暂时限制访问','请稍后再试，或直接到 GitHub 查看版本。']
  };
  get('update-installed').textContent = '当前版本 v' + config.versionName;

  function paint(result) {
    const {status, release} = result;
    const available = status === 'available';
    button.dataset.state = status;
    button.textContent = available ? '有新版本' : '检查更新';
    retry.disabled = status === 'checking';
    retry.textContent = retry.disabled ? '检查中…' : '重新检查';
    download.hidden = !available;
    download.removeAttribute('href');
    notes.hidden = !available || !release?.notes;
    notes.querySelector('p').textContent = notes.hidden ? '' : release.notes;
    get('update-releases').href = available ? release.details : config.releases;
    get('update-dismiss').textContent = available ? '稍后再说' : '关闭';
    let pair = messages[status];
    if (available) {
      download.href = release.download;
      const size = (release.size / 1048576).toFixed(1);
      pair = ['发现新版本 v' + release.name, '安装包 ' + size + ' MB。点击下载后，请在系统中确认安装。'];
    }
    get('update-status').textContent = pair[0];
    get('update-message').textContent = pair[1];
  }

  // 首次进入、从后台恢复和外壳回调可能同时到达。同一轮只发出一个请求。
  function run(automatic) {
    if (pending) return pending;
    const now = performance.now();
    if (automatic && now - lastStart < 1200) return Promise.resolve(last);
    lastStart = now;
    if (!automatic || dialog.open) paint({status:'checking'});
    pending = api.check(config).then(result => {
      last = result;
      paint(result);
      if (automatic && result.status === 'available' && !dialog.open && lastNotice !== result.release.name) {
        lastNotice = result.release.name;
        const box = get('toast');
        box.textContent = '新版 v' + lastNotice + ' 可用，点右上角查看';
        box.hidden = false;
        setTimeout(() => { if (box.textContent.startsWith('新版 v')) box.hidden = true; }, 4300);
      }
      return result;
    }).finally(() => { pending = null; });
    return pending;
  }

  function show() {
    if (!dialog.open) dialog.showModal();
    if (pending) paint({status:'checking'});
    else if (last?.status === 'available') paint(last);
    else run(false);
  }
  button.addEventListener('click', show);
  retry.addEventListener('click', () => run(false));
  // Android 外壳可在回到前台时调用 onAppOpen()，也能直接打开检查窗口。
  const onAppOpen = () => run(true);
  window.ElstoolUpdates = Object.freeze({onAppOpen, show, versionName:config.versionName, versionCode:config.versionCode});
  window.addEventListener('pageshow', e => { if (e.persisted) onAppOpen(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') onAppOpen();
  });
  onAppOpen();
})();
