/*
 * spending.js — what the money went on, month by month, and which of it is a
 * subscription.
 *
 * Input is the transactions read off linked accounts and pasted card
 * statements: { date, desc, cents, card }, a purchase positive and a payment or
 * refund negative, as a card statement prints them. One from a linked account
 * also carries `group`, the feed's own category, and `sure`, meaning it has
 * already been judged to be spending (lib/linked-spending.js). Everything here is worked out in the browser from that and
 * from three small sets of choices kept on the server: a category for a
 * merchant, and whether a subscription is tracked, kept or removed.
 *
 * What counts as spending:
 *   - A payment to the card (and a payment the bank sent back) is not spending:
 *     the purchases it paid for already counted.
 *   - A refund is spending in reverse, in the category of what was returned.
 *   - Fees and interest are spending. They are money gone.
 *
 * Pure functions, no storage, no DOM.
 */

export const CATEGORIES = [
  { id: 'dining', name: 'Dining & bars' },
  { id: 'groceries', name: 'Groceries' },
  { id: 'coffee', name: 'Coffee & snacks' },
  { id: 'convenience', name: 'Convenience stores' },
  { id: 'gas', name: 'Gas' },
  { id: 'transit', name: 'Rides, transit & parking' },
  { id: 'travel', name: 'Travel' },
  { id: 'subscriptions', name: 'Subscriptions' },
  { id: 'shopping', name: 'Shopping' },
  { id: 'fitness', name: 'Fitness & races' },
  { id: 'fun', name: 'Events & fun' },
  { id: 'personal', name: 'Health & personal' },
  { id: 'home', name: 'Car & home' },
  { id: 'rent', name: 'Rent & loans' },
  { id: 'fees', name: 'Fees & interest' },
  { id: 'other', name: 'Other' }
];

export const CATEGORY_NAME = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.name]));
export const PAYMENT = 'payment';

const PAYMENT_RE = /AUTOMATIC PAYMENT|AUTOPAY|PAYMENT\s*-?\s*THANK|PAYMENT RECEIVED|MOBILE PYMT|ONLINE PYMT|ONLINE PAYMENT|RETURNED ACH|RETURNED PAYMENT|PAYMENT REVERSAL|CARD PAYMENT/i;

/*
 * Known subscriptions. `days` is how often each one bills, used when it has
 * only been seen once (an annual plan) and to judge whether a charge is late.
 */
const SUBSCRIPTIONS = [
  [/NETFLIX/, 'Netflix', 30],
  [/SPOTIFY/, 'Spotify', 30],
  [/HULU/, 'Hulu', 30],
  [/DISNEY ?PLUS|DISNEYPLUS/, 'Disney+', 30],
  [/\bHBO ?MAX\b|\bMAX\.COM/, 'Max', 30],
  [/PARAMOUNT/, 'Paramount+', 30],
  [/PEACOCK/, 'Peacock', 30],
  [/YOUTUBE ?PREMIUM|GOOGLE \*YOUTUBE|YOUTUBE ?TV/, 'YouTube', 30],
  [/GOOGLE ?\*? ?GOOGLE ?\*? ?ONE|GOOGLE\s?\*ONE/, 'Google One', 30],
  [/GOOGLE ?\*? ?CLOUD/, 'Google Cloud', 30],
  [/VERCEL DOMAINS/, 'Vercel domains', 365],
  [/VERCEL/, 'Vercel', 30],
  [/GITHUB/, 'GitHub', 30],
  [/OPENAI|CHATGPT/, 'ChatGPT', 30],
  [/ANTHROPIC|CLAUDE\.AI/, 'Claude', 30],
  [/APPLE\.COM\/BILL|APPLE\.COM BILL/, 'Apple', 30],
  [/NYTIMES|NEW YORK TIMES|NYT /, 'New York Times', 28],
  [/WSJ|WALL STREET JOURNAL/, 'Wall Street Journal', 30],
  [/STRAVA/, 'Strava', 365],
  [/LINKEDIN/, 'LinkedIn', 30],
  [/MONARCH MONEY/, 'Monarch Money', 365],
  [/SMARTYPLUS/, 'SmartyPlus', 30],
  [/LINELEAP/, 'LineLeap', 30],
  [/DASHPASS/, 'DoorDash DashPass', 30],
  [/UBER ?ONE/, 'Uber One', 30],
  [/AMAZON PRIME|PRIME VIDEO|AMZN PRIME/, 'Amazon Prime', 30],
  [/AUDIBLE/, 'Audible', 30],
  [/KINDLE UNLTD|KINDLE UNLIMITED/, 'Kindle Unlimited', 30],
  [/PELOTON/, 'Peloton', 30],
  [/DROPBOX/, 'Dropbox', 30],
  [/NOTION/, 'Notion', 30],
  [/ADOBE/, 'Adobe', 30],
  [/MICROSOFT ?365|MSFT ?\*/, 'Microsoft', 30],
  [/DUOLINGO/, 'Duolingo', 365],
  [/PATREON/, 'Patreon', 30],
  [/SUBSTACK/, 'Substack', 30],
  [/SIRIUS/, 'SiriusXM', 30],
  [/XBOX/, 'Xbox', 30],
  [/PLAYSTATION|SONY ?NETWORK/, 'PlayStation', 30],
  [/NINTENDO/, 'Nintendo', 365],
  [/CRUNCHYROLL/, 'Crunchyroll', 30],
  [/SIMPLEFIN/, 'SimpleFIN', 30]
];

