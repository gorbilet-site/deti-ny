// Adapted from tiny-voca-ru's Apache-2.0 Russian G2P. See tiny-voca-ru-NOTICE.txt.
const vowels = { а: 'a', я: 'a', о: 'o', ё: 'o', у: 'u', ю: 'u', э: 'e', е: 'e', ы: 'ɨ', и: 'i' };
const consonants = {
  б: 'b', в: 'v', г: 'ɡ', д: 'd', ж: 'ʐ', з: 'z', й: 'j', к: 'k', л: 'l', м: 'm', н: 'n',
  п: 'p', р: 'r', с: 's', т: 't', ф: 'f', х: 'x', ц: 'ts', ч: 'tɕ', ш: 'ʂ', щ: 'ɕ',
};
const vowelPhone = new Set(Object.values(vowels));
const canSoften = new Set('p b t d k ɡ f v s z x m n l r'.split(' '));
const isSoft = (phone) => phone.endsWith('ʲ') || ['tɕ', 'ɕ', 'j'].includes(phone);
const voiced = new Map();
const devoiced = new Map();
for (const [hard, partner] of [['p', 'b'], ['t', 'd'], ['k', 'ɡ'], ['f', 'v'], ['s', 'z'], ['ʂ', 'ʐ']]) {
  for (const soft of hard === 'ʂ' ? [''] : ['', 'ʲ']) {
    voiced.set(hard + soft, partner + soft);
    devoiced.set(partner + soft, hard + soft);
  }
}
const voiceless = new Set([...voiced.keys(), 'ɕ', 'x', 'xʲ', 'ts', 'tɕ']);
const enclitics = new Set('бы б же ж ли ль'.split(' '));
const proclitics = new Set('без безо в во для до за из изо к ко на над надо о об обо от ото по под подо пред предо при про с со у через сквозь между перед передо не ни'.split(' '));
const unstressedWords = new Set('а и но или да что чтоб чтобы то я'.split(' '));
const fullO = new Set('но то что чтоб радио какао трио кредо боа'.split(' '));
const keepG = new Set('ого много немного строго нестрого убого дорого недорого полого отлого разлого'.split(' '));

const pairs = (words) => new Map(words.trim().split(/\s+/u).map((pair) => pair.split('/')));
const exceptions = pairs(`
  что/што чтоб/штоб чтобы/штобы ничто/ништо нечто/нешто конечно/конешно нарочно/нарошно бог/бох
  кафе/кафэ шоссе/шоссэ пюре/пюрэ купе/купэ тире/тирэ турне/турнэ кашне/кашнэ пенсне/пенснэ
  кабаре/кабарэ реле/рэлэ резюме/резюмэ ателье/атэлье фрикасе/фрикасэ безе/безэ
`);
const nounStems = pairs(`
  тест/тэст интернет/интэрнэт модел/модэл отел/отэл компьютер/компьютэр менеджер/мэнэджэр
  менеджмент/мэнэджмэнт бизнес/бизнэс тенденци/тэндэнци теннис/тэннис темп/тэмп стенд/стэнд
  свитер/свитэр детектив/дэтэктив антенн/антэнн лидер/лидэр рейтинг/рэйтинг бренд/брэнд
  тренд/трэнд сленг/слэнг гаджет/гаджэт хакер/хакэр тостер/тостэр постер/постэр кластер/кластэр
  бартер/бартэр блогер/блогэр кетчуп/кэтчуп кемпинг/кэмпинг фейк/фэйк модем/модэм тембр/тэмбр
  партер/партэр диспансер/диспансэр бутерброд/бутэрброд интервал/интэрвал интерфейс/интэрфэйс
  тезис/тэзис пастел/пастэл модерн/модэрн демпинг/дэмпинг бестселлер/бэстсэллэр тент/тэнт
  тестировани/тэстировани тестировщик/тэстировщик сегодн/севодн яичниц/яишниц скворечник/скворешник
`);
const adjectiveStems = pairs(`
  скучн/скушн прачечн/прачешн сегодняшн/севодняшн тестов/тэстов компьютерн/компьютэрн
  модельн/модэльн теннисн/тэннисн
`);
const nounEndings = new Set(' а у ом е ы и ов ам ами ах ь ей ю ью я ем ям ями ях'.split(' '));
const adjectiveEndings = new Set('о а ы ый ий ой ая яя ое ее ые ие ого его ому ему ым им ом ем ую юю ых их ыми ими ей'.split(' '));
const clusters = [
  [/ть?ся$/u, 'ца'], [/вств/gu, 'ств'], [/стск/gu, 'ск'], [/н[тд](?=ск|ц)/gu, 'н'], [/нтг/gu, 'нг'],
  [/ндш/gu, 'нш'], [/стн/gu, 'сн'], [/здн/gu, 'зн'], [/стл/gu, 'сл'], [/лнц/gu, 'нц'], [/рдц/gu, 'рц'],
  [/[тд]ств/gu, 'цтв'], [/[тд]ск(?=(ий|ая|ое|ие|ого|ому|ом|ой|ую|их|им|ими|а|у|е)?$)/gu, 'цк'],
];
const punctuation = /^[,.?!;:()—…]$/u;

