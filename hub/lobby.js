'use strict';

(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const html = document.documentElement;
  const icons = {
    home: 'M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-8H9v8H4a1 1 0 0 1-1-1Z',
    star: 'm12 2.7 3 6.1 6.8 1-4.9 4.8 1.2 6.7-6.1-3.2-6.1 3.2 1.2-6.7-4.9-4.8 6.8-1Z',
    history: 'M3 4v6h5.5M3.6 10a8.75 8.75 0 1 1 .9 7M12 7v5l3.3 2',
    alarm: 'M6 3 2.5 6M18 3l3.5 3M6 19l-1.5 2M18 19l1.5 2M12 8v5l3 1.5M20 13a8 8 0 1 0-16 0 8 8 0 0 0 16 0Z',
    moon: 'M20.8 14.4A9.2 9.2 0 0 1 9.6 3.2a9.1 9.1 0 1 0 11.2 11.2Z',
    sun: 'M17 12a5 5 0 1 0-10 0 5 5 0 1 0 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
    search: 'M18.3 10.6a7.7 7.7 0 1 0-15.4 0 7.7 7.7 0 0 0 15.4 0ZM16 16l5.2 5.2',
    close: 'M5 5l14 14M5 19 19 5',
    right: 'M3 12h17m-6-6 6 6-6 6',
    external: 'M5 19 19 5M7 5h12v12',
    down: 'm6 9 6 6 6-6',
    sort: 'M7 20V4L3 8m4-4 4 4m6-4v16l4-4m-4 4-4-4',
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    list: 'M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13',
    check: 'm4 12 5 5L20 6',
    lock: 'M6 10h12a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 18 21H6a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 6 10Zm2 0V7a4 4 0 0 1 8 0v3m-4 4v3',
    trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
  };

  // 图片均由站点配置指定。空着的按钮沿用基础界面符号。
  function icon(name) {
    const src = SITE.uiIcons?.[name] || (name === 'starred' && SITE.uiIcons?.star);
    if (src) {
      const image = new Image();
      image.className = 'icon';
      image.alt = '';
      image.src = './' + src;
      return image;
    }
    if (name === 'starred') name = 'star';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('viewBox', '0 0 24 24');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', icons[name]);
    svg.append(path);
    return svg;
  }
  $$('[data-icon]').forEach(el => el.replaceWith(icon(el.dataset.icon)));
  if (SITE.favicon) $('link[rel=icon]').href = './' + SITE.favicon;
  if (SITE.banner) {
    const portrait = $('.portrait');
    const image = $('img', portrait);
    image.onerror = () => portrait.hidden = true;
    image.src = './' + SITE.banner;
    portrait.hidden = false;
  }

  function caption(btn, label) {
    btn.setAttribute('aria-label', label);
    btn.title = label;
  }
  function pressed(btn, selected) {
    btn.setAttribute('aria-pressed', String(selected));
  }

  const STORE = 'elstool.hub.v1';
  const sortNames = new Map($$('[data-sort]').map(btn => [btn.dataset.sort, btn.textContent]));
  // 唯一入口清单。localStorage 只影响收藏和显示偏好。
  const projects = PROJECTS.map(item => ({
    ...item,
    url: item.url || './' + item.id + '/index.html'
  }));
  const search = $('#search');
  const list = $('#tools');
  let timer;
  let memory = false;

  function read() {
    let raw;
    try { raw = JSON.parse(localStorage.getItem(STORE)); } catch { memory = true; }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {};
    const items = value => Array.isArray(value) ? value : [];
    return {
      // 旧版本中的其他字段原样留存，不参与工具渲染。
      ...raw,
      favorites: items(raw.favorites).filter(id => typeof id === 'string'),
      theme: raw.theme === 'dark' ? 'dark' : 'light',
      sort: sortNames.has(raw.sort) ? raw.sort : 'default',
      layout: raw.layout === 'list' ? 'list' : 'grid'
    };
  }
  let state = read();
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); }
    catch {
      memory = true;
      storageMessage();
    }
  }
  function storageMessage() {
    if (memory) $('#storage-info').textContent = '浏览器存储不可用，变更仅在当前页面有效';
  }
  function toast(message) {
    const box = $('#toast');
    box.textContent = message;
    box.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => box.hidden = true, 2050);
  }
  function toggleSettings() {
    html.dataset.theme = state.theme;
    const dark = state.theme === 'dark';
    $('meta[name="theme-color"]').content = dark ? '#14161f' : '#f5f7fc';
    $('#theme').replaceChildren(icon(dark ? 'sun' : 'moon'));
    caption($('#theme'), dark ? '切换浅色模式' : '切换深色模式');
  }
  $('#theme').onclick = () => {
    state.theme = state.theme === 'light' ? 'dark' : 'light';
    toggleSettings();
    save();
  };
  // 周三北京时间 10:00。先取北京日期，再把边界换回 UTC 时间戳。
  const RESET_HOUR = 10;
  const BEIJING = 8 * 3600000;
  function nextReset(now) {
    const bj = new Date(now + BEIJING);
    const date = bj.getUTCDate() + (3 - bj.getUTCDay() + 7) % 7;
    const end = Date.UTC(bj.getUTCFullYear(), bj.getUTCMonth(), date, RESET_HOUR) - BEIJING;
    return end <= now ? end + 7 * 86400000 : end;
  }
  // 以国服首季开始时间为锚点，每 12 周在北京时间周三 10 点换季。
  const SEASON_START = Date.UTC(2026, 11, 2, RESET_HOUR) - BEIJING;
  const SEASON_LENGTH = 12 * 7 * 86400000;
  function nextSeason(now) {
    const elapsed = Math.floor((now - SEASON_START) / SEASON_LENGTH);
    return SEASON_START + (elapsed + 1) * SEASON_LENGTH;
  }
  function updateClock() {
    const now = Date.now();
    renderCountdown(now, nextReset(now), '#remaining', '#reset-date', '周常重置');
    renderCountdown(now, nextSeason(now), '#season-remaining', '#season-date', '国服当季冰换季', true);
  }
  function renderCountdown(now, end, target, dateTarget, label, showYear = false) {
    const pad = n => String(n).padStart(2, '0');
    const seconds = Math.ceil((end - now) / 1000);
    const day = Math.floor(seconds / 86400);
    const time = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60].map(pad).join(':');
    const remaining = $(target);
    remaining.textContent = (day ? day + '天 ' : '') + time;
    remaining.closest('button').setAttribute('aria-label', '距离' + label + '还有 ' + remaining.textContent);
    const iso = new Date(end).toISOString();
    if (remaining.dateTime !== iso) {
      remaining.dateTime = iso;
      const reset = new Date(end + BEIJING);
      const year = showYear ? reset.getUTCFullYear() + '年' : '';
      $(dateTarget).textContent = year + (reset.getUTCMonth()+1) + '月' + reset.getUTCDate() + '日　周三 ' + pad(RESET_HOUR) + ':00';
    }
  }

  function closePops() {
    $$('.drop > button').forEach(btn => {
      btn.setAttribute('aria-expanded','false');
      document.getElementById(btn.getAttribute('aria-controls')).hidden = true;
    });
  }
  $$('.drop > button').forEach(btn => {
    btn.addEventListener('click', () => {
      const wasOpen = btn.getAttribute('aria-expanded') === 'true';
      closePops();
      if (wasOpen) return;
      btn.setAttribute('aria-expanded', 'true');
      document.getElementById(btn.getAttribute('aria-controls')).hidden = false;
    });
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('.drop > button')) closePops();
  });
  document.addEventListener('focusin', e => {
    if (!e.target.closest('.drop')) closePops();
  });

  const norm = str => str.normalize('NFKC').toLowerCase();
  const isFavorite = id => state.favorites.includes(id);
  function matching(items) {
    const words = norm(search.value).trim().split(/\s+/);
    const results = items.filter(p => {
      const text = norm([p.name, p.description, p.keywords, p.url].join(' '));
      return words.every(term => text.includes(term));
    });
    // 收藏按星标点击顺序置顶；仅未收藏项使用当前排序。
    const rank = new Map(state.favorites.map((id, i) => [id, i]));
    results.sort((a, b) => {
      const aRank = rank.get(a.id), bRank = rank.get(b.id);
      if (aRank !== undefined || bRank !== undefined) {
        return (aRank ?? rank.size) - (bRank ?? rank.size);
      }
      return state.sort === 'name' ? a.name.localeCompare(b.name, 'zh-CN', {numeric:true}) : 0;
    });
    return results;
  }
  function card(item) {
    const el = $('#card-template').content.firstElementChild.cloneNode(true);
    const link = $('.open', el);
    if (/^#[0-9a-f]{6}$/i.test(item.accent)) el.style.setProperty('--tool-color', item.accent);
    const image = $('.tool-icon', el);
    if (item.icon) {
      image.onerror = () => image.hidden = true;
      image.src = './' + item.icon;
    } else {
      image.hidden = true;
    }
    link.href = item.url;
    const external = /^https?:\/\//i.test(item.url) && new URL(item.url).origin !== location.origin;
    if (external) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    link.setAttribute('aria-label', item.name + (external ? '（在新标签页打开）' : ''));
    $('h3', el).textContent = item.name;
    $('p', el).textContent = item.description || '';
    link.title = [item.name, item.description].filter(Boolean).join(' · ');
    const star = $('.favorite', el);
    star.dataset.favorite = item.id;
    caption(star, (isFavorite(item.id) ? '取消收藏' : '收藏') + item.name);
    pressed(star, isFavorite(item.id));
    star.append(icon(isFavorite(item.id) ? 'starred' : 'star'));
    return el;
  }

  function render() {
    const shown = matching(projects);
    $('#count').textContent = shown.length;
    $('main').classList.toggle('has-query', !!search.value);
    $('#clear').hidden = !search.value;
    $('#results').textContent = '找到 ' + shown.length + ' 个工具';
    $('#sort span').textContent = sortNames.get(state.sort);
    caption($('#sort'), '排序方式，' + sortNames.get(state.sort));
    $$('[data-sort]').forEach(btn => pressed(btn, btn.dataset.sort === state.sort));
    $$('[data-layout]').forEach(btn => pressed(btn, btn.dataset.layout === state.layout));
    list.dataset.layout = state.layout;
    const fragment = document.createDocumentFragment();
    for (const project of shown) fragment.append(card(project));
    list.replaceChildren(fragment);
    $('#empty').hidden = !!shown.length;
    if (!shown.length) {
      $('#empty-icon').replaceChildren(icon('search'));
      $('#empty h3').textContent = '没有找到匹配的工具';
      $('#empty p').textContent = '试试别的关键词，或清空搜索查看全部工具。';
    }
  }
  $('#return-home').onclick = clearSearch;
  $$('[data-sort]').forEach(btn => btn.onclick = () => {
    state.sort = btn.dataset.sort;
    save(); render(); $('#sort').focus();
  });
  $$('[data-layout]').forEach(btn => btn.onclick = () => {
    state.layout = btn.dataset.layout;
    save(); render();
  });
  list.addEventListener('click', e => {
    const btn = e.target.closest('[data-favorite]');
    if (!btn) return;
    const id = btn.dataset.favorite;
    const was = isFavorite(id);
    state.favorites = was ? state.favorites.filter(v => v !== id) : [...state.favorites,id];
    save(); render();
    const target = $$('[data-favorite]').find(b => b.dataset.favorite === id);
    (target || $('[data-favorite]') || $('#return-home')).focus({preventScroll:true});
    toast(was ? '已取消收藏' : '已收藏并置顶');
  });

  function clearSearch() { search.value = ''; render(); search.focus(); }
  $('#clear').onclick = clearSearch;
  search.oninput = render;
  search.addEventListener('keydown', e => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') $('.open', list)?.click();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (search.value) clearSearch(); else search.blur();
    }
  });
  document.addEventListener('keydown', e => {
    if ($('dialog[open]') || e.isComposing) return;
    if (e.key === 'Escape') {
      const trigger = $('.drop > [aria-expanded=true]');
      if (trigger) { closePops(); trigger.focus(); }
    }
    if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') ||
        (e.key === '/' && document.activeElement !== search && !e.ctrlKey && !e.metaKey && !e.altKey)) {
      e.preventDefault();
      search.focus();
      search.select();
    }
  });

  $$('[data-close]').forEach(btn => btn.onclick = () => btn.closest('dialog').close());
  $$('dialog').forEach(d => d.addEventListener('click', e => {
    const b = d.getBoundingClientRect();
    if (e.target === d && (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)) d.close();
  }));
  $('#help').onclick = () => $('#guide').showModal();

  // 只在网页显示。用独立下载目标，跨域请求失败时也不会跳走首页。
  const apkDownload = $('#apk-download');
  if (apkDownload && !$('#app-update') && !window.__elstoolSave) {
    const frame = document.createElement('iframe');
    frame.name = apkDownload.target;
    frame.title = 'APK 下载';
    frame.hidden = true;
    document.body.append(frame);
    apkDownload.hidden = false;
  } else {
    apkDownload?.remove();
  }

  function setupED(rate) {
    const button = $('#ed-open'), editor = $('#ed-settings'), input = $('#ed-input');
    const toolbar = button.closest('.toolbar');
    function display(value) {
      $('#ed-value').textContent = value;
      caption(button, 'ED 比例，每亿 ' + value + ' 元，点击修改');
      if (document.activeElement !== input) input.value = value;
    }
    function expand(open) {
      editor.hidden = !open;
      button.hidden = open;
      button.setAttribute('aria-expanded', String(open));
      toolbar.classList.toggle('editing-rate', open);
      input.value = rate.get();
    }
    display(rate.get());
    rate.subscribe(display);
    button.hidden = false;
    button.onclick = e => {
      expand(true);
      // 触屏先展示整排按钮，点数字时才唤起软键盘。
      if (!e.detail) input.focus();
    };
    input.onfocus = () => input.select();
    input.oninput = e => { if (!e.isComposing) rate.setInput(input.value); };
    input.onblur = () => { input.value = rate.get(); };
    $$('[data-ed-step]', editor).forEach(btn => btn.onclick = () => {
      input.blur();
      rate.set(Math.max(0, rate.get() + Number(btn.dataset.edStep)));
    });
    document.addEventListener('click', e => {
      if (!editor.hidden && !editor.contains(e.target) && !button.contains(e.target)) expand(false);
    });
    document.addEventListener('focusin', e => {
      if (!editor.hidden && !editor.contains(e.target) && e.target !== button) expand(false);
    });
    document.addEventListener('keydown', e => {
      if (editor.hidden || e.isComposing) return;
      if (e.key === 'Escape' || (e.key === 'Enter' && e.target === input)) {
        e.preventDefault();
        expand(false);
        button.focus({preventScroll:true});
      }
    });
  }
  if (window.ElstoolED) setupED(window.ElstoolED);

  function sync() {
    if (!memory) state = read();
    toggleSettings();
    storageMessage();
    render();
  }
  window.addEventListener('storage', e => { if (e.key === STORE) sync(); });
  window.addEventListener('pageshow', e => { if (e.persisted) sync(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      updateClock();
    }
  });
  if (/Mac/i.test(navigator.platform)) $('.search kbd').textContent = '⌘ K';
  const weekly = projects.find(item => item.id === 'weekly');
  if (weekly) {
    $('#reset-info a').href = weekly.url;
  } else {
    $('#clock').parentElement.hidden = true;
    $('.bar-end .divider').hidden = true;
  }
  const ice = projects.find(item => item.id === 'ice_burner');
  if (ice) $('#season-info a').href = ice.url;
  else $('#season-info a').hidden = true;
  updateClock();
  setInterval(updateClock, 1000);
  toggleSettings();
  storageMessage();
  render();
})();
