import { orderEventsByDate, safeLink } from './shared.js';
import { makeVideo, prepareAudio } from './video.js';
import { makeGreeting, readGreetingInput } from './greeting.js';

const $ = (selector, root = document) => root.querySelector(selector);
const staticSite = document.documentElement.dataset.hosting === 'pages';
const icons = {
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-14 5h2m4 0h2"/>',
  pin: '<path d="M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  video: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>',
  ticket: '<path d="M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4V6Zm12 0v2m0 3v2m0 3v2"/>',
};

function hydrateIcons(root) {
  for (const badge of root.querySelectorAll('[data-icon]')) {
    const path = icons[badge.dataset.icon];
    if (path) badge.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + path + '</svg>';
  }
}

async function getJSON(path, options) {
  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'Что-то пошло не так. Попробуйте чуть позже.');
  return data;
}

function getSiteData(name, options) {
  return getJSON(new URL(staticSite ? './data/' + name + '.json' : './api/' + name, import.meta.url), options);
}

async function getGreeting(input, voiceApiUrl) {
  if (staticSite || voiceApiUrl) return makeGreeting(readGreetingInput(input));
  return getJSON(new URL('./api/greeting', import.meta.url), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(14000),
  });
}

hydrateIcons(document);

const menuButton = $('.menu-button');
const navigation = $('.navigation');
menuButton.hidden = false;
menuButton.addEventListener('click', () => {
  menuButton.setAttribute('aria-expanded', String(menuButton.getAttribute('aria-expanded') === 'false'));
});
navigation.addEventListener('click', (event) => {
  if (event.target.closest('a')) menuButton.setAttribute('aria-expanded', 'false');
});
$('.site-header').addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menuButton.getAttribute('aria-expanded') === 'true') {
    menuButton.setAttribute('aria-expanded', 'false');
    menuButton.focus();
  }
});

function showImage(selector, source, afterLoad) {
  if (!source) return;
  for (const image of document.querySelectorAll(selector)) {
    if (image.getAttribute('src') === source) continue;
    image.addEventListener('load', () => {
      image.hidden = false;
      afterLoad?.(image);
    }, { once: true });
    image.src = source;
  }
}

const siteConfig = getSiteData('config', { signal: AbortSignal.timeout(12000) }).then((config) => {
  for (const node of document.querySelectorAll('[data-copy]')) {
    const value = config.copy?.[node.dataset.copy];
    if (value) node.textContent = value;
  }
  const giveaway = safeLink(config.vkUrl);
  if (!giveaway && config.vkCommunityUrl) $('#vk-link').textContent = 'Открыть сообщество';
  for (const [service, url] of [['max', config.maxUrl], ['vk', giveaway || config.vkCommunityUrl]]) {
    const target = safeLink(url);
    if (!target) continue;
    const link = $('#' + service + '-link');
    link.href = target;
    link.hidden = false;
    $('#' + service + '-note').hidden = true;
  }
  showImage('.brand-mark', config.balloonLogo);
  showImage('.brand-logo', config.textLogo);
  showImage('.max-mark img', config.maxMark, (image) => {
    $('span', image.parentElement).hidden = true;
  });
  const voiceApiUrl = config.voiceApiUrl === './api/voice' && !staticSite
    ? new URL(config.voiceApiUrl, import.meta.url).href : safeLink(config.voiceApiUrl);
  $('#cloud-voice-note').hidden = !voiceApiUrl;
  return voiceApiUrl;
}).catch(() => '');

const form = $('#greeting-form');
const submit = $('.submit', form);
const result = $('#result');
const resultText = $('#result-text');
const greetingStatus = $('#greeting-status');
const video = $('#greeting-video');
const videoProgress = $('#video-progress');
const download = $('#download-greeting');
let videoUrl;
let busy = false;

function setGreetingStatus(message, error = false) {
  greetingStatus.textContent = message;
  greetingStatus.dataset.error = String(error);
}

function clearVideo() {
  if (!videoUrl) return;
  video.pause();
  video.removeAttribute('src');
  video.load();
  download.removeAttribute('href');
  URL.revokeObjectURL(videoUrl);
  videoUrl = undefined;
}

