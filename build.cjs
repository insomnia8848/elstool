// 直接使用 Node.js 构建静态站点。先校验所有入口和素材，再重建 dist。
const fs = require('node:fs');
const path = require('node:path');
const { PROJECTS, SITE } = require('./projects.js');

const root = fs.realpathSync(__dirname);
const apk = process.argv.includes('--apk');
const dist = path.join(root, apk ? 'dist-apk' : 'dist');

// 同步冰装库内嵌快照：让冰装模拟器在无法 fetch data.json 的环境（本地双击 / 内嵌预览沙箱）也能加载完整冰装库
function syncIceData() {
  const dir = path.join(root, 'ice_burner');
  const htmlPath = path.join(dir, 'index.html');
  const dataPath = path.join(dir, 'data.json');
  if (!fs.existsSync(htmlPath) || !fs.existsSync(dataPath)) return;
  const html = fs.readFileSync(htmlPath, 'utf8');
  const json = fs.readFileSync(dataPath, 'utf8').trim().replace(/</g, '\\u003c');
  const re = /(<script id="iceData" type="application\/json">)[\s\S]*?(<\/script>)/;
  if (!re.test(html)) return;
  const next = html.replace(re, (m, open, close) => open + json + close);
  if (next !== html) {
    fs.writeFileSync(htmlPath, next);
    console.log('已同步冰装库内嵌快照：ice_burner/data.json → ice_burner/index.html');
  }
}
syncIceData();

const ids = new Set();
const folders = new Map();
const files = new Set(['index.html', 'projects.js', 'ed-rate.js', 'hub/lobby.css', 'hub/lobby.js']);
const excluded = new Set(['.git', 'node_modules', '.DS_Store', '.env']);

function includeImage(src, label) {
  if (src == null || src === '') return;
  if (typeof src !== 'string' || !/\.(?:png|apng|webp|jpe?g|svg|ico|avif|gif)$/i.test(src)) {
    throw new Error(label + ' 需要填写站内图片路径，或留空。');
  }
  files.add(src.replace(/^\.\//, ''));
}

// 在 Windows 上也校验大小写，避免传到区分大小写的主机后路径失效。
function verifyFile(relative) {
  const parts = relative.split('/');
  let dir = root;
  for (const part of parts) {
    if (!part || part.startsWith('.') || /[\\:#?%]/.test(part) ||
        excluded.has(part) || (dir === root && ['dist', 'dist-apk'].includes(part.toLowerCase())) ||
        !fs.readdirSync(dir).includes(part)) {
      throw new Error('请检查文件路径和大小写 ' + relative);
    }
    dir = path.join(dir, part);
    if (fs.lstatSync(dir).isSymbolicLink()) throw new Error('不能使用链接文件 ' + relative);
  }
  if (!fs.statSync(dir).isFile()) throw new Error('缺少文件 ' + relative);
}

includeImage(SITE.banner, '首页立绘');
includeImage(SITE.favicon, '标签页图标');
for (const [button, src] of Object.entries(SITE.uiIcons || {})) includeImage(src, button);

for (const { id, name, icon, url } of PROJECTS) {
  if (typeof name !== 'string' || !name.trim() || typeof id !== 'string' ||
      !/^[a-zA-Z0-9_-]+$/.test(id) || ids.has(id.toLowerCase()) ||
      ['dist', 'dist-apk', 'hub', 'apk', 'mobile', 'node_modules'].includes(id.toLowerCase())) {
    throw new Error('工具名称或 ID 无效，或 ID 重复 ' + id);
  }
  ids.add(id.toLowerCase());
  includeImage(icon, name);
  if (url) {
    if (!/^https?:\/\//i.test(url) || !new URL(url).hostname) {
      throw new Error('外部链接应为 HTTP 或 HTTPS ' + id);
    }
  } else {
    // 对外路径始终是 ./<id>/index.html。只有 APK 构建读取 mobile 下的页面。
    const mobile = 'mobile/' + id;
    const source = apk && fs.existsSync(path.join(root, mobile)) ? mobile : id;
    verifyFile(source + '/index.html');
    if (apk) console.log(id + ' ← ' + source + (source === id ? '（暂用网页版）' : ''));
    folders.set(id, source);
  }
}
const appFiles = apk ? require('./apk/prepare.cjs')(root, files) : null;
for (const file of files) verifyFile(file);

if (fs.existsSync(dist)) {
  if (!fs.lstatSync(dist).isDirectory() || fs.realpathSync(dist) !== dist) {
    throw new Error('请先检查 dist 的实际位置');
  }
  fs.rmSync(dist, { recursive: true });
}
fs.mkdirSync(dist);
for (const [folder, source] of folders) {
  fs.cpSync(path.join(root, source), path.join(dist, folder), {
    recursive: true,
    filter: file => !fs.lstatSync(file).isSymbolicLink() && !excluded.has(path.basename(file))
      && !/\.(apk|aab|jks|keystore|p12|pfx|key|pem)$/i.test(file) && !/^\.env\./i.test(path.basename(file))
  });
}
for (const file of files) {
  const target = path.join(dist, file);
  fs.mkdirSync(path.dirname(target), {recursive: true});
  fs.copyFileSync(path.join(root, file), target);
}
if (appFiles) {
  for (const [name, text] of Object.entries(appFiles)) {
    fs.writeFileSync(path.join(dist, name), text);
  }
}
console.log('Elstool 已生成到 ' + dist + '，共 ' + PROJECTS.length + ' 个工具。');
