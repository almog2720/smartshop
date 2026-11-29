require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3001;
const SERPAPI_KEY = process.env.SERPAPI_KEY || '';
const SERPER_API_KEY = process.env.SERPER_API_KEY || '';

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// דרגה 1: רשתות וחנויות גדולות, מוכרות ובטוחות בישראל
const MAJOR_SAFE_ISRAELI_STORES = [
  'ksp', 'ivory', 'אייבורי', 'bug', 'באג', 'zap', 'זאפ', 'azrieli', 'עזריאלי',
  'shufersal', 'שופרסל', 'super-pharm', 'סופר-פארם', 'סופר פארם', 'be פארם',
  'terminal x', 'terminalx', 'מחסני חשמל', 'payngo', 'א.ל.מ', 'alm',
  'שקם אלקטריק', 'טרקלין חשמל', 'אבי סופר', 'עולם הקולנוע', 'lastprice', 'לאסטפרייס',
  'olsale', 'אולסייל', 'wallashops', 'וואלה שופס', 'htzone', 'הייטקזון',
  'tms', 'plonter', 'פלונטר', 'wellcom', 'startpc', 'zigzag', 'idigital', 'istore',
  'dynamica', 'דינמיקה', 'gomobile', 'bestmobile', 'בסט מובייל', 'mdk', 'erlich', 'ארליך',
  'partner', 'פרטנר', 'pelephone', 'פלאפון', 'cellcom', 'סלקום', 'hot mobile', 'הוט מובייל',
  'rami levy', 'רמי לוי', 'yochananof', 'יוחננוף', 'victory', 'ויקטורי', 'קרפור',
  'homecenter', 'הום סנטר', 'ace', 'אייס', 'ikea', 'איקאה', 'factory54', 'פקטורי 54',
  'castro', 'קסטרו', 'renuar', 'רנואר', 'fox', 'פוקס', 'megasport', 'מגה ספורט',
  'decathlon', 'דקטלון', 'lametayel', 'למטייל', 'rikushet', 'ריקושט',
  'steimatzky', 'סטימצקי', 'booknet', 'צומת ספרים', 'shilav', 'שילב', 'toysrus', 'טויס אר אס',
  'kravitz', 'קרביץ', 'officedepot', 'אופיס דיפו', 'enosh', 'אנוש', 'vgs', 'ניופאן', 'שריג'
];

// מילות אביזרים/שוברים/תיקונים — מסוננות רק כשהמשתמש לא חיפש אותן בעצמו
const ACCESSORY_MODIFIERS = [
  'כיסוי', 'מגן', 'מדבקה', 'נרתיק', 'כבל', 'מעמד', 'מטען', 'תיק ל', 'עטיפה', 'סיליקון',
  'שלט', 'בקר', 'משחק', 'סוללה', 'רצועה', 'אוזניות', 'מיקרופון', 'קירור', 'מאוורר',
  'הגה', 'דוושות', 'תיקון', 'השכרה', 'מעבדה', 'אביזרים',
  'case', 'cover', 'skin', 'sticker', 'cable', 'stand', 'charger', 'dock', 'mount',
  'controller', 'dualsense', 'protector', 'tempered glass', 'bag for', 'headset',
  'cooling', 'fan', 'battery', 'steering wheel', 'silicone', 'repair',
  'gift card', 'כרטיס מתנה', 'שובר', 'קוד דיגיטלי', 'game pass', 'xbox live', 'psn'
];

const OUT_OF_STOCK_KEYWORDS = [
  'אזל המלאי', 'אזל מהמלאי', 'לא במלאי', 'חסר במלאי', 'אין במלאי',
  'out of stock', 'sold out', 'currently unavailable', 'unavailable'
];

function isMajorSafeIsraeliStore(storeName, url) {
  const hay = `${storeName || ''} ${url || ''}`.toLowerCase();
  return MAJOR_SAFE_ISRAELI_STORES.some(k => hay.includes(k));
}

