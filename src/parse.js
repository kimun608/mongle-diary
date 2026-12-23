// Local parsing also grounds AI-proposed categories in the actual spoken words.
// Only normalize the matching copy. The saved words always remain editable.
const native = ['영', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두']
const digit = '영일이삼사오육칠팔구'
const numeral = String.raw`(?:\d{1,4}|${native.slice(1).reverse().join('|')}|[일이삼사오육칠팔구십백]{1,5})`

function number(value) {
  if (!value) return 0
  if (/^\d/.test(value)) return Number(value)
  if (native.includes(value)) return native.indexOf(value)
  if (!/^(?:[일이삼사오육칠팔구]?백)?(?:[일이삼사오육칠팔구]?십)?[일이삼사오육칠팔구]?$/.test(value)) return NaN
  let result = 0
  let ones = 0
  for (const character of value) {
    if (character === '백' || character === '십') {
      result += (ones || 1) * (character === '백' ? 100 : 10)
      ones = 0
    } else ones = digit.indexOf(character)
  }
  return result + ones
}

// Normalise only the matching copy. Some keyboards emit １２０ｍℓ, ㎖, ㏄ or
// mixed Korean/Arabic hundreds such as "백 20". Keep the dictated words intact.
const unit = '(?:ml|cc|(?:밀리|미리)(?:리터)?(?!그램|그람|미터|g)|엠엘|엠앨|씨씨|씨시|시씨)'
const mixedHundred = new RegExp('([일이삼사오육칠팔구]?)백(\\d{1,2})(?=' + unit + '|먹|마시|줬|$)', 'g')
const spokenClock = new RegExp('((?:오전|오후|아침|저녁|새벽|밤|낮)' + numeral + ')씨(?!씨|시)', 'g')
const compact = text => text.normalize('NFKC').toLowerCase().replace(/\s/g, '').replace(/[.!?。,、;:]+$/, '')
  .replace(mixedHundred, (_, h, n) => String(number(h + '백') + Number(n)))
  .replace(spokenClock, '$1시')
const volume = new RegExp('(?<![\\d.])(' + numeral + ')' + unit)
const bareFormula = new RegExp('분유(?:를|는)?(' + numeral + ')(?:정도)?(?:를|을)?(?:다|만|이나)?(?=마시|마셨|먹|줬|수유|완료|끝|$)')
const amountRange = new RegExp(numeral + '(?:' + unit + ')?(?:에서|부터|~|〜|[-–]|또는|아니고|말고)' + numeral)
const leftover = /남겼|남았|남기|남겨|남음/

function consumed(words) {
  if (leftover.test(words) || amountRange.test(words.replace(clockPattern, ' '))) return 0
  const amount = words.match(volume)
  // Never choose between two stated quantities, e.g. prepared vs consumed.
  if (amount) {
    const after = words.slice(amount.index + amount[0].length)
    if (volume.test(after) || /타서|탔|준비|타놨|타놓|타뒀|타두/.test(after)) return 0
    return number(amount[1]) || 0
  }
  const ml = number(words.match(bareFormula)?.[1])
  return ml >= 10 && ml <= 999 ? ml : 0
}
const clockPattern = new RegExp(
  '(?:(오전|오후|아침|점심|저녁|새벽|밤|낮)(?:에[는도]?)?)?(' + numeral + ')(?:시(?!간)(?:(' + numeral + ')분(?!유)|반)?|:(\\d{1,2}))',
  'g'
)
const lengthPattern = new RegExp(
  '(?:(' + numeral + '(?:\\.\\d+)?)시간(?:하고)?(반|(?:' + numeral + ')분(?!유))?|(' + numeral + ')분(?!유))'
)
const agoPattern = new RegExp('(?<![\\d.~〜–-])' + lengthPattern.source + '(?:정도)?전(?!후|까지)', 'g')
const rangePrefix = new RegExp(numeral + '(?:분|시간)?(?:에서|부터|또는|말고)$')
const durationRange = new RegExp('(?:한두|두세|서너|' + numeral + '(?:분|시간)?(?:에서|~|〜|[-–]|또는|말고)' + numeral + ')(?:시간|분)')

function lengthInMinutes([, hours, extra, minutes]) {
  const total = 60 * number(hours) + (extra === '반' ? 30 : number(minutes || extra?.slice(0, -1)))
  return total > 0 && total <= 1440 ? Math.round(total) : 0
}

// Relative phrases refer to the recording clock on the chosen day. A clock
// stated in the sentence always wins, even when a relative phrase follows.
function relativeClock(words, defaultTime) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(defaultTime) || /어제|어젯|한두시간|두세시간/.test(words)) return null
  const [ago, other] = words.matchAll(agoPattern)
  if (other || (!ago && !words.includes('방금'))) return null
  const offset = ago ? lengthInMinutes(ago) : 0
  if (ago && (!offset || rangePrefix.test(words.slice(0, ago.index)))) return null
  const [h, m] = defaultTime.split(':').map(Number)
  const time = h * 60 + m - offset
  return { start: (time + 1440) % 1440, yesterday: time < 0 }
}

