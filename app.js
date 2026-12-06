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

function setupLibraryFilters() {
  const form = document.querySelector('[data-library-filters]');
  if (!form) return;
  const library = form.closest('.shooting-library');
  const sections = library.querySelectorAll('[data-library-section]');
  const count = form.querySelector('[data-match-count]');

  function applyFilters() {
    const equipment = form.elements.equipment.value;
    const tempo = form.elements.tempo.value;
    let shown = 0;
    for (const section of sections) {
      let sectionCount = 0;
      for (const group of section.querySelectorAll('[data-library-group]')) {
        let groupCount = 0;
        for (const item of group.querySelectorAll('[data-library-item]')) {
          item.hidden = !item.dataset.equipment.includes(equipment) || !item.dataset.tempo.includes(tempo);
          if (!item.hidden) groupCount += 1;
        }
        group.hidden = groupCount === 0;
        sectionCount += groupCount;
      }
      section.hidden = sectionCount === 0;
      shown += sectionCount;
    }
    count.textContent = shown ? `${shown} 项动作` : '没有符合条件的动作';
  }

  form.hidden = false;
  form.addEventListener('change', applyFilters);
  form.addEventListener('reset', () => setTimeout(applyFilters, 0));
  applyFilters();
}

function setupCoachChoices() {
  for (const select of document.querySelectorAll('[data-coach-slot]')) {
    const key = `halfcourt-coach-${select.dataset.coachSlot}`;
    const link = select.parentElement.querySelector('[data-coach-detail]');
    const update = () => {
      link.hidden = !select.value;
      if (select.value) link.href = select.value;
      else link.removeAttribute('href');
    };
    try {
      const saved = localStorage.getItem(key);
      if (saved && Array.from(select.options).some(option => option.value === saved)) select.value = saved;
    } catch {
      // Choices remain usable without browser storage.
    }
    select.addEventListener('change', () => {
      try {
        if (select.value) localStorage.setItem(key, select.value);
        else localStorage.removeItem(key);
      } catch {
        // Keep the current selection when storage is unavailable.
      }
      update();
    });
    update();
  }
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
setupLibraryFilters();
setupCoachChoices();
updateProgress();
