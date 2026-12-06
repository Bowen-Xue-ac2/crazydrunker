// Regression coverage for statically addressable routes and the local MP4 preview.
// The only media is a one-frame synthetic file generated here. These tests do not
// use production video, accounts, or a deployment.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { describe, test } from 'node:test';
import { promisify } from 'node:util';
import { build, buildFiles, root } from '../scripts/build.mjs';
import { categories, drillTitle, drillUrl, drills } from '../site.mjs';

const execFileAsync = promisify(execFile);
const previewScript = join(root, 'scripts', 'preview.mjs');
const navigations = [
  {},
  { 'sec-fetch-site': 'none', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' },
  { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' },
];

function routeFor(name) {
  if (name === 'index.html') return '/';
  if (name.endsWith('/index.html')) return `/${name.slice(0, -'index.html'.length)}`;
  return `/${name}`;
}

function topLevelBoxes(buffer) {
  const types = [];
  let offset = 0;
  while (offset + 8 <= buffer.length) {
    let size = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    let header = 8;
    if (size === 1) {
      if (offset + 16 > buffer.length) break;
      size = Number(buffer.readBigUInt64BE(offset + 8));
      header = 16;
    } else if (size === 0) size = buffer.length - offset;
    if (!/^[a-zA-Z0-9]{4}$/.test(type) || size < header || offset + size > buffer.length) break;
    types.push(type);
    offset += size;
  }
  return types;
}

function request(base, route, { method = 'GET', headers = {}, host } = {}) {
  const url = new URL(route, `${base}/`);
  const finalHeaders = { ...headers };
  if (host) finalHeaders.host = host;
  return new Promise((resolve, reject) => {
    const req = httpRequest({
      hostname: url.hostname,
      port: url.port,
      path: `${url.pathname}${url.search}`,
      method,
      headers: finalHeaders,
    }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({
        status: response.statusCode,
        headers: response.headers,
        body: Buffer.concat(chunks),
      }));
    });
    req.on('error', reject);
    req.end();
  });
}

function startPreview(videoPath) {
  const args = videoPath ? [previewScript, videoPath] : [previewScript];
  const child = spawn(process.execPath, args, {
    cwd: root,
    env: { ...process.env, PREVIEW_PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  let settled = false;
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(new Error(`Preview server did not start.\nstdout:\n${stdout}\nstderr:\n${stderr}`));
    }, 8000);
    function finish(error, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(value);
    }
    child.stdout.on('data', chunk => {
      stdout += chunk;
      const base = stdout.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (!base) return;
      if (videoPath && !stdout.includes('/_local/preview/')) return;
      finish(null, base[0]);
    });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.once('error', error => finish(error));
    child.once('exit', code => {
      finish(new Error(`Preview server exited with ${code}.\nstdout:\n${stdout}\nstderr:\n${stderr}`));
    });
  });
  return {
    ready,
    lines: () => stdout.trim().split(/\r?\n/).filter(Boolean),
    async stop() {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const exited = once(child, 'exit');
      child.kill('SIGTERM');
      await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 2000))]);
      if (child.exitCode === null && child.signalCode === null) {
        child.kill('SIGKILL');
        await once(child, 'exit');
      }
    },
  };
}

async function withPreview(t, videoPath) {
  const preview = startPreview(videoPath);
  t.after(() => preview.stop());
  return { base: await preview.ready, lines: () => preview.lines() };
}

function runNode(args) {
  const child = spawn(process.execPath, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  const stdout = [];
  const stderr = [];
  child.stdout.on('data', chunk => stdout.push(chunk));
  child.stderr.on('data', chunk => stderr.push(chunk));
  return once(child, 'exit').then(([code]) => ({
    code,
    stdout: Buffer.concat(stdout).toString('utf8'),
    stderr: Buffer.concat(stderr).toString('utf8'),
  }));
}

async function listFiles(directory) {
  const found = [];
  async function visit(current) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const target = join(current, entry.name);
      if (entry.isDirectory()) await visit(target);
      else found.push(relative(directory, target).split('\\').join('/'));
    }
  }
  await visit(directory);
  return found.sort();
}