async function requestGreeting(input) {
  if (busy) return;
  busy = true;
  submit.disabled = true;
  $('#name').readOnly = true;
  $('#wish').readOnly = true;
  videoProgress.hidden = false;
  videoProgress.removeAttribute('value');
  setGreetingStatus('Готовим поздравление…');
  let audio;
  try {
    const prepared = prepareAudio();
    audio = prepared.audio;
    const [voiceApiUrl] = await Promise.all([siteConfig, prepared.resumed]);
    if (!voiceApiUrl && document.documentElement.dataset.voice === 'cloud') {
      throw new Error('Облачная озвучка пока недоступна. Обновите страницу и попробуйте ещё раз.');
    }
    const response = await getGreeting(input, voiceApiUrl);
    if (typeof response.text !== 'string' || !response.text || !Array.isArray(response.lines) || !response.lines.length) {
      throw new Error('Поздравление не загрузилось. Попробуйте ещё раз.');
    }
    setGreetingStatus(voiceApiUrl ? 'Готовим русскую озвучку на сервере…' :
      'Готовим русскую озвучку. При первом запуске голос загружается.');
    let recording = false;
    const { file, extension } = await makeVideo(response.lines, audio, {
      voiceApiUrl,
      input,
      onDownload(fraction) { videoProgress.value = fraction; },
      onSpeech(fraction) {
        setGreetingStatus(voiceApiUrl ? 'Синхронизируем движения губ с голосом…' :
          'Записываем голос и синхронизируем движения губ…');
        videoProgress.value = fraction;
      },
      onCapture(fraction) {
        if (!recording) {
          recording = true;
          setGreetingStatus('Собираем видео…');
        }
        videoProgress.value = fraction;
      },
    });
    clearVideo();
    videoUrl = URL.createObjectURL(file);
    video.src = videoUrl;
    download.href = videoUrl;
    download.download = 'pozdravlenie-ot-deda-moroza.' + extension;
    resultText.textContent = response.text;
    result.hidden = false;
    form.hidden = true;
    $('#result-title').focus();
    setGreetingStatus('Видео готово.');
  } catch (error) {
    const message = error.name === 'TimeoutError' ? 'Сервер ответил слишком долго. Попробуйте ещё раз.' : error.message;
    setGreetingStatus(message, true);
  } finally {
    if (audio) void audio.close().catch(() => {});
    videoProgress.hidden = true;
    $('#name').readOnly = false;
    $('#wish').readOnly = false;
    busy = false;
    submit.disabled = false;
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const values = new FormData(form);
  const name = values.get('name').trim();
  const wish = values.get('wish').trim();
  if (!name || !wish) {
    setGreetingStatus('Заполните оба поля.', true);
    $(name ? '#wish' : '#name').focus();
    return;
  }
  requestGreeting({ name, wish });
});
submit.disabled = false;
$('#reset-greeting').addEventListener('click', () => {
  clearVideo();
  resultText.textContent = '';
  result.hidden = true;
  form.hidden = false;
  setGreetingStatus('');
  $('#name').focus();
});

const dateFilter = $('#date-filter');
const ageFilter = $('#age-filter');
const filters = [dateFilter, ageFilter];
const ageValues = new Set(Array.from(ageFilter.options).slice(1).map((option) => option.value));
const ageNote = $('#age-unavailable');
const eventAge = (value) => value.replace(/\s+/gu, '');
const reset = $('#reset-filters');
const reload = $('#reload-events');
const grid = $('#event-grid');
const eventStatus = $('#events-status');
const eventTemplate = $('#event-template');
const eventDateFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const eventDayFormat = new Intl.DateTimeFormat('en-GB', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Europe/Moscow',
});
const eventDateLimit = 3;
let directory = null;
let renderedEventDay = '';
let loading = false;
let lastCheckFailed = false;

function currentEventDay() {
  const { year, month, day } = Object.fromEntries(
    eventDayFormat.formatToParts().map(({ type, value }) => [type, value]),
  );
  return year + '-' + month + '-' + day;
}

function eventDates(item, selectedDate) {
  if (selectedDate) {
    const match = item.periods?.find(({ start, end }) => start === selectedDate && end === selectedDate);
    return match?.label || eventDateFormat.format(new Date(selectedDate + 'T12:00:00Z'));
  }
  const labels = item.periods?.map(({ label }) => label).filter(Boolean);
  const reported = labels?.length ? labels : item.date.split(/[\r\n;]+/u).map((day) => day.trim()).filter(Boolean);
  return reported.slice(0, eventDateLimit).join(' · ');
}