const feedingKinds = [
  ['분유', /분유/],
  ['모유', /모유|(?<!아)직수(?!입)|유축|젖(?:을|먹|물|줘|줬)|젖꼭지물/],
  ['이유식', /이유식|미음|유아식/],
  ['간식', /간식|떡뻥/],
  ['식사', /식사|밥/],
]

// 맘마, 수유 and 젖병 alone do not specify which milk was given.
export function inferFeedKind(text) {
  const words = compact(text).split(/말고|아니라|대신/).at(-1)
  const matches = feedingKinds.filter(([, pattern]) => pattern.test(words))
  return matches.length === 1 ? matches[0][0] : undefined
}

const diaperWords = /기저[귀기]|대변|소변|배변|배뇨|변을(?:봤|보|누|쌌)|응[가아]|똥|오줌|쉬(?:했|하|를|가|쌌|싼|싸|봄|봤|야|누|눴)/
const washing = /목욕|씻[겨기겼고긴었어는자길으]|씻$|샤워|세수|물로닦/
const hand = /(?:손가락|손|주먹)(?:을|도|만|이|에)?(?:계속|쪽쪽|자꾸|열심히)*(?:빨[고아았기지며]|빠는|빤다|빨아요)/
const wakingLead = /(?:일어나|깨어나|눈[을]?떠)(?:가지고|갖고|서|고|더니|니까|자마자)|(?:깨서|깨고|깨가지고)/
const connection = /(?:하고|하고서|했으며|했고|고서|고|아서|어서|다가|면서|더니|는데|가지고|갖고|서|후에|다음에)$/
// Different details in a continuous observation are not separate counted events.
export function observationTitle(text) {
  const words = compact(text)
  const bath = washing.test(words) ? (/목욕/.test(words) ? '목욕' : '씻기') : ''
  return [bath,hand.test(words)?'손 빨기':''].filter(Boolean).join(' · ')
}

const sleepWords = /낮잠|밤잠|토막잠|쪽잠|수면|^잠(?!깐|시|옷)|잠$|잠[들든듦드은을이도자]|잠투정|잠깨|잠에[들빠]|잤|잔다|자는중|(?<!혼)자(?:고(?!싶)|서|다가|네요|는거)|재웠|재움|쿨쿨|코자|곯아떨어|눈을?붙[였이]|(?:^|아기[가도]?|아이[가도]?|지금|방금|잘|푹|바로|한숨|[분간에])자(?:요|네|다|기|는중|$)|[분간]잠|못자|안자/
const wakingWords = /깼|깸|깨[고서요어는지]|깨있|뒤척|잠꼬대|잠버릇|기상(?:했|하|완료|$)|일어(?:났|남|나서|나고)/
const feedWords = /수유|젖병|우유|맘마|먹[었고음임은였인]|마셨|마시고/
const preparedFeed = /타놨|타놓|타뒀|타두|탔|준비/
const playWords = /놀[았이아고다음]|장난감|딸랑이|산책|터미타임|배밀|기어|기기시작|뒤집|되집|앉[았아기]|걷[기고]|걸[었음]|섰어|일어섰|서기|옹알|엄마라|아빠라|말했|손뼉|박수|짝짜꿍|까꿍|눈을?맞|웃|미소|울[었음고]|보채|보챘|낯가|발차기|퍼즐|그림책|책을?읽|동화책|노래불|재롱|춤|잡았|따라했|반응|소리를?내/

function category(words) {
  if (diaperWords.test(words)) return 'diaper'
  if (sleepWords.test(words.replace(/^잠에서(?=깨|일어나)/,''))) return 'sleep'
  if (feedWords.test(words) || feedingKinds.some(([, pattern]) => pattern.test(words)) || volume.test(words)) return 'feed'
  if (playWords.test(words) || washing.test(words) || hand.test(words)) return 'play'
  if (wakingWords.test(words)) return 'sleep'
  return 'note'
}