async function assertBuildMatches(directory, files) {
  const names = await listFiles(directory);
  assert.deepEqual(names, [...files.keys()].sort());
  for (const name of names) {
    assert.equal(name.includes('_local'), false, name);
    assert.equal(name.endsWith('.mp4'), false, name);
  }
  for (const [name, content] of files) {
    assert.equal(await readFile(join(directory, name), 'utf8'), content, name);
    assert.equal(content.includes('/_local/video.mp4'), false, name);
    assert.equal(content.includes('/_local/preview/'), false, name);
    assert.equal(content.includes('本地竖屏试播'), false, name);
  }
}

async function assertServedProduction(base, files) {
  for (const [name, content] of files) {
    const route = routeFor(name);
    for (const headers of navigations) {
      const response = await request(base, route, { headers });
      const label = `${route} ${headers['sec-fetch-site'] || 'same-agent'}`;
      assert.equal(response.status, 200, label);
      assert.equal(response.body.toString('utf8'), content, label);
      assert.equal(response.headers['cache-control'], 'no-store', label);
      assert.equal(response.headers['x-frame-options'], 'DENY', label);
      if (route.endsWith('/') || route.endsWith('.html')) {
        assert.equal(response.headers['content-type'], 'text/html; charset=utf-8', label);
      } else if (route.endsWith('.css')) {
        assert.equal(response.headers['content-type'], 'text/css; charset=utf-8', label);
      } else if (route.endsWith('.js')) {
        assert.equal(response.headers['content-type'], 'text/javascript; charset=utf-8', label);
      }
    }
  }
}

async function assertDirectLoad(base, files, { localVideo }) {
  await assertServedProduction(base, files);
  for (const canonical of [
    ...drills.map(drill => drillUrl(drill)),
    ...categories.map(category => `/categories/${category.id}/`),
  ]) {
    const response = await request(base, canonical.slice(0, -1));
    assert.equal(response.status, 308, canonical);
    assert.equal(response.headers.location, canonical, canonical);
    assert.equal(response.body.length, 0, canonical);
  }

  const missing = await request(base, '/not-a-real-direct-route', {
    headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' },
  });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.toString('utf8'), files.get('404.html'));
  assert.equal(missing.headers['x-frame-options'], 'DENY');
  assert.equal(missing.headers['content-type'], 'text/html; charset=utf-8');

  if (!localVideo) {
    for (const route of ['/_local/preview/', '/_local/preview', '/_local/video.mp4']) {
      for (const headers of navigations) {
        const response = await request(base, route, { headers });
        const label = `${route} ${headers['sec-fetch-site'] || 'same-agent'}`;
        assert.equal(response.status, 404, label);
        assert.equal(response.body.toString('utf8'), files.get('404.html'), label);
        assert.equal(response.headers['x-frame-options'], 'DENY', label);
      }
    }
  }

  const port = new URL(base).port;
  for (const [route, host] of [['/', 'evil.example'], ['/', `localhost:${port}`], [drillUrl(drills[0]), 'evil.example']]) {
    const response = await request(base, route, { host });
    assert.equal(response.status, 403, `${route} ${host}`);
    assert.equal(response.body.length, 0, `${route} ${host}`);
  }

  const posted = await request(base, drillUrl(drills[0]), { method: 'POST' });
  assert.equal(posted.status, 405);
  assert.equal(posted.headers.allow, 'GET, HEAD');
  assert.equal(posted.body.length, 0);

  const head = await request(base, '/', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.body.length, 0);
  assert.equal(head.headers['content-type'], 'text/html; charset=utf-8');
  assert.equal(head.headers['x-frame-options'], 'DENY');
  assert.equal(head.headers['cache-control'], 'no-store');
}

async function writeSyntheticMp4(directory) {
  const path = join(directory, 'synthetic-one-frame.mp4');
  await execFileAsync('ffmpeg', [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'color=c=black:s=16x16:r=1:d=0.04',
    '-frames:v', '1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart', path,
  ]);
  const bytes = await readFile(path);
  const types = topLevelBoxes(bytes);
  assert.ok(types.includes('ftyp') && types.includes('moov') && types.includes('mdat'), types.join(','));
  await execFileAsync('ffprobe', ['-v', 'error', path]);
  return { path, bytes };
}