function respell(text, plain) {
  let result = exceptions.get(plain) ?? plain;
  if (result === plain) {
    for (let cut = plain.length; cut > 0; cut--) {
      const stem = plain.slice(0, cut);
      const ending = plain.slice(cut);
      const base = (nounEndings.has(ending) && nounStems.get(stem)) ||
        (adjectiveEndings.has(ending) && adjectiveStems.get(stem));
      if (base) {
        result = base + ending;
        break;
      }
    }
  }
  for (const [pattern, replacement] of clusters) result = result.replace(pattern, replacement);
  if (!keepG.has(plain)) result = result.replace(/([ое])го$/u, '$1во');
  if (result === plain) return text;
  const stress = Array.from(text.matchAll(/(\+?)[аеёиоуыэюя]/gu), (match) => match[1]);
  let index = 0;
  return result.replace(/[аеёиоуыэюя]/gu, (letter) => (stress[index++] ?? '') + letter);
}

function phoneticWords(words) {
  const groups = [];
  let pending = [];
  for (const word of words) {
    for (const [index, part] of word.split('-').entries()) {
      const key = part.replaceAll('+', '');
      if (!key) continue;
      const group = groups.at(-1);
      const followsStressedPreposition = group && !pending.length && proclitics.has(group.at(-1).key) && group.at(-1).stressed;
      const auto = index === 0 && !part.includes('+') && !key.includes('ё') &&
        !proclitics.has(key) && !enclitics.has(key) && !unstressedWords.has(key) && !followsStressedPreposition &&
        (key.match(/[аеёиоуыэюя]/gu)?.length ?? 0) === 1;
      const text = auto ? part.replace(/[аеёиоуыэюя]/u, '+$&') : part;
      const stressed = text.includes('+') || key.includes('ё');
      const unit = { text, key, hyphen: index > 0, stressed };
      if (stressed) {
        groups.push([...pending, unit]);
        pending = [];
      } else if (group && !pending.length && (unit.hyphen || enclitics.has(key) || followsStressedPreposition)) {
        group.push(unit);
      } else {
        pending.push(unit);
      }
    }
  }
  if (pending.length && groups.length) groups.at(-1).push(...pending);
  else if (pending.length) groups.push(pending);
  return groups;
}

function spell({ text, key, hyphen }, unit) {
  const word = respell(text, key);
  const letters = Array.from(word.matchAll(/(\+?)([а-яё])/gu), ([, stress, letter]) => ({ letter, stress: Boolean(stress) }));
  const inferredYo = !letters.some(({ stress }) => stress);
  const loan = /[бвгджзклмнпрстфхц]\+?э/u.test(word);
  const segments = [];
  for (const [index, { letter, stress }] of letters.entries()) {
    const before = letters[index - 1]?.letter ?? '';
    const after = letters[index + 1]?.letter ?? '';
    if (consonants[letter]) {
      const phone = consonants[letter];
      const soft = canSoften.has(phone) && /^[еёиюяь]$/u.test(after);
      segments.push({ phone: soft ? phone + 'ʲ' : phone, letter, unit, loan });
    } else if (vowels[letter]) {
      let phone = vowels[letter];
      let context = '';
      if (/^[жшц]$/u.test(before)) {
        context = letter === 'э' ? 'hard' : 'hush';
        if (phone === 'i') phone = 'ɨ';
      } else if (consonants[before]) {
        context = isSoft(segments.at(-1).phone) ? 'soft' : 'hard';
      } else if (/^[яюеё]$/u.test(letter) || (/^[ьъ]$/u.test(before) && /^[ио]$/u.test(letter))) {
        segments.push({ phone: 'j', unit });
        context = 'soft';
      }
      segments.push({
        phone, letter, unit, context, stressed: stress || (letter === 'ё' && inferredYo),
        full: (letter === 'ё' && !inferredYo && !stress) || (!hyphen && phone === 'o' && fullO.has(key)),
      });
    }
  }
  const lastVowel = segments.findLast((segment) => vowelPhone.has(segment.phone));
  if (lastVowel) lastVowel.lastVowel = true;
  if (segments.length) {
    segments[0].initial = true;
    segments.at(-1).final = true;
  }
  return segments;
}