function isIsraeliStore(storeName, url) {
  const hay = `${storeName || ''} ${url || ''}`.toLowerCase();
  if (hay.includes('amazon') || hay.includes('aliexpress')) return false;
  if (hay.includes('.co.il') || hay.includes('.org.il')) return true;
  if (/[\u0590-\u05FF]/.test(storeName || '')) return true;
  return isMajorSafeIsraeliStore(storeName, url);
}

function getForeignBrand(storeName, url) {
  const hay = `${storeName || ''} ${url || ''}`.toLowerCase();
  if (hay.includes('amazon')) return 'Amazon';
  if (hay.includes('aliexpress')) return 'AliExpress';
  return null;
}

function checkOutOfStock(...texts) {
  const hay = texts.filter(Boolean).join(' ').toLowerCase();
  return OUT_OF_STOCK_KEYWORDS.some(k => hay.includes(k));
}

// התאמה גמישה למילים ארוכות בלבד (כדי לתפוס שגיאות כתיב כמו seires -> series)
function editDistance1(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || a.length < 4 || b.length < 4) return false;
  let diffs = 0;
  if (a.length === b.length) {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diffs++;
    return diffs <= 2;
  }
  const [shorter, longer] = a.length < b.length ? [a, b] : [b, a];
  let i = 0, j = 0;
  while (i < shorter.length && j < longer.length) {
    if (shorter[i] !== longer[j]) {
      if (++diffs > 1) return false;
      j++;
    } else {
      i++; j++;
    }
  }
  return true;
}

// בדיקת התאמה מדויקת ברמת מילה שלמה (מונע מ-"x" להתאים ל-"xbox" או "15" ל-"150")
const SYNONYM_GROUPS = [
  ['גיימינג', 'gaming', 'gamer', 'גיימר', 'משחקים'],
  ['מחשב', 'מחשבים', 'pc', 'desktop', 'נייח'],
  ['נייד', 'לפטופ', 'laptop', 'notebook', 'ultrabook'],
  ['טלפון', 'סלולרי', 'סמארטפון', 'phone', 'smartphone'],
  ['אוזניות', 'headphones', 'headset', 'earbuds'],
  ['מסך', 'מוניטור', 'monitor', 'display'],
  ['טלוויזיה', 'tv', 'smart'],
  ['שואב', 'שואבים', 'vacuum'],
  ['מקרר', 'מקררים', 'refrigerator', 'fridge'],
  ['מפצל', 'מפצלים', 'splitter', 'hub', 'switch'],
  ['מתאם', 'מתאמים', 'adapter', 'dongle'],
  ['מכונת', 'מכונה', 'machine', 'maker'],
  ['מזון', 'אוכל', 'food'],
  ['כלבים', 'כלב', 'dog'],
  ['חתולים', 'חתול', 'cat'],
  ['כיסא', 'כסא', 'כיסאות', 'chair'],
  ['שולחן', 'שולחנות', 'desk', 'table'],
  ['נעלי', 'נעל', 'נעליים', 'shoes'],
  ['בושם', 'בשמים', 'perfume', 'eau'],
  ['שעון', 'שעונים', 'watch', 'smartwatch']
];

function getSynonyms(word) {
  for (const grp of SYNONYM_GROUPS) {
    if (grp.some(g => word === g || word.endsWith(g))) return grp;
  }
  return null;
}

function stripHebrewPrefix(word) {
  if (/^[\u0590-\u05FF]{4,}$/.test(word) && /^[הלבומשכ]/.test(word)) {
    return word.slice(1);
  }
  return word;
}