/* Everything else, first match wins. Written against real statement lines. */
const RULES = [
  ['fees', /ANNUAL MEMBERSHIP FEE|PAST DUE FEE|LATE FEE|TRANSACTION FEE|FOREIGN TRANSACTION|INTEREST CHARGE|CASH ADVANCE FEE|BALANCE TRANSFER FEE/],
  ['travel', /CHASE TRAVEL|EXPEDIA|BOOKING\.C|HOTEL AT BOOKING|HOTELS?\b|AIRBNB|VRBO|MARRIOTT|HILTON|HYATT|AMERICAN AIR|UNITED AIR|DELTA AIR|SOUTHWEST|JETBLUE|SPIRIT AIR|FRONTIER|ALASKA AIR|OMIO|GETYOURGUIDE|AIRALO|AMTRAK|FLIXBUS|GREYHOUND|NATL PARK/],
  ['transit', /LYFT|UBER \*TRIP|UBER TRIP|UBER\s+\*?\s*TRIP|MTA\*|SEPTA|NJ TRANSIT|PATH TAPP|PRESTO|WIENER LINIEN|OEBB|BOLT\.EU|UPE EXPRESS|TRANSIT|TRANSPORTATION|EZ ?PASS|E-ZPASS|PARKING|GARAGE |CURBPASS|PARKMOBILE|PMUSA|SPOTHERO|PTC |TOLL/],
  ['coffee', /\bTEA\b|DUNKIN|STARBUCKS|TIM HORTONS|AURORA CAFFE|CAFE 210|COFFEE|ESPRESSO|AMK BOEING|ARAMARK|VENDING|365 MARKET|CANTEEN|BAGEL|MCLANAHAN/],
  ['convenience', /WAWA|RUTTER|SHEETZ|7-ELEVEN|7 ELEVEN|BYRNE DAIRY|STEWART'?S SHOP|SENECA ONE STOP|KWIK|CUMBERLAND FARMS|MINI ?T? ?MART|E SMOKE|FAMILY DOLLAR|DOLLAR GENERAL|CVS|WALGREENS/],
  ['gas', /\bGAS\b|SUNOCO|SHELL OIL|EXXON|MOBIL|MARATHON|PETRO-CANADA|ESSO|CITGO|PILOT_|LOVE'?S TRAVEL|SPEEDWAY|\bBP\b|GULF OIL|VALERO|KARCO|MIRABITO|ONVO/],
  ['groceries', /GIANT|WEGMANS|SHOPRITE|TRADER JOE|WHOLEFDS|WHOLE FOODS|ACME|ALDI|LIDL|SAFEWAY|KROGER|PUBLIX|WILD FORK|WAL-MART|WALMART|WM SUPERCENTER|TARGET|COSTCO|SAM'?S CLUB|BJ'?S WHOLESALE|INSTACART|FRESH ?GROCER|MARTINS/],
  ['fitness', /ATHLETIC CLUB|FITNESS|\bGYM\b|PLANET FIT|IRONMAN|WTC EVENTS|RUNSIGNUP|FLEET FEET|RUNNING|BICYCLE|CYCLES|GARMIN|REI\b|RACE ROSTER|ACTIVE\.COM/],
  ['fun', /MANN CENTER|TICKETMASTER|FANTIX|LIVE ?NATION|STUBHUB|SEATGEEK|AXS|GOLF|BOWLING|BOWLERO|CINEMA|THEATER|THEATRE|AMC |REGAL|MUSEUM|ALBERTINA|SCHOENBRUNN|\bZOO\b|AQUARIUM|HAUNTED|ARCADE|GAMES AND|KALSHI|DRAFTKINGS|FANDUEL/],
  ['personal', /PHARMACY|GREAT CLIPS|BARBER|SALON|HAARSTUDIO|DENTAL|MEDICAL|DOCTOR|CLINIC|OPTICAL|SUPERCUTS/],
  ['home', /AUTOMOTIVE|AUTO |GLASS DOCTOR|REPAIR|\bTIRES?\b|JIFFY|MIDAS|HOME DEPOT|LOWE'?S|IKEA|U-HAUL|HABITAT FOR HUMAN|STORAGE|HARDWARE|ACE HDWE|RENTSPREE|COMCAST|XFINITY|VERIZON|T-MOBILE|AT&T|PECO|PGW|ELECTRIC|WATER DEPT/],
  ['dining', /DOORDASH|UBER \*EATS|UBER EATS|GRUBHUB|CAVIAR|SEAMLESS|TST\*|TST \*|SQ \*|RESTAU|PIZZA|ITALIAN|COOKERY|BEVERAGE|PIZZERIA|SUSHI|BISTRO|GRILL|TAVERN|\bPUB\b|BREWING|BREWERY|DISTILLERY|TAPROOM|BEER GARDEN|BAR & |\bBAR\b|BARSTOOL|BARCADE|CHIPOTLE|MCDONALD|WENDY|BURGER|CHICK-FIL|TACO|GYRO|DINER|KITCHEN|CANTINA|TAQUERIA|NOODLE|RAMEN|THAI|SCHNITZEL|WINE AND SPIRITS|LIQUOR|FINE WINE|FOOD TRUCK|GREY LADY|CAVANAUGH|MAGERKS|DRINKER|FERGIES|PHYRST|FOUNDING FATHERS|TRADESMANS|MORGANS PIER|CHEZ |LSU |SPO\*|FCM HOSPITALITY|PHLB |SL-/],
  ['shopping', /AMAZON|AMZN|ADIDAS|NIKE|VIVOBAREFOOT|FREEBIRD|RUTSU|BOEINGSTORE|MICHAELS|PSU GIFT|GIFT|T\.J\. ?MAXX|TJ MAXX|MARSHALLS|ROOTS |UNIQLO|ZARA|H&M|BEST BUY|APPLE STORE|ADAFRUIT|MOUSER|ROBOTSHOP|ITEAD|DIGIKEY|ETSY|EBAY|RECORDS|BOOKS|PUZZLE|STANDARD GOODS|PET/],
  // Nothing above matched and it was bought abroad: file it with the trip.
  ['travel', /\b(CZE|AUT|POL|DEU|FRA|GBR|ITA|ESP|NLD|PRT|GRC|IRL|CHE|BEL|DNK|SWE|NOR|HUN|HRV|ISL|JPN|MEX)\s*$|\b(PRAHA|PRAGUE|WIEN|VIENNA|WARSZAWA|WARSAW|ZAKOPANE|KRAKOW|BERLIN|PARIS|LONDON|ROME|MADRID|AMSTERDAM)\b/]
];

/* The feed's own categories, for a line none of the rules above know. First prefix wins. */
const GROUPS = [
  ['FOOD_AND_DRINK_GROCERIES', 'groceries'],
  ['FOOD_AND_DRINK_COFFEE', 'coffee'],
  ['FOOD_AND_DRINK_VENDING', 'coffee'],
  ['FOOD_AND_DRINK', 'dining'],
  ['TRANSPORTATION_GAS', 'gas'],
  ['TRANSPORTATION', 'transit'],
  ['TRAVEL', 'travel'],
  ['ENTERTAINMENT', 'fun'],
  ['GENERAL_MERCHANDISE_CONVENIENCE', 'convenience'],
  ['GENERAL_MERCHANDISE', 'shopping'],
  ['PERSONAL_CARE_GYMS', 'fitness'],
  ['PERSONAL_CARE', 'personal'],
  ['MEDICAL', 'personal'],
  ['HOME_IMPROVEMENT', 'home'],
  ['GENERAL_SERVICES_AUTOMOTIVE', 'home'],
  ['RENT_AND_UTILITIES_RENT', 'rent'],
  ['RENT_AND_UTILITIES', 'home'],
  ['LOAN_PAYMENTS', 'rent'],
  ['LOAN_DISBURSEMENTS', 'rent'],
  ['BANK_FEES', 'fees']
];

function fromGroup(group) {
  for (const [prefix, cat] of GROUPS) if (String(group || '').startsWith(prefix)) return cat;
  return 'other';
}

/* -------------------------------------------------------------- Merchants */

function knownSub(desc) {
  const u = String(desc || '').toUpperCase();
  for (const [re, name, days] of SUBSCRIPTIONS) if (re.test(u)) return { name: name, days: days };
  return null;
}

/**
 * A short name that stays the same across a merchant's charges:
 * "TST*LADDER 15 Philadelphia PA" -> "ladder", "GIANT 6062 YARDLEY PA" ->
 * "giant", "NETFLIX.COM 408-5403700 CA" -> "netflix". It is what a category
 * choice and a subscription are filed under.
 */
export function merchantKey(desc) {
  const known = knownSub(desc);
  if (known) return known.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  let s = String(desc || '').toUpperCase();
  // Payment processors' prefixes: "SQ *", "TST* ", "SP ", "DD *", "PAYPAL *".
  s = s.replace(/^(?:[A-Z]{2,7}\s?\*\s?|SP\s+)/, '');
  s = s.split('*')[0];
  s = s.replace(/\.(COM|NET|ORG|CO|IO|EU)\b/g, ' ').replace(/#\s*\d+/g, ' ');
  const words = [];
  for (const w of s.split(/[^A-Z0-9&']+/)) {
    if (!w) continue;
    if (/\d/.test(w)) {
      if (words.length) break; // a store number or a phone number: the name is over
      continue; // a number before the name ("273 KINGS CROSSING")
    }
    if (words.length && (PLACE_CODES.has(w) || SUFFIXES.has(w))) break;
    if (words.some((x) => w !== x && w.endsWith(x) && w.length - x.length <= 3)) continue; // "FREEBIRD MYFREEBIRD": the domain repeating the name
    words.push(w.replace(/'/g, ''));
    if (words.length === 3) break;
  }
  return words.join('-').toLowerCase() || 'unknown';
}

// Where a description runs into its location, or a company form, the name has ended.
const PLACE_CODES = new Set(
  'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC ON QC BC AB CZE AUT POL DEU FRA GBR ITA ESP NLD CAN MEX'.split(' ')
);
const SUFFIXES = new Set(['INC', 'LLC', 'LTD', 'CORP', 'CORPORATION', 'CO', 'GMBH', 'KG', 'SP']);

function titleCase(s) {
  return s.replace(/\w\S*/g, (w) => (w.length <= 2 && w !== 'of' ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()));
}

/** A readable name for a merchant. */
export function merchantName(desc) {
  const known = knownSub(desc);
  if (known) return known.name;
  return titleCase(merchantKey(desc).replace(/-/g, ' '));
}

export function isPayment(desc) {
  return PAYMENT_RE.test(String(desc || ''));
}

/** The category a line falls in, before any choice made by hand. */
export function autoCategory(desc) {
  if (isPayment(desc)) return PAYMENT;
  if (knownSub(desc)) return 'subscriptions';
  const u = String(desc || '').toUpperCase();
  for (const [cat, re] of RULES) if (re.test(u)) return cat;
  return 'other';
}

/** Is this line a payment to a card rather than spending? One from a linked account has been judged already. */
const settles = (tx) => !tx.sure && isPayment(tx.desc);

/** The category with the owner's choices applied: `rules` maps merchant key to category id. */
export function categoryOf(tx, rules) {
  if (settles(tx)) return PAYMENT;
  const chosen = rules && rules[merchantKey(tx.desc)];
  if (chosen && CATEGORY_NAME[chosen]) return chosen;
  // Rent and loans are told by the feed better than by any wording.
  if (fromGroup(tx.group) === 'rent') return 'rent';
  const auto = autoCategory(tx.desc);
  return auto === 'other' || auto === PAYMENT ? fromGroup(tx.group) : auto;
}

/* ------------------------------------------------------------------- Days */

const DAY = 86400000;
const dayNumber = (iso) => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY);
const isoOf = (n) => new Date(n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => dayNumber(b) - dayNumber(a);

function monthEnd(month) {
  const [y, m] = month.split('-').map(Number);
  return isoOf(dayNumber(month + '-01') + new Date(Date.UTC(y, m, 0)).getUTCDate() - 1);
}

function nextMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? y + 1 + '-01' : y + '-' + String(m + 1).padStart(2, '0');
}

/* --------------------------------------------------------------- Monthly */

/**
 * Spending per calendar month, every month from the first to the last with
 * none skipped: [{ month, total, byCat: { id: cents }, count, partial }].
 *
 * `coverage` is { from, through }: the stretch every card has statements for.
 * A month not wholly inside it is `partial`, so the chart does not present
 * half a month as a cheap one.
 */
export function monthly(txs, rules, coverage) {
  const by = new Map();
  for (const t of txs) {
    const cat = categoryOf(t, rules);
    if (cat === PAYMENT) continue;
    const month = t.date.slice(0, 7);
    if (!by.has(month)) by.set(month, { month: month, total: 0, byCat: {}, count: 0 });
    const m = by.get(month);
    m.total += t.cents;
    m.byCat[cat] = (m.byCat[cat] || 0) + t.cents;
    m.count += 1;
  }
  if (!by.size) return [];
  const keys = [...by.keys()].sort();
  const out = [];
  for (let month = keys[0]; month <= keys[keys.length - 1]; month = nextMonth(month)) {
    const m = by.get(month) || { month: month, total: 0, byCat: {}, count: 0 };
    m.partial = Boolean(coverage) && (month + '-01' < coverage.from || monthEnd(month) > coverage.through);
    out.push(m);
  }
  return out;
}

/**
 * The stretch of days every card has statements for: the latest of the cards'
 * first days to the earliest of their last. `imports` is [{ card, from, through }].
 */
export function coverageOf(imports) {
  const cards = new Map();
  for (const i of imports || []) {
    const c = cards.get(i.card) || { from: i.from, through: i.through };
    if (i.from < c.from) c.from = i.from;
    if (i.through > c.through) c.through = i.through;
    cards.set(i.card, c);
  }
  if (!cards.size) return null;
  const list = [...cards.values()];
  return {
    from: list.map((c) => c.from).sort().pop(),
    through: list.map((c) => c.through).sort()[0]
  };
}

/** Category totals over a set of months, largest first: [{ id, name, cents }]. */
export function byCategory(months) {
  const sums = {};
  for (const m of months) for (const [id, c] of Object.entries(m.byCat)) sums[id] = (sums[id] || 0) + c;
  return Object.entries(sums)
    .filter(([, c]) => c !== 0)
    .map(([id, cents]) => ({ id: id, name: CATEGORY_NAME[id] || id, cents: cents }))
    .sort((a, b) => b.cents - a.cents);
}

/* ---------------------------------------------------------- Subscriptions */

const LAPSE_MIN_DAYS = 92; // three months with no charge and a subscription is taken to be cancelled
const LATE_GRACE_DAYS = 7;

function median(list) {
  const s = list.slice().sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

function cadenceName(days) {
  if (days >= 330) return 'yearly';
  if (days >= 80 && days <= 100) return 'quarterly';
  if (days >= 25 && days <= 35) return 'monthly';
  if (days >= 12 && days <= 16) return 'every two weeks';
  if (days >= 6 && days <= 8) return 'weekly';
  return 'every ' + days + ' days';
}

/** Charges at a steady price, the run a subscription bills: the commonest price, give or take 3%. */
function steadyRun(charges) {
  let best = [];
  for (const c of charges) {
    const run = charges.filter((o) => Math.abs(o.cents - c.cents) <= Math.max(50, c.cents * 0.03));
    if (run.length > best.length) best = run;
  }
  return best;
}

/**
 * Find subscriptions among the transactions.
 *
 *   txs    [{ date, desc, cents }]
 *   prefs  { [key]: { state: 'hide' | 'keep' | 'track', at } }
 *            hide   removed by hand; comes back if it is charged again after `at`
 *            keep   stays listed even after three quiet months
 *            track  a merchant marked as a subscription by hand
 *   asOf   the day "now" means: the end of the newest statement, so a gap in
 *          pasting does not make everything look cancelled
 *
 * A merchant is a subscription if it is a known one, if it was marked by
 * hand, or if it has charged the same price at least three times at a steady
 * interval. Each comes back as
 *   { key, name, days, cadence, amount, monthly, first, last, next, since,
 *     count, charges, status, why, hidden }
 * where status is 'active', 'late' (the next charge is overdue) or 'lapsed'
 * (nothing for three months, or a cycle and a month for a yearly plan).
 */
export function subscriptions(txs, prefs, asOf) {
  prefs = prefs || {};
  const groups = new Map();
  for (const t of txs) {
    if (t.cents <= 0 || settles(t)) continue;
    const key = merchantKey(t.desc);
    if (!groups.has(key)) groups.set(key, { key: key, name: merchantName(t.desc), known: knownSub(t.desc), owed: false, charges: [] });
    if (fromGroup(t.group) === 'rent') groups.get(key).owed = true;
    groups.get(key).charges.push({ date: t.date, cents: t.cents });
  }

  const out = [];
  for (const g of groups.values()) {
    const pref = prefs[g.key] || null;
    const charges = g.charges.sort((a, b) => (a.date < b.date ? -1 : 1));
    let run = charges;
    let days = null;
    let why;

    if (g.known) {
      why = 'known';
      days = g.known.days;
    } else if (pref && pref.state === 'track') {
      why = 'marked';
    } else if (g.owed) {
      continue; // rent and loan payments are steady too, but nobody cancels them from a list
    } else {
      run = steadyRun(charges);
      if (run.length < 3) continue;
      const gaps = run.slice(1).map((c, i) => daysBetween(run[i].date, c.date));
      const gap = median(gaps);
      // Steady: a recognisable cycle, and no gap far off it (two coffees a month at the same price is not a plan).
      if (gap < 6 || gaps.some((x) => Math.abs(x - gap) > Math.max(5, gap * 0.25))) continue;
      days = gap;
      why = 'pattern';
    }

    if (run.length >= 2) {
      const gap = median(run.slice(1).map((c, i) => daysBetween(run[i].date, c.date)));
      // A known service keeps its usual cycle (a plan change or a late card does not make
      // Netflix fortnightly) unless it is plainly on a yearly plan.
      if (why === 'known') days = gap >= 300 ? gap : days;
      else if (gap >= 6) days = gap;
    }
    if (!days) days = 30;

    const last = charges[charges.length - 1];
    const since = daysBetween(last.date, asOf);
    const lapseAfter = Math.max(LAPSE_MIN_DAYS, days + 30);
    let status = 'active';
    if (since > lapseAfter) status = 'lapsed';
    else if (since > days + LATE_GRACE_DAYS) status = 'late';

    let hidden = false;
    if (pref && pref.state === 'hide') hidden = !(pref.at && last.date > pref.at); // charged again since: show it again
    if (pref && pref.state === 'keep' && status === 'lapsed') status = 'late';

    const amount = run[run.length - 1].cents;
    out.push({
      key: g.key,
      name: g.name,
      days: days,
      cadence: cadenceName(days),
      amount: amount,
      // A monthly plan costs its price a month; anything else is spread over an average month.
      monthly: days >= 26 && days <= 35 ? amount : Math.round((amount * 30.44) / days),
      first: charges[0].date,
      last: last.date,
      next: isoOf(dayNumber(last.date) + days),
      since: since,
      count: charges.length,
      total: charges.reduce((s, c) => s + c.cents, 0),
      charges: charges,
      status: status,
      why: why,
      hidden: hidden,
      returned: Boolean(pref && pref.state === 'hide' && !hidden)
    });
  }
  return out.sort((a, b) => b.monthly - a.monthly || (a.name < b.name ? -1 : 1));
}