function soundsInWord(units) {
  const segments = [];
  for (const [index, unit] of units.entries()) {
    const spelled = spell(unit, index);
    const first = spelled[0];
    const before = segments.at(-1)?.phone;
    if (first && vowelPhone.has(first.phone) && before && !vowelPhone.has(before) && !isSoft(before)) {
      first.context = 'hard';
      if (first.phone === 'i') first.phone = 'ɨ';
    }
    segments.push(...spelled);
  }

  for (const [index, segment] of segments.entries()) {
    const next = segments[index + 1];
    if (next?.unit === segment.unit && /^ɡʲ?$/u.test(segment.phone) && /^(?:kʲ?|tɕ)$/u.test(next.phone)) {
      segment.phone = segment.phone.replace('ɡ', 'x');
    }
  }
  let voicing = 'devoice';
  for (let index = segments.length - 1; index >= 0; index--) {
    const segment = segments[index];
    if (!voiceless.has(segment.phone) && !devoiced.has(segment.phone)) {
      voicing = '';
      continue;
    }
    const partners = voicing === 'devoice' ? devoiced : voicing === 'voice' ? voiced : null;
    segment.phone = partners?.get(segment.phone) ?? segment.phone;
    if (segment.letter !== 'в') voicing = voiceless.has(segment.phone) ? 'devoice' : 'voice';
  }
  for (let index = segments.length - 2; index >= 0; index--) {
    const segment = segments[index];
    const next = segments[index + 1];
    if (!canSoften.has(segment.phone)) continue;
    if (next.phone === segment.phone + 'ʲ' || (segment.unit === next.unit && (
      (segment.phone === 'n' && /^(?:tɕ|ɕ)$/u.test(next.phone)) ||
      (/^[sz]$/u.test(segment.phone) && /^(?:tʲ|dʲ|nʲ)$/u.test(next.phone) && !segment.initial && !segment.loan)
    ))) segment.phone += 'ʲ';
  }

  const merged = [];
  for (const segment of segments) {
    const previous = merged.at(-1);
    const phone = segment.phone;
    const preceding = previous?.phone ?? '';
    const sameUnit = previous?.unit === segment.unit;
    if (sameUnit && preceding === phone && !vowelPhone.has(phone)) continue;
    const shushing = /^(?:sʲ?|ʂ)$/u.test(preceding) && /^(?:tɕ|ɕ)$/u.test(phone);
    const assimilates = shushing || (/^sʲ?$/u.test(preceding) && phone === 'ʂ') ||
      (/^zʲ?$/u.test(preceding) && phone === 'ʐ') ||
      (sameUnit && /^[td]ʲ?$/u.test(preceding) && /^(?:ts|tɕ)$/u.test(phone));
    if (assimilates) {
      previous.phone = shushing ? 'ɕ' : phone;
      if (sameUnit) continue;
    }
    merged.push(segment);
  }
  reduceVowels(merged);
  return merged.map(({ phone, stressed }) => [phone, Number(Boolean(stressed))]);
}

function reduceVowels(segments) {
  const vowelIndexes = [];
  for (const [index, segment] of segments.entries()) {
    if (vowelPhone.has(segment.phone)) vowelIndexes.push(index);
  }
  const stressed = vowelIndexes.find((index) => segments[index].stressed);
  if (stressed === undefined) return;
  for (const [order, index] of vowelIndexes.entries()) {
    const segment = segments[index];
    const { phone, full, context, final, lastVowel, unit } = segment;
    if (segment.stressed || full || /^[uiɨ]$/u.test(phone)) continue;
    const afterStress = index > stressed;
    const following = segments[index + 1];
    const last = segments[index + 2];
    const beforeFinalJe = following?.phone === 'j' && last?.final && last.letter === 'е' && last.unit === unit;
    if (phone === 'e' && afterStress && ((final && context === 'hush') ||
        (beforeFinalJe && (context === 'soft' || context === 'hush')))) segment.phone = 'ə';
    else if (context === 'soft') {
      segment.phone = phone === 'a' && afterStress && lastVowel && !isSoft(following?.phone ?? '') ? 'ə' : 'i';
    } else if (phone === 'e') segment.phone = context === 'hush' ? 'ɨ' : 'e';
    else segment.phone = !afterStress && (context === '' || vowelIndexes[order + 1] === stressed) ? 'ɐ' : 'ə';
  }
}

export function vocaPhonemes(text) {
  const parts = text.toLocaleLowerCase('ru').match(/(?:[а-яё-]|\+(?=[аеёиоуыэюя]))+|[,.?!;:()—…]/gu) ?? [];
  const tokens = [['<bos>', 0]];
  let words = [];
  function flush() {
    for (const group of phoneticWords(words)) {
      const sounds = soundsInWord(group);
      if (!sounds.length) continue;
      if (tokens.at(-1)[0] !== '<bos>' && !punctuation.test(tokens.at(-1)[0])) tokens.push(['<sp>', 0]);
      tokens.push(...sounds);
    }
    words = [];
  }
  for (const part of parts) {
    if (!punctuation.test(part)) {
      words.push(part);
      continue;
    }
    flush();
    const previous = tokens.at(-1)[0];
    const mark = /^[()—]$/u.test(part) ? ',' : part === '…' ? '.' : part;
    if (previous === '<bos>') continue;
    if (!punctuation.test(previous)) tokens.push([mark, 0]);
    else if (/^[,;:]$/u.test(previous) && /^[.!?]$/u.test(mark)) tokens[tokens.length - 1] = [mark, 0];
  }
  flush();
  if (tokens.length === 1) return [];
  if (!/^[.!?]$/u.test(tokens.at(-1)[0])) {
    if (punctuation.test(tokens.at(-1)[0])) tokens.pop();
    tokens.push(['.', 0]);
  }
  return [...tokens, ['<eos>', 0]];
}