// Phone dictation can omit punctuation and spaces between completed events.
// Require a recognisable next event so clauses like "먹고 싶어" stay together.
const nextClock = String.raw`(?:(?:오전|오후|저녁|아침|밤|새벽)\s*)?` + numeral + String.raw`\s*(?:시(?!\s*간)|[:：]\s*\d)`
const nextActivity = String.raw`(?:낮\s*잠|밤\s*잠|잠[이들든자]|잤|잔다|쿨쿨|기\s*저\s*[귀기]|응[아가]|소변|대변|옹알|뒤집|터미타임|산책|놀[아았])`
const nextLength = numeral + String.raw`\s*(?:시간|분(?!유))`
const transition = String.raw`(?:씻고|씻기고|씻겨주고|잤고|잤어|났고|줬고|셨고|였고|나서|었고|았고|했고|먹고|먹여서|먹이고|먹더니|먹은\s?(?:[뒤후]|다음)(?:에)?|마시고|갈고|주고|놀고|웃고|울고|하고|깨고|어서|어요|는데|했어|았어|었어|습니다|먹음|먹임|했음|잤다|먹었다|먹였다|줬다|했다|완료|(?:수유|직수|식사)\s?후)`
const resume = new RegExp(
  '(?<=' + transition + '|자고|먹었다가)\\s*(?=그리고|바로|지금|방금|' + nextClock + '|' + nextLength + '|' + nextActivity + '|분유|모유|수유|직수|이유식)' +
  '|(?<=ml|㎖|cc|㏄|미리|밀리|밀리리터|엠엘|씨씨)\\s*(?=' + nextActivity + '|' + nextClock + ')' +
  '|(?<=시간반|시간 반|분)\\s*(?=기\\s*저\\s*[귀기]|옹알|뒤집|터미타임|산책)' +
  '|(?<=분유\\s?\\d{2,3})\\s+(?=' + nextClock + ')', 'i'
)
const boundary = new RegExp(String.raw`[,，;]+|(?<=` + transition + String.raw`)\s+|(?<=자고)\s+(?!\s*싶)|\s+(?=그리고|그다음에)|(?<=ml|밀리)\s+(?=낮잠|밤잠|기저귀|옹알|뒤집)|(?<=시간|분)\s+(?=분유|수유|기저귀|옹알|뒤집)`, 'i')
const amountOnly = new RegExp('^' + numeral + unit + '(?:정도|쯤)?(?:야|요|였어|예요|이에요)?$')

function fragments(input) {
  // A comma or connective alone isn't a new record ("오후 2시에, 낮잠을 잤어").
  return input.split(/[?!。！？\n]+|\.(?!\d)/).flatMap(sentence => {
    const parts = []
    let pending = ''
    const segments = sentence.split(boundary).flatMap(part => part.split(resume)).map(s => s.trim()).filter(Boolean)
    for (const [index, next] of segments.entries()) {
      const before = compact(pending)
      const after = compact(next)
      // "일어나서 기저귀를 갈았어" has one event. A standalone wake-up
      // observation or the endpoint of an actual sleep still belongs to sleep.
      const onlyIntro = isWakeLead(before)
      const previous = onlyIntro ? 'note' : category(before)
      const following = category(after)
      // "먹고 9시 15분 기저귀" may have been split on both sides of the clock.
      if (following === 'note' && segments[index + 1] &&
          (after.search(clockPattern) === 0 || after.search(agoPattern) === 0 || next === '방금')) {
        segments[index + 1] = next + ' ' + segments[index + 1]
        continue
      }
      // Keep a wake-up attached to the preceding sleep, and don't double count
      // dictation pauses between an event name and its details ("분유, 120mL").
      const details = previous === following && (
        (previous === 'sleep' && wakingWords.test(after) && !sleepWords.test(after)) ||
        (previous === 'feed' && (leftover.test(after) || amountOnly.test(after) || preparedFeed.test(before))) ||
        (after.search(clockPattern) === -1 && (
          /(?:분유|모유|수유|직수|이유식|낮잠|밤잠|기저귀)[를을]?$/.test(before) ||
          (previous === 'diaper' && /기저[귀기]/.test(before) !== /기저[귀기]/.test(after))
        ))
      )
      if (!details && previous !== 'note' && following !== 'note') {
        parts.push(pending)
        pending = ''
      }
      pending = pending ? pending + ' ' + next : next
    }
    if (pending) parts.push(pending)
    return parts
  })
}