function getTitleTokenScore(title, query) {
  const stopWords = new Set(['של', 'עם', 'ל', 'את', 'על', 'או', 'the', 'for', 'with', 'and', 'in', 'a']);
  const qTokens = (query || '')
    .toLowerCase()
    .split(/[\s\-_/.,()]+/)
    .filter(w => w.length >= 1 && !stopWords.has(w));
  if (!qTokens.length) return { ratio: 1, headMatched: true, allMatched: true };

  const tWords = (title || '')
    .toLowerCase()
    .split(/[\s\-_/.,()|"']+/)
    .filter(Boolean);

  let matchedCount = 0;
  let headMatched = false;

  qTokens.forEach((qt, idx) => {
    let tokenMatched = false;
    const syns = getSynonyms(qt);
    if (syns) {
      tokenMatched = tWords.some(tw => {
        const twBase = stripHebrewPrefix(tw);
        return syns.some(sy => tw === sy || twBase === sy || twBase.startsWith(sy));
      });
    } else if (/^\d{3,}$/.test(qt)) {
      tokenMatched = tWords.some(tw => tw === qt || tw.endsWith(qt));
    } else if (qt.length <= 3 || /^\d+$/.test(qt)) {
      tokenMatched = tWords.some(tw => tw === qt);
    } else if (/^[\u0590-\u05FF]+$/.test(qt)) {
      const qtBase = stripHebrewPrefix(qt);
      tokenMatched = tWords.some(tw => {
        const twBase = stripHebrewPrefix(tw);
        return tw === qt || twBase === qtBase || (qtBase.length >= 4 && twBase.startsWith(qtBase.slice(0, qtBase.length - 1)));
      });
    } else {
      tokenMatched = tWords.some(tw => tw === qt || tw.startsWith(qt) || editDistance1(qt, tw));
    }

    if (tokenMatched) {
      matchedCount++;
      if (idx === 0) headMatched = true;
    }
  });

  return {
    ratio: matchedCount / qTokens.length,
    headMatched,
    allMatched: matchedCount === qTokens.length
  };
}

function titleMatchesAllTokens(title, query) {
  const { ratio, headMatched, allMatched } = getTitleTokenScore(title, query);
  // דרוש התאמה מלאה של כל המילים (או לפחות 70% + המילה הראשונה שהיא סוג המוצר בחיפושים של 3+ מילים)
  if (allMatched) return true;
  const wordCount = (query || '').trim().split(/\s+/).length;
  if (wordCount >= 3 && ratio >= 0.7 && headMatched) return true;
  return false;
}

function isAccessoryWhenNotAsked(title, query) {
  const t = (title || '').toLowerCase();
  const q = (query || '').toLowerCase();
  const userAsked = ACCESSORY_MODIFIERS.some(k => q.includes(k));
  if (userAsked) return false;

  // אם המילה מופיעה בתחילת הכותרת או כאביזר למוצר
  return ACCESSORY_MODIFIERS.some(k => {
    const idx = t.indexOf(k);
    if (idx === -1) return false;
    // ודא שזו מילה ולא חלק ממילה אחרת
    const beforeOk = idx === 0 || /[\s\-/|,]/.test(t[idx - 1]);
    return beforeOk;
  });
}

function detectProductDomain(query) {
  const q = (query || '').toLowerCase();
  if (/מפצל|מתאם|כבל|מטען|סוללה|hdmi|usb|hub|splitter|adapter|cable|charger/i.test(q)) return 'cable_adapter';
  if (/מחשב|לפטופ|נייד|laptop|macbook|pc|גיימינג|כרטיס מסך|מעבד/i.test(q)) return 'computer';
  if (/מסך|טלוויזיה|monitor|tv|oled|qled/i.test(q)) return 'screen';
  if (/אייפון|iphone|גלקסי|galaxy|טלפון|סלולר|שיאומי|xiaomi|ipad|טאבלט|playstation|ps5|xbox|switch/i.test(q)) return 'mobile_console';
  if (/בושם|קרם|סרום|שמפו|פנים|הגנה|שמן|קפה|שוקולד|חלב|מזון|שתייה|פרפיום/i.test(q)) return 'liquid_food';
  if (/מקרר|מכונת כביסה|מייבש|תנור|מיקרוגל|נינג|ninja|שואב|dyson|roborock|מזגן|קומקום/i.test(q)) return 'appliance';
  if (/נעלי|נעל|חולצה|מכנס|ג׳ינס|ג'ינס|מעיל|שמלה|תיק|nike|adidas|hoka/i.test(q)) return 'fashion';
  return 'general';
}

function extractSpecs(title, snippet, delivery, query = '') {
  const text = `${title || ''} ${snippet || ''} ${delivery || ''}`;
  const specs = [];
  const specMap = {};
  const lower = text.toLowerCase();
  const domain = detectProductDomain(query);

  if (domain === 'computer') {
    const ramMatch = text.match(/\b(8|16|24|32|64|128)\s*GB\s*(?:RAM|DDR[45]|זיכרון)?\b/i);
    if (ramMatch) {
      const val = `${ramMatch[1]}GB RAM`;
      specMap.ram = val;
      specs.push({ label: val, type: 'spec' });
    }
    const gpuMatch = text.match(/\b(RTX\s*\d{4}(?:\s*Ti|\s*Super)?|GTX\s*\d{4}|RX\s*\d{4}(?:\s*XT)?|Arc\s*A\d{3}|Intel\s*Iris\s*Xe|Radeon\s*Graphics)\b/i);
    if (gpuMatch) {
      const gpuVal = gpuMatch[1].replace(/\s+/g, '').replace(/^(RTX|GTX|RX)(\d{4})(.*)$/i, '$1 $2 $3').replace(/\s+/g, ' ').trim().toUpperCase();
      specMap.gpu = gpuVal;
      specs.push({ label: gpuVal, type: 'spec' });
    }
    const cpuMatch = text.match(/\b(?:Intel\s*(?:Core\s*)?)?(i[3579])(?:-\d{4,5}[A-Z]*)?\b|\b(Ultra\s*[579])\b|\b(?:AMD\s*)?(?:Ryzen|R)\s*([3579])\b|\b(Apple\s*M[1-4]|M[1-4](?:\s*Pro|\s*Max)?)\b/i);
    if (cpuMatch) {
      let cpuVal = '';
      if (cpuMatch[1]) cpuVal = `Intel ${cpuMatch[1].toLowerCase()}`;
      else if (cpuMatch[2]) cpuVal = `Intel ${cpuMatch[2].replace(/\s+/g, ' ')}`;
      else if (cpuMatch[3]) cpuVal = `Ryzen ${cpuMatch[3]}`;
      else if (cpuMatch[4]) cpuVal = cpuMatch[4].replace(/\s+/g, ' ').trim();
      if (cpuVal) {
        specMap.cpu = cpuVal;
        specs.push({ label: cpuVal, type: 'spec' });
      }
    }
  }

  if (domain === 'computer' || domain === 'mobile_console') {
    const storageMatches = text.match(/\b(1|2|4)\s*(?:TB|טרה)\b|\b(64|128|256|512)\s*(?:GB|ג['׳]?יגה|ג״ב)\b/gi);
    if (storageMatches) {
      const unique = [...new Set(storageMatches.map(m => m.replace(/\s+/g, '').toUpperCase().replace('טרה', 'TB').replace('ג׳יגה', 'GB').replace('ג״ב', 'GB').replace("ג'יגה", 'GB')))];
      const picked = unique.find(u => !specMap.ram || !specMap.ram.startsWith(u)) || unique[0];
      if (picked) {
        specMap.storage = picked;
        specs.push({ label: `אחסון ${picked}`, type: 'storage' });
      }
    }
  }

  if (domain === 'screen' || domain === 'computer') {
    const screenMatch = text.match(/\b(13|14|15\.6|15|16|17|24|27|32|34|40|42|43|48|49|50|55|58|65|70|75|77|83|85|98)\s*(?:"|''|אינץ['׳]?|אינצ['׳]?|inch)\b/i)
      || text.match(/(?:OLED|QLED|QE|UE|QN|UN|KD|XR|LT)(24|27|32|40|42|43|48|50|55|58|65|70|75|77|83|85|98)/i);
    if (screenMatch) {
      specMap.screen = `${screenMatch[1]}"`;
      specs.push({ label: `מסך ${screenMatch[1]}"`, type: 'spec' });
    }
    const panelMatch = text.match(/\b(QD-OLED|Neo\s*QLED|Mini[\s-]*LED|NanoCell|OLED|QLED|IPS|VA|4K|8K|UHD|LED)\b/i);
    if (panelMatch) {
      const pVal = panelMatch[1].replace(/\s+/g, ' ').toUpperCase();
      specMap.panel = pVal;
      specs.push({ label: pVal, type: 'spec' });
    }
  }

  // זיהוי מותג אוניברסלי
  const brandMatch = text.match(/\b(Apple|Samsung|LG|Sony|Hisense|TCL|Philips|Xiaomi|Haier|Bosch|Beko|Sharp|Lenovo|ASUS|MSI|HP|Dell|Acer|Gigabyte|Dyson|Roborock|Shark|Dreame|Ninja|Nike|Adidas|Hoka|OnePlus|Google|Nintendo|PlayStation|Xbox|Corsair|Razer|Logitech|Tefal|Kenwood|DeLonghi|Midea|Electra|Tadiran)\b/i);
  if (brandMatch) {
    const bVal = brandMatch[1];
    specMap.brand = bVal.charAt(0).toUpperCase() + bVal.slice(1).toLowerCase();
  }

  if (domain === 'cable_adapter') {
    const portsMatch = text.match(/\b(2|3|4|5|6|7|8|10|12)\s*(?:יציאות|כניסות|פורט|ports?)\b/i);
    if (portsMatch) {
      specMap.ports = `${portsMatch[1]} יציאות`;
      specs.push({ label: `${portsMatch[1]} יציאות`, type: 'spec' });
    }
    const resMatch = text.match(/\b(4K|8K|1080P|60Hz|120Hz|144Hz)\b/i);
    if (resMatch) {
      specMap.resolution = resMatch[1].toUpperCase();
      specs.push({ label: resMatch[1].toUpperCase(), type: 'storage' });
    }
    const wattMatch = text.match(/\b(20|30|45|65|100|140)\s*W\b/i);
    if (wattMatch) {
      specMap.power = `${wattMatch[1]}W`;
      specs.push({ label: `${wattMatch[1]}W`, type: 'spec' });
    }
  }

  if (domain === 'appliance') {
    const capMatch = text.match(/\b(\d{1,3}(?:\.\d)?)\s*(?:ליטר|ק״ג|ק"ג|קילו|L|KG)\b/i);
    if (capMatch) {
      specMap.capacity = capMatch[0].trim();
      specs.push({ label: capMatch[0].trim(), type: 'storage' });
    }
    const wattMatch = text.match(/\b(\d{3,4})\s*(?:W|וואט)\b/i);
    if (wattMatch) {
      specMap.power = `${wattMatch[1]}W`;
      specs.push({ label: `${wattMatch[1]}W`, type: 'spec' });
    }
  }

  if (domain === 'liquid_food') {
    const volMatch = text.match(/\b(\d{2,4})\s*(?:מ"ל|מ״ל|מל|ml|גרם|ג'|g|ליטר|ק"ג|ק״ג)\b/i);
    if (volMatch) {
      specMap.volume = volMatch[0].trim();
      specs.push({ label: volMatch[0].trim(), type: 'storage' });
    }
  }

  if (domain === 'fashion') {
    if (/גברים|men/i.test(lower)) { specMap.gender = 'גברים'; specs.push({ label: 'גברים', type: 'spec' }); }
    else if (/נשים|women/i.test(lower)) { specMap.gender = 'נשים'; specs.push({ label: 'נשים', type: 'spec' }); }
    else if (/ילדים|נוער|kids/i.test(lower)) { specMap.gender = 'ילדים'; specs.push({ label: 'ילדים', type: 'spec' }); }
  }

  if (/מחודש|תצוגה|עודפים|יד שנייה|refurbished|renewed|used|open box/i.test(lower)) {
    specMap.condition = 'מחודש / תצוגה';
    specs.push({ label: 'מחודש / תצוגה', type: 'warning' });
  } else {
    specMap.condition = 'חדש';
  }

  if (/יבואן רשמי|אחריות יבואן רשמי|רשמי/i.test(text)) {
    specMap.importer = 'יבואן רשמי';
    specs.push({ label: 'יבואן רשמי', type: 'official' });
  } else if (/יבוא מקביל|יבואן מקביל/i.test(text)) {
    specMap.importer = 'יבוא מקביל';
    specs.push({ label: 'יבוא מקביל', type: 'parallel' });
  }

  if (domain === 'mobile_console') {
    if (/pro max/i.test(lower)) { specMap.edition = 'Pro Max'; specs.push({ label: 'Pro Max', type: 'spec' }); }
    else if (/\bultra\b/i.test(lower)) { specMap.edition = 'Ultra'; specs.push({ label: 'Ultra', type: 'spec' }); }
    else if (/\bpro\b/i.test(lower)) { specMap.edition = 'Pro'; specs.push({ label: 'Pro', type: 'spec' }); }
    else if (/\bslim\b/i.test(lower)) { specMap.edition = 'Slim'; specs.push({ label: 'Slim', type: 'spec' }); }
    else if (/\bplus\b/i.test(lower)) { specMap.edition = 'Plus'; specs.push({ label: 'Plus', type: 'spec' }); }

    if (/digital edition|דיגיטלית|ללא כונן/i.test(lower)) {
      specMap.edition = specMap.edition || 'גרסה דיגיטלית';
      specs.push({ label: 'גרסה דיגיטלית', type: 'spec' });
    } else if (/עם כונן|blu-?ray|disc/i.test(lower)) {
      specMap.edition = specMap.edition || 'כולל כונן דיסקים';
      specs.push({ label: 'כולל כונן דיסקים', type: 'spec' });
    }
  }

  return { specs, specMap };
}

function parsePrice(raw) {
  if (typeof raw === 'number') return Math.round(raw);
  if (!raw) return 0;
  const cleaned = String(raw).replace(/,/g, '').replace(/[^\d.]/g, '');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? Math.round(num) : 0;
}

function extractShekelPriceFromText(text) {
  if (!text) return 0;
  const m1 = text.match(/(?:₪|ILS)\s*([\d,]{2,7}(?:\.\d{1,2})?)/i);
  if (m1) return parsePrice(m1[1]);
  const m2 = text.match(/([\d,]{2,7}(?:\.\d{1,2})?)\s*(?:₪|ש"ח|ש״ח|שקל|ILS)/i);
  if (m2) return parsePrice(m2[1]);
  return 0;
}

async function fetchSerperShopping(q) {
  const res = await fetch('https://google.serper.dev/shopping', {
    method: 'POST',
    headers: {
      'X-API-KEY': SERPER_API_KEY,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ q, gl: 'il', hl: 'iw', num: 100 })
  });
  const data = await res.json();
  if (!res.ok || data.message) {
    throw new Error(data.message || `Serper HTTP ${res.status}`);
  }
  return (data.shopping || []).map(item => ({
    title: item.title,
    source: item.source,
    link: item.link,
    price: item.price,
    rating: item.rating,
    reviews: item.ratingCount,
    delivery: item.delivery
  }));
}

async function fetchSerpApi(params) {
  const url = new URL('https://serpapi.com/search.json');
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      url.searchParams.set(k, String(v));
    }
  }
  url.searchParams.set('api_key', SERPAPI_KEY);
  const response = await fetch(url.toString());
  const data = await response.json();
  if (!response.ok || data.error) {
    throw new Error(data.error || `SerpApi HTTP ${response.status}`);
  }
  return data;
}

function filterPriceOutliers(offers) {
  if (offers.length < 5) return offers;
  const sorted = [...offers].map(o => o.price).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length * 0.50)];
  if (median >= 800) {
    const filtered = offers.filter(o => o.price >= median * 0.15);
    return filtered.length >= 2 ? filtered : offers;
  }
  return offers;
}

function mapShoppingItems(items, query) {
  return (items || [])
    .map((item, idx) => {
      const price = item.extracted_price ? Math.round(item.extracted_price) : parsePrice(item.price);
      if (!price || price <= 0) return null;
      const store = item.source || 'חנות אונליין';
      const title = item.title || query;
      const url = item.link || item.product_link || '';
      if (!url) return null;
      try {
        const u = new URL(url);
        if (!u.pathname || u.pathname === '/') return null;
      } catch (e) { return null; }

      const isIL = isIsraeliStore(store, url);
      const foreignBrand = getForeignBrand(store, url);
      if (!isIL && !foreignBrand) return null;

      // סינון מדויק: כל מילות החיפוש חייבות להופיע כמילים שלמות, ולא כאביזר נלווה
      if (!titleMatchesAllTokens(title, query)) return null;
      if (isAccessoryWhenNotAsked(title, query)) return null;

      const isMajor = isMajorSafeIsraeliStore(store, url) || foreignBrand === 'Amazon';
      const outOfStock = checkOutOfStock(title, item.snippet, item.delivery, item.availability, item.tag);
      const { specs, specMap } = extractSpecs(title, item.snippet, item.delivery, query);

      return {
        id: `offer-${idx}-${Date.now()}`,
        store: foreignBrand || store,
        title,
        snippet: item.snippet || '',
        specs,
        specMap,
        price,
        shipping: 0,
        shippingNote: item.delivery || '',
        days: isIL ? 2 : 7,
        rating: item.rating || (isMajor ? 4.7 : 4.2),
        reviews: item.reviews || (isMajor ? 150 : 15),
        warranty: isIL ? 12 : 6,
        official: isMajor,
        isIsraeli: isIL,
        isMajorStore: isMajor,
        foreignBrand,
        outOfStock,
        url
      };
    })
    .filter(Boolean);
}

// השלמה אוטומטית חיה לכל מילה בעברית ובאנגלית (חינמי וללא הגבלה)
app.get('/api/suggest', async (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) return res.json({ suggestions: [] });
  try {
    const url = `https://suggestqueries.google.com/complete/search?client=firefox&hl=iw&gl=il&q=${encodeURIComponent(q)}`;
    const r = await fetch(url);
    const data = await r.json();
    const suggestions = Array.isArray(data) && Array.isArray(data[1]) ? data[1].slice(0, 8) : [];
    res.json({ suggestions });
  } catch (e) {
    res.json({ suggestions: [] });
  }
});

app.get('/api/health', (req, res) => {
  const activeProvider = SERPER_API_KEY ? 'Serper.dev (2,500 חיפושים חינם)' : (SERPAPI_KEY ? 'SerpApi' : null);
  res.json({
    ok: true,
    liveMode: Boolean(activeProvider),
    provider: activeProvider,
    message: activeProvider
      ? `השרת מחובר ל-${activeProvider} ומוכן לחיפוש מחירים חי בישראל`
      : 'השרת פועל במצב הדגמה (חסר SERPER_API_KEY או SERPAPI_KEY)'
  });
});

const searchCache = new Map();
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

app.get('/api/search', async (req, res) => {
  const query = (req.query.q || '').trim();
  if (!query) {
    return res.status(400).json({ error: 'נא לספק מילת חיפוש בפרמטר q' });
  }

  const cacheKey = query.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && (Date.now() - cached.ts < CACHE_TTL_MS)) {
    return res.json(cached.payload);
  }

  if (!SERPER_API_KEY && !SERPAPI_KEY) {
    return res.status(503).json({
      error: 'לא הוגדר SERPER_API_KEY או SERPAPI_KEY בשרת'
    });
  }

  try {
    const hasModelNumber = /\d{2,}/.test(query) || /\b(pro|max|ultra|plus|mini|slim|oled|rtx|gtx|rx|m[1-4])\b/i.test(query);
    const qLower = query.toLowerCase();

    // הרחבת קטגוריות כלליות לכל הגדלים, הדגמים והמפרטים
    let shopQueries = [query];
    if (!hasModelNumber) {
      if (/מחשב|לפטופ|pc|laptop/i.test(qLower)) {
        shopQueries = [query, `${query} RTX 3050`, `${query} RTX 4060`, `${query} RTX 4070`, `${query} RTX 5070`, `${query} RTX 5080`, `${query} i5`, `${query} i7`];
      } else if (/טלוויזיה|tv/i.test(qLower)) {
        shopQueries = [query, `${query} 43`, `${query} 50`, `${query} 55`, `${query} 65`, `${query} 75`, `${query} OLED`, `${query} QLED`];
      } else if (/מסך|monitor/i.test(qLower)) {
        shopQueries = [query, `${query} 24`, `${query} 27`, `${query} 32`, `${query} גיימינג`];
      } else if (/שואב אבק|שואב/i.test(qLower)) {
        shopQueries = [query, `${query} Dyson`, `${query} Roborock`, `${query} Shark`, `${query} Dreame`];
      } else if (/מקרר/i.test(qLower)) {
        shopQueries = [query, `${query} Samsung`, `${query} LG`, `${query} Haier`, `${query} Sharp`];
      } else if (/מכונת כביסה/i.test(qLower)) {
        shopQueries = [query, `${query} 7 ק"ג`, `${query} 8 ק"ג`, `${query} 9 ק"ג`, `${query} 10 ק"ג`];
      } else if (/אוזניות/i.test(qLower)) {
        shopQueries = [query, `${query} Sony`, `${query} AirPods`, `${query} JBL`, `${query} Bose`];
      } else if (/טלפון|סמארטפון|נייד/i.test(qLower)) {
        shopQueries = [query, 'iPhone 16', 'iPhone 15', 'Samsung Galaxy S24', 'Samsung Galaxy A55', 'Xiaomi'];
      } else if (/קונסול/i.test(qLower)) {
        shopQueries = ['PlayStation 5 Slim', 'PlayStation 5 Pro', 'Xbox Series X', 'Xbox Series S', 'Nintendo Switch OLED'];
      }
    }

    const hasShortModelToken = query.split(/\s+/).some(w => w.length <= 2 || /^\d+$/.test(w));
    const webQuery = (hasShortModelToken && query.includes(' ')) ? `"${query}" מחיר` : `${query} מחיר`;

    let offers = [];

    if (SERPER_API_KEY) {
      const serperResults = await Promise.allSettled(shopQueries.map(sq => fetchSerperShopping(sq)));
      serperResults.forEach((resItem, idx) => {
        if (resItem.status === 'fulfilled') {
          offers.push(...mapShoppingItems(resItem.value, shopQueries[idx]));
        }
      });
    } else {
      const shopPromises = shopQueries.map(sq =>
        fetchSerpApi({ engine: 'google_shopping', q: sq, gl: 'il', hl: 'he', num: 100 })
      );
      const allResults = await Promise.allSettled([
        ...shopPromises,
        fetchSerpApi({ engine: 'google', q: webQuery, gl: 'il', hl: 'he', num: 100 })
      ]);

      const webRes = allResults[allResults.length - 1];
      const shopResults = allResults.slice(0, shopQueries.length);

      shopResults.forEach((resItem, idx) => {
        if (resItem.status === 'fulfilled') {
          const shopData = resItem.value;
          const rawShop = [
            ...(shopData.shopping_results || []),
            ...(shopData.inline_shopping_results || []),
            ...(shopData.immersive_products || [])
          ];
          offers.push(...mapShoppingItems(rawShop, shopQueries[idx]));
        }
      });

      if (webRes.status === 'fulfilled') {
        const webData = webRes.value;
        const inlineShop = mapShoppingItems(
          [
            ...(webData.shopping_results || []),
            ...(webData.inline_shopping_results || []),
            ...(webData.immersive_products || [])
          ],
          query
        );
        offers.push(...inlineShop);
      }
    }

    const seen = new Set();
    offers = offers.filter(o => {
      const key = `${o.store.toLowerCase()}-${o.title.toLowerCase().slice(0, 40)}-${o.price}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    offers = filterPriceOutliers(offers);

    if (!offers.length) {
      return res.json({ query, products: [] });
    }

    const product = {
      id: 'live-' + Date.now(),
      name: query,
      category: 'all',
      emoji: '🔎',
      summary: `נמצאו ${offers.length} הצעות מחיר מדויקות`,
      isLive: true,
      offers
    };

    const payload = { query, products: [product] };
    searchCache.set(cacheKey, { ts: Date.now(), payload });
    res.json(payload);
  } catch (err) {
    console.error('Search error:', err.message);
    res.status(500).json({ error: `שגיאה מ-SerpApi: ${err.message}` });
  }
});

app.listen(PORT, () => {
  console.log(`SmartShop IL Server running on http://localhost:${PORT}`);
});
