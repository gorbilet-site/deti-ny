const endings = [
  'Пусть в новом году будет много поводов улыбаться. И почаще собирайся с теми, кто тебе дорог.',
  'Желаю тебе весёлых снежных дней и новых открытий. И пусть найдётся время для любимых дел.',
  'Пусть рядом будут те, с кем хорошо смеяться и мечтать. И пусть за зиму случится что-нибудь чудесное.',
];

export function normalizeText(value) {
  return typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/gu, ' ') : '';
}

export function containsContact(value) {
  return /(?:https?:\/\/|www\.|[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}|(?:\d[ ().-]*){7,})/iu.test(value);
}

export function readGreetingInput(input) {
  const speechName = normalizeText(input?.name);
  const name = speechName.replace(/([аеёиоуыэюя])\u0301/giu, '$1').replace(/\+(?=[аеёиоуыэюя])/giu, '');
  const wish = normalizeText(input?.wish);
  const validName = /^[\p{L}\p{M}][\p{L}\p{M} ’'-]{0,44}$/u.test(name);
  if (!validName || !wish || wish.length > 160 || !/[\p{L}\p{N}]/u.test(wish) || containsContact(wish)) {
    throw new Error('Напишите имя (до 45 букв) и короткое желание без адресов, ссылок и телефонов.');
  }
  return { name, speechName, wish };
}

export function makeGreeting({ name, wish, speechName = name }, ending) {
  const index = [...(name + wish)].reduce((sum, char) => sum + char.codePointAt(0), 0) % endings.length;
  const quotedWish = wish.replace(/\.{3,}$/u, '…').replace(/\.$/u, '');
  const fullStop = /[!?…]$/u.test(quotedWish) ? '' : '.';
  const welcome = (child) => 'Здравствуй, ' + child + '! Это Дед Мороз.';
  const lines = [
    welcome(speechName),
    'Я весь вечер разбирал письма у ёлки. И твоё тоже нашёл.',
    'А вот и твоё желание: «' + quotedWish + '»' + fullStop,
    ending || endings[index],
    'С Новым годом! До скорой встречи!',
  ];
  return { text: [welcome(name), ...lines.slice(1)].join(' '), lines };
}