function parseClock(match, periodIfMissing) {
  const [label, explicitPeriod, hours, minutes, colonMinutes] = match
  const period = explicitPeriod || periodIfMissing
  let h = number(hours)
  const m = label.endsWith('반') ? 30 : number(minutes || colonMinutes)
  if (h === 24 && m === 0) h = 0
  if (!(h < 24 && m < 60)) return null
  if (h <= 12 && period) {
    h %= 12
    if (/오후|점심|저녁|낮/.test(period) || (period === '밤' && h >= 6)) h += 12
  }
  return h * 60 + m
}

function clocks(words, nap) {
  const normalized = words.replace(/자정/g, '00:00').replace(/정오/g, '12:00')
  const [first, last, third] = normalized.matchAll(clockPattern)
  if (!first) return { start: null }
  let period = ''
  if (/밤잠|어젯밤/.test(words) || /아침|새벽/.test(last?.[1])) period = '밤'
  else if (nap && number(first[2]) <= 5 && !first[4]) period = '오후'
  const start = parseClock(first, period)
  // With three times (e.g. bedtime, a night waking and morning) we can't tell
  // how long the child was awake. Only use an explicitly reported duration.
  if (start === null || !last || third || /깨어?있|뒤척/.test(words)) return { start }
  const between = normalized.slice(first.index + first[0].length, last.index)
  if (!/부터|에서|[~～–-]|자서|자고|잠들/.test(between) && !normalized.slice(last.index).includes('까지')) return { start }
  let end = parseClock(last)
  if (end === null || end === start) return { start }
  // "오후 두 시부터 네 시" and "밤 아홉 시부터 일곱 시" use the next matching hour.
  if (!last[1] && number(last[2]) <= 12 && end < start && end + 720 > start) end += 720
  return { start, elapsed: (end - start + 1440) % 1440 }
}

function duration(words) {
  // Strip clocks first so "두 시 삼십 분에 잠들었어" isn't counted as 30 minutes asleep.
  const clean = words.replace(clockPattern, ' ').replace(agoPattern, ' ').replace(/이시간(?=에|대|쯤)/g, ' ')
  if (durationRange.test(clean)) return 0
  const length = clean.match(lengthPattern)
  if (!length) return 0
  const after = clean.slice(length.index + length[0].length)
  if (/^(?:정도|넘게)?(?:후|뒤|만에|전|걸|마다|간격|있다가|지나|(?:동안|은|을)?(?:울|놀|먹|보채|칭얼|뒤척|깨어|깨있|깼|잠을?깼|잠투정))/.test(after)) return 0
  return lengthInMinutes(length)
}

function formatTime(start) {
  return [Math.floor(start / 60), start % 60].map(n => String(n).padStart(2, '0')).join(':')
}

// A planned, refused or failed action is an observation, not a positive count.
// Apply the same checks whether a category came from the device or from AI.
function notRecorded(type, words) {
  if (/내일|예정|계획/.test(words)) return true
  if (type === 'sleep') return /(?:못|(?<!동)안)[잤자잠잔]|(?:자|잠들)지[를도]?(?:않|못)|잠[을이]?(?:안|못)|잠들기까지|잠드는데|재우는데|잠이오지|재우려|재워야|재울까|자고싶|잘거야|실패/.test(words)
  if (type === 'feed') {
    if (/(?:못|(?<!동)안)(?:먹|마[시셨]|수유|줬)|(?:먹이?|마시|수유하|주)(?:지[를도]?|질)(?:않|못)|(?:수유|직수)를?(?:못|안)했|거부/.test(words)) return true
    if (/(?:엄마|아빠|저는|나는|내가)(?:가|는|도|만)?(?:아침|점심|저녁)?(?:밥|식사|간식)/.test(words) && !/먹였|먹이|먹임|먹여|줬/.test(words)) return true
    if (/약을?먹|투약|해열제|항생제|시럽|비타민|유산균/.test(words)) return true
    if (preparedFeed.test(words) || /유축(?:을|만)?(?:했|함|완료|끝|중|$)|줄까|먹[일을]까|먹[여어]야|먹고싶|먹이려고|주려고|(?:먹일|먹을|수유할|줄)(?:거|게|건|시간)/.test(words)) return !/먹었|먹였|마셨|줬|먹음|먹임/.test(words)
  }
  if (type === 'diaper') return /(?:못|(?<!동)안)(?:갈|봤|봐|했|쌌|바꿨)|(?:갈|보|하|싸|바꾸)지(?:않|못)|갈아?야|갈려고|갈아주려고|교체하려|사야/.test(words)
  if (type === 'play') return /(?:목욕|샤워|세수)(?:을|를)?(?:안|못|시킬예정|시키려고|하려고|해야)|(?:못|(?<!동)안)(?:씻|놀|웃|뒤집|걸었|기어)|(?:놀|웃|뒤집|걷)지(?:않|못)/.test(words)
  return false
}

