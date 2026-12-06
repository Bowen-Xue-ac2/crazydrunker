import { categories } from './content/categories.mjs';
import { records } from './content/drills.mjs';
import { releases, shootingSeries } from './content/shooting.mjs';

const formatNumber = number => String(number).padStart(2, '0');
const categoryUrl = category => `/categories/${category.id}/`;
export const drillUrl = drill => `/drills/${drill.slug || drill.id}/`;
const categoryDrills = category => drills.filter(drill => drill.category === category &&
  (category.id !== 'shooting' || drill.sourceCode || drill.title));
export const drillTitle = drill => escape(drill.title || `待补充训练 ${formatNumber(drill.number)}`);

const characters = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escape = value => String(value).replace(/[&<>"']/g, character => characters[character]);

export { categories };
const slots = categories.flatMap(category => Array.from({ length: 5 }, (_, index) => {
  const id = `${category.id}-${index + 1}`;
  return { ...records[id], id, category, number: index + 1,
    group: records[id]?.group || category.groups[index % category.groups.length] };
}));

const shooting = categories.find(category => category.id === 'shooting');
const libraries = { release: '拉伸放松库', joint: '关节功能训练库', technique: '投篮技术专项库' };
const levels = ['基础', '进阶', '动态'];
const equipmentChoices = ['徒手', '弹力带', '杠铃', '哑铃', '泡沫轴'];
const tempoChoices = ['等长', '匀速', '爆发', '自由落体', '快速离心向心转换'];

function shootingDrill(sourceCode, details) {
  const id = `shooting-${sourceCode.toLowerCase()}`;
  return { ...details, ...records[id], id, sourceCode, category: shooting };
}

const sourceDrills = [
  ...releases.map(([code, area, method, emphasis]) => shootingDrill(code, {
    title: `${area}放松`, group: area, library: 'release', method,
    equipment: method.includes('泡沫轴') ? '泡沫轴' : undefined,
    emphasis: emphasis === '—' ? undefined : emphasis,
  })),
  ...shootingSeries.flatMap(([series, group, entries]) => entries.map(([code, title, level, detail, equipment]) => {
    const joint = series.startsWith('2.');
    return shootingDrill(code, { title, group, series, level, library: joint ? 'joint' : 'technique',
      ...(joint ? { tempo: detail, equipment } : { purpose: detail }) });
  })),
];
const sourceIds = new Set(sourceDrills.map(drill => drill.id));
const extra = Object.entries(records).filter(([id]) => !sourceIds.has(id) && !slots.some(slot => slot.id === id));
export const drills = [...slots, ...sourceDrills, ...extra.map(([id, record], index) => ({
  ...record,
  id,
  number: index + 6,
  category: categories.find(category => category.id === record.categoryId),
}))];

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const routes = new Set();
for (const drill of drills) {
  if (!slugPattern.test(drill.id) || !slugPattern.test(drill.slug || drill.id) ||
      !drill.category || (!drill.sourceCode && !drill.category.groups.includes(drill.group)) ||
      routes.has(drillUrl(drill))) {
    throw new Error(`Invalid category, group or duplicate route for drill ${drill.id}`);
  }
  routes.add(drillUrl(drill));
}

function levelLabel(drill) {
  return Number.isInteger(drill.level) && levels[drill.level - 1]
    ? `${drill.level} 级 · ${levels[drill.level - 1]}`
    : drill.level || '未注明';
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
        <span class="cover-number" aria-hidden="true">${drill.sourceCode || formatNumber(drill.number)}</span>
        <span class="card-done" hidden>✓ 已完成</span>
      </span>
      <span class="card-body">
        <span><strong>${drillTitle(drill)}</strong><small>${escape(drill.group)}</small></span>
        <span class="card-arrow" aria-hidden="true">↗</span>
      </span>
    </a>
  </li>`;
}

function categoryRail(category) {
  const items = categoryDrills(category);
  const featured = category === shooting
    ? Object.keys(libraries).flatMap(library => items.filter(drill => drill.library === library).slice(0, 2))
    : items;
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
    <ul class="drill-rail" tabindex="0" aria-label="${category.name}训练卡片">${featured.map(drillCard).join('')}</ul>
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
  ${category === shooting ? shootingLibrary(items) : `<div class="group-list">${category.groups.map(group => `<section class="drill-group">
    <h2>${group}</h2>
    <ul class="drill-grid">${items.filter(drill => drill.group === group).map(drillCard).join('')}</ul>
  </section>`).join('')}</div>`}`;
}

function filterSelect(name, label, choices) {
  return `<label>${label}<select name="${name}">
    <option value="">全部</option>
    ${choices.map(choice => `<option>${choice}</option>`).join('')}
  </select></label>`;
}

function shootingLibrary(items) {
  const sections = Object.entries(libraries).map(([library, label]) => ({
    label, library, groups: library === 'release' ? [[null, '按部位']]
      : shootingSeries.filter(([series]) => series.startsWith(library === 'joint' ? '2.' : '3.')),
  }));
  const unclassified = items.filter(drill => !drill.library);
  if (unclassified.length) sections.push({ label: '其他投篮训练', library: undefined, groups: [[null, '其他']] });
  return `<section class="shooting-library" aria-label="投篮专项训练动作库">
    <form class="library-filters" data-library-filters hidden>
      ${filterSelect('equipment', '训练设备', equipmentChoices)}
      ${filterSelect('tempo', '训练节奏', tempoChoices)}
      <button class="secondary" type="reset">清除筛选</button>
      <p data-match-count role="status"></p>
    </form>
    ${sections.map(({ label, library, groups }) => `<section class="library-section" data-library-section>
      <h2>${label}</h2>
      ${groups.map(([series, group]) => `<section class="library-group" data-library-group>
        <h3>${group}</h3>
        <ul class="library-list">${items.filter(drill => drill.library === library && (!series || drill.series === series)).map(drill => `
          <li data-library-item data-equipment="${escape(drill.equipment || '')}" data-tempo="${escape(drill.tempo || '')}">
            <a href="${drillUrl(drill)}"><small>${drill.sourceCode || ''}</small> ${drillTitle(drill)}</a>
            <span>${escape([drill.level ? levelLabel(drill) : null, drill.equipment, drill.tempo].filter(Boolean).join(' / '))}</span>
          </li>`).join('')}</ul>
      </section>`).join('')}
    </section>`).join('')}
  </section>`;
}

function coachCell(series, group, level) {
  const options = sourceDrills.filter(drill => drill.series === series && drill.level === level);
  if (!options.length) return '<td class="empty-copy">未收录</td>';
  return `<td>
    <select data-coach-slot="${series}-${level}" aria-label="${group} ${level}级动作">
      <option value="">选择动作</option>
      ${options.map(drill => `<option value="${drillUrl(drill)}">${drill.sourceCode} · ${drillTitle(drill)}</option>`).join('')}
    </select>
    <a class="more-link" data-coach-detail hidden>查看动作 ↗</a>
  </td>`;
}

export function coachPage() {
  return `${crumbs({ title: '教练端' })}
    <section class="page-intro theme-blue">
      <h1>教练端动作选项表</h1>
      <p>按部位或投篮系列选择动作。选项保存在当前浏览器。</p>
    </section>
    ${[['2.', '关节功能训练'], ['3.', '投篮技术专项']].map(([prefix, label]) => `
      <section class="library-section">
        <h2>${label}</h2>
        <div class="coach-scroll" tabindex="0" role="region" aria-label="${label}动作表">
          <table class="coach-table">
            <caption>${label}等级。投篮技术专项采用原清单建议等级。</caption>
            <thead><tr><th scope="col">部位或系列</th>${levels.map((label, index) => `<th scope="col">${index + 1} 级 · ${label}</th>`).join('')}</tr></thead>
            <tbody>${shootingSeries.filter(([series]) => series.startsWith(prefix)).map(([series, group]) => `
              <tr><th scope="row">${group}</th>${levels.map((_, index) => coachCell(series, group, index + 1)).join('')}</tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>`).join('')}
    <noscript>启用 JavaScript 后可以保存并打开选中的动作。</noscript>`;
}

function releaseRecommendations(drill) {
  if (drill.library === 'release') return '';
  const series = drill.series?.match(/^\d\.\d+/)?.[0];
  const bySeries = {
    '2.1': ['S01', 'S02'],
    '2.2': ['S01', 'S02'],
    '2.3': ['S01', 'S02', 'S03'],
    '2.4': ['S02', 'S03', 'S05'],
    '2.5': ['S02', 'S04', 'S05'],
    '2.6': ['S02', 'S04', 'S05'],
    '2.7': ['S03', 'S04', 'S05'],
    '2.8': ['S05', 'S06'],
    '2.9': ['S07', 'S09', 'S10'],
    '2.10': ['S07', 'S10', 'S11'],
    '2.11': ['S01', 'S02', 'S05'],
    '2.12': ['S01', 'S02', 'S05'],
    '3.1': ['S01', 'S03', 'S05'],
    '3.2': ['S09', 'S10', 'S11'],
    '3.3': ['S01', 'S05', 'S09'],
  };
  const ids = bySeries[series] || ['S01', 'S05', 'S09'];
  const options = sourceDrills.filter(item => ids.includes(item.sourceCode));
  return `<details class="prep-card" open>
    <summary>训练前放松</summary>
    <p>先做以下部位的放松，再进入正式动作。</p>
    <ul>${options.map(item => `<li><a href="${drillUrl(item)}">${drillTitle(item)}</a></li>`).join('')}</ul>
  </details>`;
}

export function drillPage(drill, { localPreview = false } = {}) {
  const { category } = drill;
  const title = drillTitle(drill);
  const related = categoryDrills(category).filter(item => item.id !== drill.id &&
    (!drill.library || (item.library === drill.library &&
      (!drill.series || item.series === drill.series)))).slice(0, 5);
  return `${crumbs({ title: category.name + '训练', href: categoryUrl(category) }, { title })}
  <section class="page-intro theme-${category.color}">
    <p class="eyebrow"><span aria-hidden="true"></span> ${escape([category.name, drill.group, drill.sourceCode].filter(Boolean).join(' · '))}</p>
    <h1>${title}</h1>
  </section>
  ${releaseRecommendations(drill)}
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
        <dl class="meta-list">
          ${[
            ['训练设备', drill.equipment || '未注明'],
            ['训练节奏', drill.tempo || '未注明'],
            ['动作等级', levelLabel(drill)],
            ['放松方式', drill.method],
            ['动作重点', drill.emphasis],
            ['训练目的', drill.purpose],
          ].filter(([, value]) => value).map(([label, value]) => `<div><dt>${label}</dt><dd>${escape(value)}</dd></div>`).join('')}
        </dl>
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
