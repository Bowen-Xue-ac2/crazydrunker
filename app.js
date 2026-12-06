const storageKey = 'halfcourt-completed-drills';

function readProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (Array.isArray(saved)) return new Set(saved.filter(id => typeof id === 'string'));
  } catch {
    // Storage is optional in private browsing contexts.
  }
  return new Set();
}

let completed = readProgress();

function setupRails() {
  document.querySelectorAll('.rail-section').forEach(section => {
    const rail = section.querySelector('.drill-rail');
    const [previous, next] = section.querySelectorAll('.rail-button');
    function update() {
      previous.setAttribute('aria-disabled', String(rail.scrollLeft <= 1));
      next.setAttribute('aria-disabled', String(rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 1));
    }
    for (const button of [previous, next]) {
      button.hidden = false;
      button.addEventListener('click', () => {
        if (button.getAttribute('aria-disabled') === 'true') return;
        rail.scrollBy({ left: Number(button.dataset.direction) * rail.clientWidth * 0.7 });
      });
    }
    rail.addEventListener('scroll', update, { passive: true });
    update();
  });
}

function updateProgress() {
  document.querySelector('#progress-count').textContent = completed.size;
  document.querySelectorAll('[data-drill-card]').forEach(card => {
    card.querySelector('.card-done').hidden = !completed.has(card.dataset.drillCard);
  });
  const button = document.querySelector('[data-complete]');
  if (!button) return;
  const isComplete = completed.has(button.dataset.complete);
  button.disabled = false;
  button.setAttribute('aria-pressed', String(isComplete));
  button.textContent = isComplete ? '✓ 已完成 · 撤销' : '标记为已完成';
}

document.querySelector('[data-complete]')?.addEventListener('click', event => {
  const id = event.currentTarget.dataset.complete;
  const isComplete = !completed.has(id);
  if (isComplete) completed.add(id);
  else completed.delete(id);
  try {
    localStorage.setItem(storageKey, JSON.stringify([...completed]));
  } catch {
    // The current page remains usable with storage disabled.
  }
  updateProgress();
  if (isComplete) document.querySelector('#reward').showModal();
});

window.addEventListener('resize', () => {
  for (const rail of document.querySelectorAll('.drill-rail')) rail.dispatchEvent(new Event('scroll'));
});
window.addEventListener('pageshow', () => {
  completed = readProgress();
  updateProgress();
});
window.addEventListener('storage', event => {
  if (event.storageArea !== localStorage || (event.key !== storageKey && event.key !== null)) return;
  completed = readProgress();
  updateProgress();
});
document.querySelector('[data-video-embed]')?.addEventListener('click', event => {
  const button = event.currentTarget;
  const player = document.createElement('iframe');
  player.src = button.dataset.videoEmbed;
  player.title = '教学视频播放器';
  player.allow = 'encrypted-media; picture-in-picture; fullscreen';
  player.allowFullscreen = true;
  button.closest('.video-stage').replaceChildren(player);
  player.focus();
});
const video = document.querySelector('.video-stage video');
if (video) {
  const showVideoError = () => { document.querySelector('[data-video-error]').hidden = false; };
  video.addEventListener('error', showVideoError);
  if (video.error) showVideoError();
}
setupRails();
updateProgress();
