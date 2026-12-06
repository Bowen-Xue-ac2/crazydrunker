import { categories } from './content/categories.mjs';
import { records } from './content/drills.mjs';

const formatNumber = number => String(number).padStart(2, '0');
const categoryUrl = category => `/categories/${category.id}/`;
export const drillUrl = drill => `/drills/${drill.slug || drill.id}/`;
const categoryDrills = category => drills.filter(drill => drill.category === category);
export const drillTitle = drill => escape(drill.title || `待补充训练 ${formatNumber(drill.number)}`);

const characters = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escape = value => String(value).replace(/[&<>"']/g, character => characters[character]);

export { categories };
const slots = categories.flatMap(category => Array.from({ length: 5 }, (_, index) => {
  const id = `${category.id}-${index + 1}`;
  return { ...records[id], id, category, number: index + 1,
    group: records[id]?.group || category.groups[index % category.groups.length] };
}));

const extra = Object.entries(records).filter(([id]) => !slots.some(slot => slot.id === id));
export const drills = [...slots, ...extra.map(([id, record], index) => ({
  ...record,
  id,
  number: index + 6,
  category: categories.find(category => category.id === record.categoryId),
}))];

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const routes = new Set();
for (const drill of drills) {
  if (!slugPattern.test(drill.id) || !slugPattern.test(drill.slug || drill.id) ||
      !drill.category?.groups.includes(drill.group) || routes.has(drillUrl(drill))) {
    throw new Error(`Invalid category, group or duplicate route for drill ${drill.id}`);
  }
  routes.add(drillUrl(drill));
}

function contentList(items, tag) {
  return items?.length
    ? `<${tag} class="instructions">${items.map(item => `<li>${escape(item)}</li>`).join('')}</${tag}>`
    : '<p class="empty-copy">待补充</p>';
}

function videoPanel({ video }, localPreview) {
  const landscape = video?.orientation === 'landscape';
  const frame = landscape ? 'landscape' : 'portrait';
  const section = (body, note = '') => `<section class="video-section" aria-labelledby="video-heading">
    <h2 id="video-heading">教学视频</h2><div class="video-stage ${frame}">${body}</div>${note}
  </section>`;
  if (!video) return section('<div class="video-placeholder"><span class="play-icon" aria-hidden="true">▷</span><span>教学视频待补充</span></div>');
  const { provider, id, src } = video;
  if (provider === 'mp4') {
    const safeUrl = localPreview && src === '/_local/video.mp4' ? src : new URL(src);
    if (typeof safeUrl !== 'string' && (safeUrl.protocol !== 'https:' || safeUrl.username || safeUrl.password)) {
      throw new Error('MP4 videos require an HTTPS URL without credentials');
    }
    const url = escape(safeUrl);
    return section(`<video controls playsinline preload="metadata" src="${url}"></video>`,
      `<p class="video-note" data-video-error hidden>视频暂时无法播放。<a href="${url}">打开视频文件</a></p>`);
  }
  const sources = {
    bilibili: [/^BV[a-zA-Z0-9]{10}$/, 'https://player.bilibili.com/player.html?autoplay=0&bvid=', 'https://www.bilibili.com/video/'],
    youtube: [/^[a-zA-Z0-9_-]{11}$/, 'https://www.youtube-nocookie.com/embed/', 'https://www.youtube.com/watch?v='],
  };
  const source = Object.hasOwn(sources, provider) ? sources[provider] : undefined;
  if (!source || !source[0].test(id)) throw new Error('Invalid embedded video provider or ID');
  const [, embedUrl, platformUrl] = source;
  return section(`<div class="video-placeholder"><button type="button" class="primary" data-video-embed="${escape(embedUrl + id)}">加载播放器</button></div>`,
    `<p class="video-note"><a href="${escape(platformUrl + id)}" rel="noreferrer">在原平台观看</a></p>`);
}

function crumbs(...items) {
  return `<nav class="crumbs" aria-label="面包屑">
    <a href="/">训练库</a>
    ${items.map(({ title, href }) => `<span aria-hidden="true">/</span>
      ${href ? `<a href="${href}">${title}</a>` : `<span aria-current="page">${title}</span>`}`).join('')}
  </nav>`;
}

function categoryLinks(activeCategory) {
  return categories.map(category => `<a class="chip theme-${category.color}" href="${categoryUrl(category)}"${category === activeCategory ? ' aria-current="page"' : ''}>
    <span class="chip-dot" aria-hidden="true"></span>${category.name}
  </a>`).join('');
}

function drillCard(drill) {
  return `<li class="drill-card theme-${drill.category.color}" data-drill-card="${drill.id}">
    <a href="${drillUrl(drill)}">
      <span class="card-cover">
        <span class="cover-court" aria-hidden="true"></span>
        <span class="cover-number" aria-hidden="true">${formatNumber(drill.number)}</span>
        <span class="card-done" hidden>✓ 已完成</span>
      </span>
      <span class="card-body">
        <span><strong>${drillTitle(drill)}</strong><small>${drill.group}</small></span>
        <span class="card-arrow" aria-hidden="true">↗</span>
      </span>
    </a>
  </li>`;
}

function categoryRail(category) {
  const items = categoryDrills(category);
  return `<section class="rail-section theme-${category.color}" aria-labelledby="section-${category.id}">
    <div class="section-top">
      <div>
        <h3 id="section-${category.id}">${category.name}训练</h3>
        <p>${category.goal}</p>
      </div>
      <div class="section-actions">
        <a class="more-link" href="${categoryUrl(category)}">分类详情 <span aria-hidden="true">↗</span></a>
        <button type="button" class="rail-button" data-direction="-1" aria-label="向左浏览${category.name}训练" hidden>←</button>
        <button type="button" class="rail-button" data-direction="1" aria-label="向右浏览${category.name}训练" hidden>→</button>
      </div>
    </div>
    <ul class="drill-rail" tabindex="0" aria-label="${category.name}训练卡片">${items.map(drillCard).join('')}</ul>
    ${category.id === 'recovery' ? '' : `<details class="all-drills">
      <summary>全部训练 <span>(${items.length})</span></summary>
      <ul>${items.map(drill => `<li><a href="${drillUrl(drill)}">${drillTitle(drill)}</a></li>`).join('')}</ul>
    </details>`}
  </section>`;
}

export function home() {
  return `<section class="hero">
    <div class="hero-copy">
      <p class="eyebrow" lang="en"><span aria-hidden="true"></span> Halfcourt Training</p>
      <h1>篮球训练库</h1>
      <p class="hero-description">选一个想提升的目标，找到适合的练习，记录每一次训练。</p>
      <a class="primary" href="#catalog">浏览训练 <span aria-hidden="true">↓</span></a>
    </div>
    <div class="hero-image" aria-hidden="true">
      <span class="hero-court"></span>
      <span class="hero-shadow"></span>
      <span class="hero-ball"><span></span></span>
    </div>
  </section>
  <section class="catalog" id="catalog" aria-labelledby="catalog-heading">
    <div class="catalog-heading">
      <h2 id="catalog-heading">按技能浏览</h2>
      <span>${categories.length} 个训练分类</span>
    </div>
    <nav class="chips" aria-label="训练分类">${categoryLinks()}</nav>
    ${categories.map(categoryRail).join('')}
  </section>`;
}

export function categoryPage(category) {
  const items = categoryDrills(category);
  return `${crumbs({ title: category.name + '训练' })}
  <section class="page-intro theme-${category.color}">
    <p class="eyebrow"><span aria-hidden="true"></span> 训练分类</p>
    <h1>${category.name}训练</h1>
    <p>${category.goal}</p>
  </section>
  <nav class="chips page-chips" aria-label="切换训练分类">${categoryLinks(category)}</nav>
  <div class="group-list">${category.groups.map(group => `<section class="drill-group">
    <h2>${group}</h2>
    <ul class="drill-grid">${items.filter(drill => drill.group === group).map(drillCard).join('')}</ul>
  </section>`).join('')}</div>`;
}

export function drillPage(drill, { localPreview = false } = {}) {
  const { category } = drill;
  const title = drillTitle(drill);
  const related = categoryDrills(category).filter(item => item.id !== drill.id);
  return `${crumbs({ title: category.name + '训练', href: categoryUrl(category) }, { title })}
  <section class="page-intro theme-${category.color}">
    <p class="eyebrow"><span aria-hidden="true"></span> ${category.name} · ${drill.group}</p>
    <h1>${title}</h1>
  </section>
  <div class="detail-layout">
    <div>
      ${videoPanel(drill, localPreview)}
      <section class="detail-box">
        <h2>动作步骤</h2>${contentList(drill.steps, 'ol')}
      </section>
      <section class="detail-box">
        <h2>动作拆解与训练提示</h2>${contentList(drill.tips, 'ul')}
      </section>
    </div>
    <aside class="detail-sidebar">
      <section class="detail-box">
        <h2>训练信息</h2>
        <dl class="meta-list"><div><dt>器材</dt><dd>${escape(drill.equipment || '待补充')}</dd></div><div><dt>难度</dt><dd>${escape(drill.level || '待补充')}</dd></div></dl>
        <button class="primary complete-button" aria-pressed="false" data-complete="${drill.id}" disabled>标记为已完成</button>
      </section>
      <section class="detail-box">
        <h2>完成奖励</h2><p><strong>+1</strong> 训练积分</p>
      </section>
    </aside>
  </div>
  <section class="related">
    <div class="section-top"><h2>相关训练</h2><a class="more-link" href="${categoryUrl(category)}">返回分类 ↗</a></div>
    <ul class="drill-grid">${related.map(drillCard).join('')}</ul>
  </section>`;
}
