// 只在本机预览 dist，不向局域网开放源码或账号数据。
const {createServer} = require('node:http');
const {readFile, realpath} = require('node:fs/promises');
const path = require('node:path');
const apk = process.argv.includes('--apk');
const root = path.join(require('node:fs').realpathSync(__dirname), apk ? 'dist-apk' : 'dist');
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.jpeg': 'image/jpeg', '.avif': 'image/avif', '.gif': 'image/gif', '.apng': 'image/apng',
  '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json'
};
const port = Number(process.argv.slice(2).find(arg => arg !== '--apk') || (apk ? 4283 : 4281));
createServer(async (req, res) => {
  try {
    if (!['GET','HEAD'].includes(req.method)) throw new Error();
    let file = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (file.endsWith('/')) file += 'index.html';
    const resolved = await realpath(path.join(root, file));
    if (!resolved.startsWith(root + path.sep)) throw new Error();
    const data = await readFile(resolved);
    res.writeHead(200, {'Content-Type':mime[path.extname(resolved)] || 'application/octet-stream', 'Cache-Control':'no-store'});
    res.end(data);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port + '/'));
