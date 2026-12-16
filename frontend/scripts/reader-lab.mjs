import { createServer } from 'vite';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';

const folder = new URL('../artifacts/recall/', import.meta.url);
async function library(device_uuid) {
  const files = await readdir(folder, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const texts = [
    ['翻译练习', '请把下面这句话译成英文。\n\n越来越多的年轻人通过短片向世界介绍中国传统文化。'],
    ['英语写作摘录', '传统文化的表达\n\nShort films bring traditional culture to a wider audience. 短片让更多人接触到传统文化。\n\n保护文化遗产可以用 preserve cultural heritage。'],
    ['课堂笔记', '翻译时先找到主干，再处理修饰语。\n\n谈到传统文化的传承，可以用 pass down traditions from generation to generation。'],
  ];
  for (const file of files) {
    if (file.isFile() && /\.(md|txt)$/i.test(file.name)) {
      texts.push([file.name, await readFile(new URL(encodeURIComponent(file.name), folder), 'utf8')]);
    }
  }
  return texts.map(([title, raw_content], index) => ({
    id: createHash('sha256').update(title).digest('hex').slice(0, 32),
    title, raw_content, device_uuid, document_type: 'markdown', parse_status: 'ready',
    created_at: new Date(Date.UTC(2026, 0, 10 - index)).toISOString(),
  }));
}

process.env.VITE_API_BASE_URL = '';
process.env.VITE_DEVICE_UUID = '';
const server = await createServer({
  server: {
    host: '127.0.0.1', port: 5178, strictPort: true, cors: false,
    headers: { 'Content-Security-Policy': "connect-src 'self' ws://127.0.0.1:5178; img-src 'self' data: blob:; media-src 'self' blob:" },
  },
  plugins: [{
    name: 'local-reader-lab',
    transformIndexHtml(html) {
      return html.replace(/<title>.*?<\/title>/, '<title>PageSail · 本地只读测试</title>');
    },
    configureServer(vite) {
      vite.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        if (!url.pathname.startsWith('/api') && !url.pathname.startsWith('/health')) return next();
        res.setHeader('Content-Type', 'application/json');
        const base = '/api/v1/documents/';
        if (req.method === 'GET' && url.pathname.startsWith(base)) {
          try {
            const docs = await library(req.headers['x-device-uuid']);
            const id = url.pathname.slice(base.length);
            const start = Number(url.searchParams.get('offset'));
            const data = id ? docs.find(doc => doc.id === id)
              : docs.slice(start, start + Number(url.searchParams.get('limit') || 100));
            if (data) return res.end(JSON.stringify(data));
          } catch (error) {
            return next(error);
          }
        }
        res.statusCode = 503;
        res.end(JSON.stringify({ detail: '本地只读测试未连接云服务' }));
      });
    },
  }],
});
await server.listen();
server.printUrls();
