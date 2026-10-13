/* global __dirname */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };
http.createServer((request, response) => {
  let file;
  try { file = path.resolve(root, `.${decodeURIComponent(new URL(request.url, 'http://localhost').pathname) === '/' ? '/index.html' : decodeURIComponent(new URL(request.url, 'http://localhost').pathname)}`); }
  catch { response.writeHead(400).end(); return; }
  const type = types[path.extname(file)];
  if (!file.startsWith(root + path.sep) || !type || !fs.existsSync(file)) { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(response);
}).listen(Number(process.env.LOCALSCOUT_GUIDE_PORT || 4185), '127.0.0.1', () => console.log('LocalScout guide review: http://127.0.0.1:4185'));