describe('build and preview regression', { concurrency: 1 }, () => {
  test('build emits every direct-load route and drops stale ones', async (t) => {
    const files = await buildFiles();
    const assetNames = ['styles.css', 'app.js', '_headers'];
    assert.equal(files.size, 2 + assetNames.length + categories.length + drills.length);
    for (const name of ['index.html', '404.html', ...assetNames]) assert.equal(files.has(name), true, name);
    assert.equal(new Set(drills.map(drill => drillUrl(drill))).size, drills.length);

    const home = files.get('index.html');
    assert.match(home, /^<!doctype html>/);
    assert.equal(home.includes('<a href="/" aria-current="page">训练库</a>'), true);
    assert.equal(home.includes('name="robots"'), false);
    for (const category of categories) {
      const href = `/categories/${category.id}/`;
      assert.equal(home.includes(`href="${href}"`), true, href);
      const categoryHtml = files.get(`categories/${category.id}/index.html`);
      assert.match(categoryHtml, /^<!doctype html>/);
      assert.equal(categoryHtml.includes('name="robots"'), false, category.id);
      assert.equal(categoryHtml.includes('<a href="/" aria-current="page">'), false, category.id);
    }
    for (const drill of drills) {
      const name = `${drillUrl(drill).slice(1)}index.html`;
      const html = files.get(name);
      assert.equal(typeof html, 'string', name);
      assert.match(html, /^<!doctype html>/);
      assert.equal(html.includes(`<title>${drillTitle(drill)} · 半场</title>`), true, drill.id);
      assert.equal(html.includes(`<h1>${drillTitle(drill)}</h1>`), true, drill.id);
      assert.equal(html.includes(`data-complete="${drill.id}"`), true, drill.id);
      assert.equal(html.includes(`href="/categories/${drill.category.id}/"`), true, drill.id);
      assert.equal(home.includes(`href="${drillUrl(drill)}"`), true, drill.id);
      if (drill.title) assert.equal(html.includes('name="robots"'), false, drill.id);
      else assert.equal(html.includes('<meta name="robots" content="noindex,follow">'), true, drill.id);
      if (!drill.video) {
        assert.equal(html.includes('教学视频待补充'), true, drill.id);
        assert.equal(html.includes('<video'), false, drill.id);
      }
    }
    assert.equal(files.get('404.html').includes('<meta name="robots" content="noindex,follow">'), true);
    assert.match(files.get('_headers'), /frame-ancestors 'none'/);

    const directory = await mkdtemp(join(tmpdir(), 'crazydrunker-build-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    assert.equal(await build(directory), files.size);
    await assertBuildMatches(directory, files);

    const staleRoutes = [
      join(directory, 'drills', 'retired-direct-route', 'index.html'),
      join(directory, 'categories', 'retired-direct-route', 'index.html'),
    ];
    for (const stale of staleRoutes) {
      await mkdir(dirname(stale), { recursive: true });
      await writeFile(stale, 'stale direct-load route', 'utf8');
    }
    assert.equal(await build(directory), files.size);
    for (const stale of staleRoutes) await assert.rejects(stat(stale), { code: 'ENOENT' });
    await assertBuildMatches(directory, files);

    const dist = join(root, 'dist');
    await rm(dist, { recursive: true, force: true });
    try {
      const cli = await runNode(['scripts/build.mjs']);
      assert.equal(cli.code, 0, cli.stderr);
      assert.equal(cli.stderr, '');
      assert.equal(cli.stdout, `Built ${files.size} static files in dist/.\n`);
      await assertBuildMatches(dist, files);
    } finally {
      await rm(dist, { recursive: true, force: true });
    }
  });

  test('preview serves direct-load routes and hides the local player without a file', async (t) => {
    const files = await buildFiles();
    const preview = await withPreview(t);
    assert.deepEqual(preview.lines(), [preview.base]);
    await assertDirectLoad(preview.base, files, { localVideo: false });
  });

  test('synthetic local MP4 preview stays out of the production build', async (t) => {
    const directory = await mkdtemp(join(tmpdir(), 'crazydrunker-preview-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    assert.equal(directory.startsWith(root), false);
    const { path, bytes } = await writeSyntheticMp4(directory);
    const files = await buildFiles();
    const built = await mkdtemp(join(tmpdir(), 'crazydrunker-production-'));
    t.after(() => rm(built, { recursive: true, force: true }));
    await build(built);
    await assertBuildMatches(built, files);
    for (const name of await listFiles(built)) {
      const disk = await readFile(join(built, name));
      assert.equal(disk.includes(bytes), false, name);
    }

    const preview = await withPreview(t, path);
    assert.deepEqual(preview.lines(), [preview.base, `${preview.base}/_local/preview/`]);
    await assertDirectLoad(preview.base, files, { localVideo: true });

    const drill = drills[0];
    const production = await request(preview.base, drillUrl(drill));
    const crossSite = await request(preview.base, '/_local/preview/', {
      headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' },
    });
    const typed = await request(preview.base, '/_local/preview/', {
      headers: { 'sec-fetch-site': 'none', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' },
    });
    const productionHtml = production.body.toString('utf8');
    const previewHtml = crossSite.body.toString('utf8');
    assert.equal(production.status, 200);
    assert.equal(productionHtml, files.get(`${drillUrl(drill).slice(1)}index.html`));
    assert.equal(crossSite.status, 200);
    assert.equal(typed.status, 200);
    assert.equal(typed.body.toString('utf8'), previewHtml);
    assert.notEqual(previewHtml, productionHtml);
    assert.equal([...files.values()].includes(previewHtml), false);
    assert.equal(crossSite.headers['x-frame-options'], 'DENY');
    assert.equal(crossSite.headers['content-type'], 'text/html; charset=utf-8');
    assert.equal(crossSite.headers['cache-control'], 'no-store');

    for (const marker of [
      `data-complete="${drill.id}"`,
      `href="/categories/${drill.category.id}/"`,
      drill.category.name,
      '<script src="/app.js" defer></script>',
      '半场 · 篮球训练库',
    ]) {
      assert.equal(previewHtml.includes(marker), true, marker);
      assert.equal(productionHtml.includes(marker), true, marker);
    }
    assert.equal(previewHtml.includes('<title>本地竖屏试播 · 半场</title>'), true);
    assert.equal(previewHtml.includes('<h1>本地竖屏试播</h1>'), true);
    assert.equal(previewHtml.includes('<meta name="robots" content="noindex,follow">'), true);
    assert.equal(previewHtml.includes('<video controls playsinline preload="metadata" src="/_local/video.mp4"></video>'), true);
    assert.equal(previewHtml.includes('<a href="/_local/video.mp4">打开视频文件</a>'), true);
    assert.equal(previewHtml.includes('data-video-error'), true);
    assert.equal(previewHtml.includes('<a href="/">训练库</a>'), true);
    assert.equal(previewHtml.includes('aria-current="page">训练库'), false);
    assert.equal(productionHtml.includes(`<title>${drillTitle(drill)} · 半场</title>`), true);
    assert.equal(productionHtml.includes(`<h1>${drillTitle(drill)}</h1>`), true);
    assert.equal(productionHtml.includes('/_local/video.mp4'), false);
    assert.equal(productionHtml.includes('本地竖屏试播'), false);
    if (!drill.video) {
      assert.equal(productionHtml.includes('教学视频待补充'), true);
      assert.equal(productionHtml.includes('<video'), false);
    }

    const video = await request(preview.base, '/_local/video.mp4', {
      headers: { 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'video' },
    });
    assert.equal(video.status, 200);
    assert.equal(video.body.length, bytes.length);
    assert.equal(video.body.equals(bytes), true);
    assert.equal(video.headers['content-type'], 'video/mp4');
    assert.equal(video.headers['accept-ranges'], 'bytes');
    assert.equal(video.headers['cache-control'], 'no-store');
    assert.equal(video.headers['content-length'], String(bytes.length));

    const directFile = await request(preview.base, '/_local/video.mp4', {
      headers: { 'sec-fetch-site': 'none', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' },
    });
    assert.equal(directFile.status, 200);
    assert.equal(directFile.body.equals(bytes), true);

    for (const headers of [
      { 'sec-fetch-site': 'cross-site' },
      { 'sec-fetch-site': 'cross-site', range: 'bytes=0-7' },
    ]) {
      const blocked = await request(preview.base, '/_local/video.mp4', { headers });
      assert.equal(blocked.status, 403);
      assert.equal(blocked.body.length, 0);
    }
    for (const route of ['/_local/preview/', '/_local/video.mp4']) {
      const foreign = await request(preview.base, route, { host: 'evil.example' });
      assert.equal(foreign.status, 403, route);
      assert.equal(foreign.body.length, 0, route);
    }

    const head = await request(preview.base, '/_local/video.mp4', { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.body.length, 0);
    assert.equal(head.headers['content-type'], 'video/mp4');
    assert.equal(head.headers['content-length'], String(bytes.length));
    assert.equal(head.headers['accept-ranges'], 'bytes');

    const start = 100;
    const end = 119;
    assert.ok(bytes.length > end);
    const partial = await request(preview.base, '/_local/video.mp4', { headers: { range: `bytes=${start}-${end}` } });
    assert.equal(partial.status, 206);
    assert.equal(partial.body.equals(bytes.subarray(start, end + 1)), true);
    assert.equal(partial.headers['content-range'], `bytes ${start}-${end}/${bytes.length}`);
    assert.equal(partial.headers['content-length'], String(end - start + 1));

    const suffixLength = 4;
    const suffix = await request(preview.base, '/_local/video.mp4', { headers: { range: `bytes=-${suffixLength}` } });
    assert.equal(suffix.status, 206);
    assert.equal(suffix.body.equals(bytes.subarray(bytes.length - suffixLength)), true);
    assert.equal(suffix.headers['content-range'], `bytes ${bytes.length - suffixLength}-${bytes.length - 1}/${bytes.length}`);

    const open = await request(preview.base, '/_local/video.mp4', { headers: { range: 'bytes=0-' } });
    assert.equal(open.status, 206);
    assert.equal(open.body.equals(bytes), true);
    assert.equal(open.headers['content-range'], `bytes 0-${bytes.length - 1}/${bytes.length}`);

    const invalid = await request(preview.base, '/_local/video.mp4', { headers: { range: 'bytes=5-1' } });
    assert.equal(invalid.status, 416);
    assert.equal(invalid.headers['content-range'], `bytes */${bytes.length}`);
    assert.equal(invalid.body.length, 0);

    const noslash = await request(preview.base, '/_local/preview');
    assert.equal(noslash.status, 404);
    assert.equal(noslash.body.toString('utf8'), files.get('404.html'));

    const posted = await request(preview.base, '/_local/video.mp4', { method: 'POST' });
    assert.equal(posted.status, 405);
    assert.equal(posted.headers.allow, 'GET, HEAD');
  });

  test('preview rejects an empty file, a non-MP4, and a missing path', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'crazydrunker-reject-'));
    try {
      const empty = join(directory, 'empty.mp4');
      const text = join(directory, 'notes.txt');
      const missing = join(directory, 'missing.mp4');
      await writeFile(empty, Buffer.alloc(0));
      await writeFile(text, 'not a video');
      for (const [target, pattern] of [
        [empty, /Preview requires a non-empty local MP4 file/],
        [text, /Preview requires a non-empty local MP4 file/],
        [missing, /ENOENT/],
      ]) {
        const child = spawn(process.execPath, [previewScript, target], {
          cwd: root,
          env: { ...process.env, PREVIEW_PORT: '0' },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const output = [];
        child.stdout.on('data', chunk => output.push(chunk));
        child.stderr.on('data', chunk => output.push(chunk));
        const killer = setTimeout(() => child.kill('SIGKILL'), 5000);
        const [code] = await once(child, 'exit');
        clearTimeout(killer);
        const textOutput = Buffer.concat(output).toString('utf8');
        assert.notEqual(code, 0, textOutput);
        assert.match(textOutput, pattern);
        assert.doesNotMatch(textOutput, /http:\/\/127\.0\.0\.1/);
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
