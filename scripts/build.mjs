import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { categories, categoryPage, coachPage, drillPage, drillTitle, drillUrl, drills, home } from '../site.mjs';

export const root = fileURLToPath(new URL('../', import.meta.url));
const template = await readFile(resolve(root, 'index.html'), 'utf8');

export function page(title, content, { noindex = false, homeNav = false, coachNav = false } = {}) {
  const fields = {
    title, content,
    robots: noindex ? '<meta name="robots" content="noindex,follow">' : '',
    homeNav: homeNav ? ' aria-current="page"' : '',
    coachNav: coachNav ? ' aria-current="page"' : '',
  };
  return template.replace(/\{\{(title|content|robots|homeNav|coachNav)\}\}/g, (_, field) => fields[field]);
}

export async function buildFiles() {
  const files = new Map([
    ['index.html', page('篮球训练库', home(), { homeNav: true })],
    ['coach/index.html', page('教练端动作选项表', coachPage(), { coachNav: true })],
    ['404.html', page('页面未找到', '<section class="page-intro"><h1>页面未找到</h1><a class="more-link" href="/">返回训练库 ↗</a></section>', { noindex: true })],
  ]);
  for (const category of categories) {
    files.set(`categories/${category.id}/index.html`, page(category.name + '训练', categoryPage(category)));
  }
  for (const drill of drills) {
    files.set(drillUrl(drill).slice(1) + 'index.html',
      page(drillTitle(drill), drillPage(drill), { noindex: !drill.title }));
  }
  for (const name of ['styles.css', 'app.js', '_headers']) {
    files.set(name, await readFile(resolve(root, name), 'utf8'));
  }
  return files;
}

export async function build(directory = resolve(root, 'dist')) {
  const files = await buildFiles();
  for (const [name, content] of files) {
    const target = resolve(directory, name);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content, 'utf8');
  }
  const allowedDirectories = ['categories', 'drills'];
  for (const parent of allowedDirectories) {
    for (const entry of await readdir(resolve(directory, parent), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const relative = `${parent}/${entry.name}/index.html`;
      if (!files.has(relative)) {
        await unlink(resolve(directory, relative)).catch(error => {
          if (error.code !== 'ENOENT') throw error;
        });
      }
    }
  }
  return files.size;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(`Built ${await build()} static files in dist/.`);
}