const kinds = new Set(['feed', 'sleep', 'diaper', 'play', 'note'])
export function parseFragment(text, defaultTime = '12:00', suggestedType) {
  const words = compact(text)
  const local = category(words)
  // A model label alone must never introduce a diaper change. Recognize
  // ordinary care and hand sucking even if a model calls them sleep or milk.
  const activity = local === 'play' && (washing.test(words) || hand.test(words))
  const unsupported = suggestedType === 'diaper' && !diaperWords.test(words)
  const suggested = !kinds.has(suggestedType) || unsupported || activity || isWakeLead(words) ? local : suggestedType
  const type = notRecorded(suggested, words) ? 'note' : suggested
  const wakingOnly = wakingWords.test(words) && !sleepWords.test(words)
  const explicitNap = /낮잠|낮에|토막잠|쪽잠/.test(words)
  const { start: clock, elapsed } = clocks(words, explicitNap)
  const relative = clock === null ? relativeClock(words, defaultTime) : null
  const start = relative?.start ?? clock
  const minutes = type === 'sleep' && !wakingOnly ? elapsed ?? duration(words) : 0
  const time = start === null ? defaultTime : formatTime(start)
  const [h, m] = time.split(':').map(Number)
  const at = h * 60 + m
  const daytime = at >= 8 * 60 && at + minutes <= 18 * 60
  const nap = type === 'sleep' && (explicitNap || (daytime && !/밤잠|어젯밤/.test(words)))
  const ml = type === 'feed' ? consumed(words) : 0
  const overnight = type === 'sleep' && ((start !== null && start + minutes >= 1440) || /오늘아침|오늘새벽/.test(words))
  const dateOffset = (relative?.yesterday || /어제|어젯/.test(words)) && !overnight ? -1 : 0
  const entry = { type, time, text, minutes, ml, nap, dateOffset }
  const feedKind = type === 'feed' && inferFeedKind(words)
  if (feedKind) entry.feedKind = feedKind
  return entry
}

function isWakeLead(words) {
  return wakingLead.test(words) && !sleepWords.test(words.replace(/^잠에서(?=깨|일어나)/,'')) && !diaperWords.test(words) &&
    !feedWords.test(words) && !feedingKinds.some(([,pattern])=>pattern.test(words)) && !volume.test(words) && !playWords.test(words) && !washing.test(words) && !hand.test(words) &&
    !lengthPattern.test(words) && words.search(clockPattern) === -1
}

function sharesObservation(previous, next) {
  const left = compact(previous.text), right = compact(next.text)
  if (previous.dateOffset !== next.dateOffset || right.search(clockPattern) !== -1 ||
      right.search(agoPattern) !== -1 || /^(?:그리고)?(?:다시|나중에|한참뒤|그다음날|그후에|또한번|따로|오전|오후|아침|저녁|어제)/.test(right)) return false
  if (previous.time!==next.time && /^(?:그리고)?(?:지금|방금|이제)/.test(right)) return false
  if (isWakeLead(left)) return true
  if (previous.type !== 'play' || next.type !== 'play') return false
  return connection.test(left) || (washing.test(left) && (washing.test(right) || hand.test(right))) ||
    (hand.test(left) && hand.test(right))
}

// Only combine adjacent descriptions from the same utterance, never two
// measurements or independent events just because the clock is the same.
export function groupObservations(rows, source) {
  const result = []
  let cursor = 0
  for (const row of rows) {
    const prev = result.at(-1)
    const index = source.indexOf(row.text, cursor)
    if (prev && sharesObservation(prev, row)) {
      const gap = index >= cursor ? source.slice(cursor, index) : ' '
      const text = prev.text + (/^[\s,.?!，。！？]*$/.test(gap)?gap:' ') + row.text
      const primary = isWakeLead(compact(prev.text)) ? row : prev
      result[result.length - 1] = {...primary, text}
    } else result.push(row)
    if (index !== -1) cursor = index + row.text.length
  }
  return result
}

export function parseDiary(input, defaultTime = '12:00') {
  if (typeof input !== 'string') return []
  return groupObservations(fragments(input).map(text => parseFragment(text, defaultTime)), input)
}
