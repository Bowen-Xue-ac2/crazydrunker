import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';
import { buildFiles, page } from './build.mjs';
import { drillPage, drills } from '../site.mjs';

const input = process.argv[2];
const port = Number(process.env.PREVIEW_PORT ?? 4173);
const videoPath = input ? resolve(input) : null;
const videoFile = videoPath ? await stat(videoPath) : null;
if (videoFile && (!videoFile.isFile() || !videoFile.size || extname(videoPath).toLowerCase() !== '.mp4')) {
  throw new Error('Preview requires a non-empty local MP4 file.');
}

const files = await buildFiles();
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };

function sendVideo(request, response) {
  let start = 0;
  let end = videoFile.size - 1;
  const range = request.headers.range;
  const headers = { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match && (match[1] || match[2])) {
      start = match[1] ? Number(match[1]) : Math.max(0, videoFile.size - Number(match[2]));
      end = match[1] && match[2] ? Math.min(end, Number(match[2])) : end;
    }
    if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(start) || start > end) {
      response.writeHead(416, { ...headers, 'Content-Range': `bytes */${videoFile.size}` }).end();
      return;
    }
    headers['Content-Range'] = `bytes ${start}-${end}/${videoFile.size}`;
  }
  response.writeHead(range ? 206 : 200, { ...headers, 'Content-Length': end - start + 1 });
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  const stream = createReadStream(videoPath, { start, end });
  stream.on('error', () => response.destroy());
  response.on('close', () => stream.destroy());
  stream.pipe(response);
}

const sample = videoFile ? page('本地竖屏试播', drillPage({
  ...drills[0], title: '本地竖屏试播', video: { provider: 'mp4', src: '/_local/video.mp4' },
}, { localPreview: true }), { noindex: true }) : null;

const server = createServer((request, response) => {
  const expectedHost = `127.0.0.1:${server.address().port}`;
  if (request.headers.host !== expectedHost) {
    response.writeHead(403).end();
    return;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  const { pathname } = new URL(request.url, 'http://127.0.0.1');
  if (sample && pathname === '/_local/video.mp4') {
    if (request.headers['sec-fetch-site'] === 'cross-site') response.writeHead(403).end();
    else sendVideo(request, response);
    return;
  }
  const name = pathname.slice(1) + (pathname.endsWith('/') ? 'index.html' : '');
  if (!pathname.endsWith('/') && files.has(`${name}/index.html`)) {
    response.writeHead(308, { Location: `${pathname}/` }).end();
    return;
  }
  const localPage = pathname === '/_local/preview/' ? sample : null;
  const content = localPage || files.get(name);
  response.writeHead(content ? 200 : 404, {
    'Content-Type': `${localPage ? 'text/html' : mime[extname(name)] || 'text/html'}; charset=utf-8`,
    'Cache-Control': 'no-store',
    'X-Frame-Options': 'DENY',
  }).end(request.method === 'HEAD' ? undefined : content ?? files.get('404.html'));
});

server.listen(port, '127.0.0.1', () => {
  const localUrl = `http://127.0.0.1:${server.address().port}`;
  console.log(localUrl);
  if (sample) console.log(`${localUrl}/_local/preview/`);
});
