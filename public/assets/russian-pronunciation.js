const vowels = 'аеёиоуыэюя';
const markedWord = /(?:[а-яё]|\+(?=[аеёиоуыэюя]))+/giu;
const explicitStress = /([аеёиоуыэюя])\u0301/giu;
const names = new Map(`
+анна +аня +аннушка антон+ина алекс+андр алекс+андра с+аша алекс+ей л+ёша л+ёха
ал+иса ал+ёна ал+ена ал+ёнушка ал+ина алин+очка ам+алия ам+ина анж+ела андр+ей андр+юша
ант+он арт+ём арт+ем арт+емий арт+ур арс+ений с+еня арк+адий ар+ина
богд+ан бор+ис валент+ина вал+ерия л+ера вал+ерий варв+ара в+аря
вас+илий в+ася васил+иса в+ера верон+ика в+ика викт+ория в+иктор вит+алий
влад+имир вол+одя владисл+ав вл+ад вс+еволод вячесл+ав гл+еб ге+оргий григ+орий
д+аня дани+ил дан+ила дар+ина д+арья д+аша дем+ид ден+ис дм+итрий д+има
евг+ений евг+ения ж+еня ег+ор екатер+ина к+атя ел+ена л+ена елизав+ета л+иза
ив+ан в+аня иль+я ил+юша ир+ина +ира кар+ина кир+илл к+ира
констант+ин к+остя кс+ения кс+юша л+ев леон+ид л+ёня л+идия л+ида ли+ана л+илия
люб+овь л+юба людм+ила л+юда макс+им м+арк мар+ия м+аша маргар+ита р+ита мар+ина
матв+ей миха+ил м+иша мил+ана мил+ена миросл+ав миросл+ава над+ежда н+адя
наст+асья н+астя анастас+ия нат+алья нат+аша ник+ита никол+ай к+оля н+ина
окс+ана ол+ег +ольга +оля п+авел п+аша п+ётр п+етр п+етя
пол+ина ром+ан р+ома роди+он русл+ан светл+ана св+ета сем+ён сем+ен с+ёма
серг+ей сер+ёжа с+офья соф+ия с+оня с+онечка ст+ёпа степ+ан стеф+ания
та+исия т+ая там+ара тать+яна т+аня тим+ур тимоф+ей т+иша т+ихон уль+яна
ф+ёдор ф+едор ф+едя фл+ора фа+ина +юрий +юра +юлия +юля +яна яросл+ав яросл+ава
`.trim().split(/\s+/u).map((word) => [word.replace('+', ''), word]));

const common = new Map(`
здр+авствуй здр+авствуйте мор+оз мор+оза св+язи п+исьма письм+о прочит+ал наш+ёл наш+ел
жел+ание жел+ании зап+омнил +ёлки +ёлке зим+а зим+ой сн+ежный сн+ежную снеговик+а
н+овый н+овом н+овым н+овых г+одом г+оду р+ядом добр+а р+адости р+адостных вес+ёлых вес+ёлые
в+ечер разбир+ал т+оже п+оводов поч+аще собир+айся теб+е жел+аю сн+ежных найд+ётся вр+емя
люб+имых хорош+о сме+яться мечт+ать з+иму случ+ится чуд+есное ск+орой встр+ечи
серь+ёзно вм+есте встр+етиться собр+аться удив+иться улыб+аться ул+ыбок сч+астья
откр+ытий пол+учишь сб+удется получ+ить поб+ольше хор+оших хор+ошего т+ёплых т+еплых
рисов+ания флом+астеров коньк+и велосип+ед самок+ат игр+ушку под+арок
снегок+ат констр+уктор футб+ол мяч+а м+яч снегок+ата к+ошку щенк+а кот+ёнка соб+аку хомячк+а хомяк+а к+уклу раскр+аску с+еверное си+яние
рем+ёсла наб+ор наб+ора самол+ёт вертол+ёт
планш+ет телеф+он бин+окль зооп+арк вод+ить кат+аться
р+обота пл+юшевого пл+юшевую медвеж+онка игров+ой л+его кн+игу мор+оженое
майнкр+афт робл+окс робл+окса плейст+ейшен нинт+ендо б+арби п+азл п+азлы
пр+аздник пр+аздником наступ+ающим сб+удутся под+ольше разреш+и
`.trim().split(/\s+/u).map((word) => [word.replace('+', ''), word]));

for (const words of [common, names]) {
  for (const [spelling, marked] of words) {
    if (spelling.includes('ё')) words.set(spelling.replaceAll('ё', 'е'), marked);
  }
}

