// 開發用:在本機提供 npm run models 轉出的模型(tools/.cache/models/dist/),讓 npm start 的 3D 檢視讀得到。
// 只允許 http://localhost:4200 跨網域讀取,和 R2 的 CORS 設定相同(D-0008 第 6 節)。
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '.cache/models/dist');
const port = Number(process.env.PORT ?? 4300);
const origin = 'http://localhost:4200';

createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405).end();
    return;
  }
  let path = '';
  try {
    path = normalize(join(root, decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)));
  } catch {
    // 網址編碼錯誤
  }
  if (!path.startsWith(root + sep)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const s = await stat(path);
    if (!s.isFile()) throw new Error('not a file');
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': s.size });
    if (req.method === 'HEAD') res.end();
    else createReadStream(path).pipe(res);
  } catch {
    res.writeHead(404).end();
  }
  // 只聽本機,區網上的其他裝置讀不到
}).listen(port, '127.0.0.1', () => console.log(`模型:${root}\n網址:http://127.0.0.1:${port}/`));
