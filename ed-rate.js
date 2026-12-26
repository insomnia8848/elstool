// 所有页面共用，每 1 亿 ED 对应多少元。旧键只在首次读取时使用，不改个人存档。
(() => {
  'use strict';
  if (window.ElstoolED) return;
  const key = 'elstool.edRate.v1';
  const listeners = new Set();
  let current, persistent = true;

  function normalize(input) {
    if (typeof input === 'string' && /^\d+(?:\.\d+)?$/.test(input.trim())) input = Number(input);
    if (!Number.isFinite(input) || input < 0) return null;
    const mills = Math.round(input * 1000);
    return Number.isSafeInteger(mills) ? mills / 1000 : null;
  }
  function read(k) {
    try { return localStorage.getItem(k); } catch { return null; }
  }
  function initial() {
    let weekly;
    try { weekly = JSON.parse(read('AbyssWeeklyTracker'))?.edRate; } catch {}
    // 桌面版首次只打开首页时，旧工具的存档可能尚未载入 WebView。
    const legacy = window.__elstoolLegacyRate;
    return normalize(weekly) ?? normalize(legacy?.weekly) ??
      normalize(read('AbyssPricePerYi')) ?? normalize(legacy?.dragon) ?? 10;
  }
  function publish(value) {
    if (current === value) return;
    current = value;
    for (const listener of listeners) {
      try { listener(value); } catch (error) { console.error(error); }
    }
  }
  function set(input) {
    const value = normalize(input);
    if (value === null) return null;
    try {
      if (read(key) !== String(value)) localStorage.setItem(key, String(value));
      persistent = true;
    } catch { persistent = false; }
    publish(value);
    return value;
  }
  // 输入中允许小数点和暂时留空，只有有效值会写入共享存储。
  function setInput(text) {
    const value = text.trim().replace(/[,，。]/g,'.');
    return /^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(value) ? set(Number(value)) : null;
  }
  function refresh() {
    const value = normalize(read(key));
    if (value !== null) {
      persistent = true;
      publish(value);
    } else if (persistent || current === undefined) set(initial());
  }
  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }
  refresh();
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) refresh();
  });
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
  window.ElstoolED = Object.freeze({get: () => current, set, setInput, subscribe, get persistent() { return persistent; }});
})();