function renderEvents() {
  renderedEventDay = currentEventDay();
  const events = directory?.items ?? [];
  const hasAge = events.some((item) => ageValues.has(eventAge(item.age)));
  ageFilter.disabled = !hasAge;
  if (!hasAge) ageFilter.value = '';
  ageNote.hidden = hasAge || !events.length;
  const date = dateFilter.value;
  const age = ageFilter.value;
  reset.hidden = !filters.some((filter) => filter.value);
  const filtered = events.filter((item) =>
    (!date || item.periods?.some(({ start, end }) => start <= date && date <= end))
      && (!age || eventAge(item.age) === age));
  const ordered = date ? filtered : orderEventsByDate(filtered, renderedEventDay);
  const cards = document.createDocumentFragment();
  for (const item of ordered) {
    const card = eventTemplate.content.cloneNode(true);
    hydrateIcons(card);
    const dates = eventDates(item, date);
    const price = item.price || item.oldPrice;
    const details = {
      h3: item.title,
      '.event-description': item.description,
      '.event-category': item.category,
      '.event-date': [dates, item.time].filter(Boolean).join(' · '),
      '.event-place': item.venue,
      '.event-age': item.age,
      '.event-price': price,
      '.event-old-price': item.price ? item.oldPrice : '',
    };
    for (const [selector, value] of Object.entries(details)) {
      const node = $(selector, card);
      node.textContent = value;
      node.hidden = !value;
    }
    $('[data-info="date"]', card).hidden = !item.date && !item.time;
    $('[data-info="venue"]', card).hidden = !item.venue;
    $('[data-info="admission"]', card).hidden = !item.age && !price;
    $('.event-separator', card).hidden = !item.age || !price;
    if (item.price && item.oldPrice) {
      $('.event-price', card).setAttribute('aria-label', 'Цена со скидкой ' + item.price);
      $('.event-old-price', card).setAttribute('aria-label', 'Цена без скидки ' + item.oldPrice);
    }
    const photo = $('.event-image img', card);
    const frame = photo.parentElement;
    const categoryTag = $('.event-category', card);
    const source = safeLink(item.image);
    const hidePhoto = () => {
      frame.hidden = true;
      $('.event-content', card).prepend(categoryTag);
    };
    if (source) {
      photo.addEventListener('error', hidePhoto, { once: true });
      photo.src = source;
    } else {
      hidePhoto();
    }
    const target = safeLink(item.url);
    if (target) {
      const link = $('.event-link', card);
      link.hidden = false;
      link.href = target;
      link.setAttribute('aria-label', 'Купить билет · ' + item.title);
    }
    cards.append(card);
  }
  grid.replaceChildren(cards);
  const message = !directory
    ? (lastCheckFailed ? 'Афиша временно недоступна.' : 'Загружаем афишу…')
    : !events.length
      ? 'В афише пока нет мероприятий.'
      : !filtered.length ? 'По этим фильтрам ничего не нашлось.' : '';
  eventStatus.textContent = lastCheckFailed && directory
    ? [message, 'Показываем последнюю загруженную афишу.'].filter(Boolean).join(' ')
    : message;
  reload.hidden = !lastCheckFailed;
}

async function refreshEvents() {
  if (loading) return;
  loading = true;
  reload.disabled = true;
  try {
    const next = await getSiteData('events', { cache: 'no-cache', signal: AbortSignal.timeout(13000) });
    if (!Array.isArray(next.items)) throw new Error('Нет данных афиши.');
    const shouldRender = currentEventDay() !== renderedEventDay
      || JSON.stringify(directory) !== JSON.stringify(next) || lastCheckFailed;
    directory = next;
    lastCheckFailed = Boolean(next.stale);
    if (shouldRender) renderEvents();
  } catch {
    lastCheckFailed = true;
    renderEvents();
  } finally {
    loading = false;
    reload.disabled = false;
  }
}
for (const filter of filters) filter.addEventListener('change', renderEvents);
reset.addEventListener('click', () => {
  for (const filter of filters) filter.value = '';
  renderEvents();
  filters[0].focus();
});
reload.addEventListener('click', refreshEvents);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshEvents();
});
refreshEvents();
setInterval(() => {
  if (!document.hidden) refreshEvents();
}, 60000);