const brands = { lego: 'лего', minecraft: 'майнкрафт', roblox: 'роблокс', playstation: 'плейстейшен', nintendo: 'нинтендо', barbie: 'барби' };
const digits = ['ноль', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
const small = [...digits, 'десять', 'одиннадцать', 'двенадцать', 'тринадцать', 'четырнадцать', 'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать'];
const tens = ['', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят', 'шестьдесят', 'семьдесят', 'восемьдесят', 'девяносто'];
const hundreds = ['', 'сто', 'двести', 'триста', 'четыреста', 'пятьсот', 'шестьсот', 'семьсот', 'восемьсот', 'девятьсот'];
const thousands = ['', 'одна тысяча', 'две тысячи', 'три тысячи', 'четыре тысячи', 'пять тысяч', 'шесть тысяч', 'семь тысяч', 'восемь тысяч', 'девять тысяч'];
const genitiveSmall = ['нуля', 'одного', 'двух', 'трёх', 'четырёх', 'пяти', 'шести', 'семи', 'восьми', 'девяти', 'десяти', 'одиннадцати', 'двенадцати', 'тринадцати', 'четырнадцати', 'пятнадцати', 'шестнадцати', 'семнадцати', 'восемнадцати', 'девятнадцати'];
const genitiveTens = ['', '', 'двадцати', 'тридцати', 'сорока', 'пятидесяти', 'шестидесяти', 'семидесяти', 'восьмидесяти', 'девяноста'];

function spokenNumber(text) {
  if (text.length > 4 || (text.length > 1 && text.startsWith('0'))) return Array.from(text, (digit) => digits[Number(digit)]).join(' ');
  const value = Number(text);
  if (value < 20) return small[value];
  const remainder = value % 100;
  const tail = remainder < 20 ? (remainder ? small[remainder] : '') : [tens[Math.floor(remainder / 10)], remainder % 10 ? digits[remainder % 10] : ''].filter(Boolean).join(' ');
  return [thousands[Math.floor(value / 1000)], hundreds[Math.floor(value / 100) % 10], tail].filter(Boolean).join(' ');
}

function inflectNumber(text) {
  const value = Number(text);
  if (value >= 100 || (text.length > 1 && text.startsWith('0'))) return spokenNumber(text);
  if (value < 20) return genitiveSmall[value];
  const unit = value % 10;
  return [genitiveTens[Math.floor(value / 10)], unit ? genitiveSmall[unit] : ''].filter(Boolean).join(' ');
}

export function spokenText(text) {
  return text.replace(explicitStress, '+$1')
    .replace(/\b[A-Za-z]+\b/g, (word) => brands[word.toLowerCase()] ?? word)
    .replace(/\b3[dD]\b/g, 'три дэ')
    .replace(/(?<![\p{L}\p{N}])((?:из|до|без|около|вместо|после|от)\s+)(\d+)(?![\p{L}\p{N}])/giu,
      (_, before, number) => before + inflectNumber(number))
    .replace(/\d+/g, spokenNumber)
    .replace(/[«»”“"„]/g, '')
    .replace(/[‐–—]/g, ', ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function preserveCase(source, marked) {
  let index = 0;
  return Array.from(marked, (char) => {
    if (char === '+') return char;
    const original = source[index++];
    return original === original?.toUpperCase() ? char.toUpperCase() : char;
  }).join('');
}

function contextStress(word, source, at) {
  const before = source.slice(0, at).toLowerCase();
  const after = source.slice(at + word.length).toLowerCase();
  const near = before.slice(-30) + ' ' + after.slice(0, 30);
  if (word === 'замок' || word === 'замка') {
    const lock = /(?:врезн|дверн|навесн|кодов|велосипедн)\S*\s*$/u.test(before) ||
      /^\s+(?:для|на|от)\s+(?:двер|багаж|велосипед|шкаф)/u.test(after) || /^\s+с\s+(?:ключ|код)/u.test(after);
    return word === 'замок' ? (lock ? 'зам+ок' : 'з+амок') : (lock ? 'замк+а' : 'з+амка');
  }
  if (word === 'письма' && /(?:дождаться|жду|ждёт|ждём|без|из|от|копию)\s*$/u.test(before)) return 'письм+а';
  if (word === 'связи' && /(?:^|[^\p{L}])в\s+$/u.test(before) && /^\s+с(?:\s|$)/u.test(after)) return 'связ+и';
  if (word === 'дорог' && /(?:кто тебе|кто вам)\s*$/u.test(before)) return 'д+орог';
  if (word === 'духи') return /добр|лесн|злы|привиден|волшебн|сказочн/u.test(near) ? 'д+ухи' : 'дух+и';
  if (word === 'мука') return /пережив|страдан|тяжк|настоящая/u.test(near) ? 'м+ука' : 'мук+а';
  if (word === 'белки') return /яйц|питани|коктейл|спортивн/u.test(near) ? 'белк+и' : 'б+елки';
  if (word === 'атлас') return /ткан|шит|лент|плать/u.test(near) ? 'атл+ас' : '+атлас';
  if (word === 'кружки') return /занят|школ|секци|запис|посе[щт]/u.test(near) ? 'кружк+и' : 'кр+ужки';
  return '';
}

const alphabet = ["[pad]", "[unk]", "[bos]", "[eos]", "'", "-", ".", "?", "\x60", "c", "e", "\u0301", ..."абвгдежзийклмнопрстуфхцчшщъыьэюяё"];
const vocabulary = new Map(alphabet.map((char, index) => [char, BigInt(index)]));

async function loadStressDictionary() {
  const response = await fetch(new URL('../speech/ru-stress.txt.gz', import.meta.url), { signal: AbortSignal.timeout(15000) });
  if (!response.ok || !response.body) throw new Error('Russian stress dictionary unavailable');
  const unpacked = response.body.pipeThrough(new DecompressionStream('gzip'));
  const text = await new Response(unpacked).text();
  return new Set(text.trim().split(/\r?\n/u));
}

function dictionaryStress(word, dictionary) {
  let spoken = '';
  for (const [index, letter] of Array.from(word).entries()) {
    if (!vowels.includes(letter)) continue;
    const before = word.slice(0, index) + '+';
    const after = word.slice(index + 1);
    const standard = before + letter + after;
    const withYo = letter === 'е' ? before + 'ё' + after : '';
    const match = dictionary.has(standard) ? standard : dictionary.has(withYo) ? withYo : '';
    if (!match) continue;
    if (spoken) return '';
    spoken = match;
  }
  return spoken;
}

async function makeAccentModel({ InferenceSession, Tensor }) {
  const response = await fetch(new URL('../speech/ru-accent.onnx', import.meta.url), { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error('Russian stress model unavailable');
  const bytes = await response.arrayBuffer();
  const session = await InferenceSession.create(bytes, { executionProviders: ['wasm'] });
  const cache = new Map();
  return async (word) => {
    if (cache.has(word)) return cache.get(word);
    const ids = BigInt64Array.from([2n, ...Array.from(word, (letter) => vocabulary.get(letter) ?? 1n), 3n]);
    const shape = [1, ids.length];
    const feeds = {
      input_ids: new Tensor('int64', ids, shape),
      attention_mask: new Tensor('int64', new BigInt64Array(ids.length).fill(1n), shape),
      token_type_ids: new Tensor('int64', new BigInt64Array(ids.length), shape),
    };
    const result = await session.run(Object.fromEntries(session.inputNames.map((name) => [name, feeds[name]])));
    const logits = Object.values(result)[0].data;

    let stress = -1;
    let confidence = 0.55;
    for (let i = 0; i < word.length; i++) {
      if (!vowels.includes(word[i])) continue;
      const offset = (i + 1) * 3;
      const largest = Math.max(logits[offset], logits[offset + 1], logits[offset + 2]);
      const primary = Math.exp(logits[offset + 1] - largest);
      const probability = primary / (Math.exp(logits[offset] - largest) + primary + Math.exp(logits[offset + 2] - largest));
      if (probability >= confidence) {
        confidence = probability;
        stress = i;
      }
    }
    const annotated = stress === -1 ? word : word.slice(0, stress) + '+' + word.slice(stress);
    if (cache.size >= 640) cache.delete(cache.keys().next().value);
    cache.set(word, annotated);
    return annotated;
  };
}

export async function makeRussianPronunciation(runtime) {
  const [inferStress, dictionary] = await Promise.all([
    makeAccentModel(runtime).catch((error) => {
      console.warn('Russian stress model:', error);
      return async (word) => word;
    }),
    loadStressDictionary().catch((error) => {
      console.warn('Russian stress dictionary:', error);
      return new Set();
    }),
  ]);
  return async (text) => {
    const raw = spokenText(text);
    const introductionEnd = /^здравствуй,/iu.test(raw) ? raw.indexOf('!') : -1;
    const parts = [];
    let end = 0;
    for (const match of raw.matchAll(markedWord)) {
      const [word] = match;
      const lower = word.toLocaleLowerCase('ru');
      let annotated = lower;
      if (!lower.includes('+') && lower.length <= 45) {
        annotated = contextStress(lower, raw, match.index) ||
          ((word[0] !== lower[0] || match.index < introductionEnd) && names.get(lower)) ||
          common.get(lower) ||
          (lower.includes('ё') ? lower.replace('ё', '+ё') : '');
        if (!annotated) {
          annotated = Array.from(lower).filter((char) => vowels.includes(char)).length > 1
            ? dictionaryStress(lower, dictionary) || await inferStress(lower).catch(() => lower)
            : lower;
        }
      }
      parts.push(raw.slice(end, match.index), preserveCase(word.replace(/\+/g, ''), annotated));
      end = match.index + word.length;
    }
    parts.push(raw.slice(end));
    const marked = parts.join('');
    return { marked, plain: marked.replace(/\+(?=[аеёиоуыэюя])/giu, '') };
  };
}
