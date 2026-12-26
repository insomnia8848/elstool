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
    limited:['GitHub 暂时限制访问','请稍后再试。']
  };
  get('update-installed').textContent = '当前版本 v' + config.versionName;

  const native = location.href === 'https://appassets.androidplatform.net/assets/index.html';
  const progress = get('update-progress');
  const cancel = get('update-cancel');
  const ignore = get('update-ignore');
  const dismiss = get('update-dismiss');
  const key = 'elstool.ignoredApk';
  const mb = bytes => (bytes / 1048576).toFixed(2);
  let task = null, timer, sample, autoInstall = false, autoNotice = '';
  try { autoNotice = sessionStorage.getItem('elstool.notifiedApk') || ''; } catch {}
  function ignored(version) {
    try { return localStorage.getItem(key) === version; } catch { return false; }
  }

  function paint(result, automatic = false) {
    const {status, release} = result;
    const available = status === 'available';
    const notify = available && !ignored(release.name);
    const busy = status === 'downloading';
    const ready = status === 'ready' || status === 'permission';
    const failed = status === 'error';
    const canRetry = failed && last?.status === 'available';
    button.dataset.state = notify || ready ? 'available' : status;
    button.textContent = busy ? '下载中' : ready ? '继续安装' : notify ? '有新版本' : '检查更新';
    retry.hidden = busy || ready || status === 'installing';
    retry.disabled = status === 'checking';
    retry.textContent = retry.disabled ? '检查中…' : '重新检查';
    cancel.hidden = !busy && !ready;
    cancel.textContent = busy ? '取消下载' : '删除安装包';
    ignore.hidden = !notify;
    download.hidden = !native || !(available || ready || canRetry);
    download.textContent = ready ? '继续安装' : canRetry ? '重新下载' : '立即更新';
    notes.hidden = !available || !release?.notes;
    notes.querySelector('p').textContent = notes.hidden ? '' : release.notes;
    dismiss.textContent = busy ? '后台下载' : available || ready ? '稍后再说' : '关闭';
    progress.hidden = !busy;
    let pair = messages[status];
    if (available) {
      pair = ['发现新版本 v' + release.name, '安装包 ' + mb(release.size) +
        (native ? ' MB。下载并校验后，由系统确认安装。' : ' MB。请在 Android 应用内更新。')];
    } else if (busy) {
      const percent = Math.min(100, Math.floor(result.done / result.size * 100));
      const now = performance.now();
      if (!sample || result.done < sample.done) sample = {now, done:result.done, speed:''};
      if (now - sample.now > 900) {
        const rate = (result.done - sample.done) * 1000 / (now - sample.now);
        sample = {now, done:result.done, speed:rate > 0 ?
          ' · ' + (rate >= 1048576 ? mb(rate) + ' MB/s' : Math.round(rate / 1024) + ' KB/s') : ''};
      }
      progress.value = percent;
      pair = ['正在下载 v' + result.name + ' · ' + percent + '%',
        result.message || mb(result.done) + ' / ' + mb(result.size) + ' MB' + sample.speed];
    } else if (ready || failed || status === 'installing') {
      pair = [failed ? '更新未完成' : status === 'installing' ? '正在请求安装' :
        status === 'permission' ? '需要安装权限' : '已下载 v' + result.name, result.message];
    }
    get('update-status').textContent = pair[0];
    get('update-message').textContent = pair[1];
    if (automatic && notify && !dialog.open && autoNotice !== release.name) {
      autoNotice = release.name;
      try { sessionStorage.setItem('elstool.notifiedApk',autoNotice); } catch {}
      dialog.showModal();
    }
  }

  function request(action, fields = {}) {
    clearTimeout(timer);
    if (!native) return;
    const accepted = window.prompt('elstool:update', JSON.stringify({action,...fields}));
    if (accepted !== 'accepted') receive({status:'error',message:'无法连接系统更新服务，请重新打开应用。'});
  }
  function poll() {
    clearTimeout(timer);
    if (document.visibilityState === 'visible') {
      timer = setTimeout(() => request('status'), dialog.open ? 650 : 2000);
    }
  }
  function install() {
    const name = task.name;
    autoInstall = false;
    task = {name,status:'installing',message:'首次安装更新时，请按系统提示允许 Elstool 安装应用。'};
    paint(task);
    request('install',{name});
  }
  // DownloadManager survives navigation and app restarts. Only auto-open the system
  // installer while the user is still watching their own download in this dialog.
  function receive(result) {
    clearTimeout(timer);
    if (result.status === 'ready' && task?.status === 'permission') {
      result.status = 'permission';
      result.message = task.message;
    }
    if (result.status === 'idle') {
      if (task) {
        task = null;
        if (last) paint(last);
        else run(false);
      }
      return;
    }
    task = {...task,...result};
    paint(task);
    if (task.status === 'ready' && autoInstall && dialog.open && document.visibilityState === 'visible') {
      install();
      return;
    }
    if (task.status === 'downloading' || task.status === 'installing') poll();
    else autoInstall = false;
  }

  function run(automatic) {
    if (pending) return pending;
    const now = performance.now();
    if (automatic && now - lastStart < 1200) return Promise.resolve(last);
    lastStart = now;
    if (!task && (!automatic || dialog.open)) paint({status:'checking'});
    pending = api.check(config).then(result => {
      last = result;
      if (!task) paint(result,automatic);
      return result;
    }).finally(() => { pending = null; });
    return pending;
  }

  function show() {
    if (!dialog.open) dialog.showModal();
    if (task) paint(task);
    else if (pending) paint({status:'checking'});
    else if (last?.status === 'available') paint(last);
    else run(false);
  }
  button.addEventListener('click', show);
  dialog.addEventListener('close', () => { autoInstall = false; });
  ignore.addEventListener('click', () => {
    if (last?.status !== 'available') return;
    try { localStorage.setItem(key,last.release.name); } catch {}
    paint(last);
    dialog.close();
  });
  retry.addEventListener('click', () => { task = null; run(false); });
  cancel.addEventListener('click', () => {
    autoInstall = false;
    request('cancel');
  });
  download.addEventListener('click', () => {
    if (task?.status === 'ready' || task?.status === 'permission') return install();
    if (last?.status !== 'available') return;
    const {name,size,digest} = last.release;
    sample = null;
    autoInstall = true;
    task = {status:'downloading',name,size,done:0};
    paint(task);
    request('start',{name,size,digest});
  });
  function onAppOpen() {
    if (native && task?.status !== 'error') request('status');
    if (!task) return run(true);
  }
  window.ElstoolUpdates = Object.freeze({onAppOpen, show, receive, versionName:config.versionName, versionCode:config.versionCode});
  window.addEventListener('pageshow', e => { if (e.persisted) onAppOpen(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') onAppOpen();
    else { clearTimeout(timer); autoInstall = false; }
  });
  onAppOpen();
})();
