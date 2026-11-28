require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3001;
const SERPAPI_KEY = process.env.SERPAPI_KEY || '';

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const TRUSTED_ISRAELI_STORES = [
  'ksp', 'ivory', 'אייבורי', 'bug', 'באג', 'zap', 'זאפ', 'azrieli', 'עזריאלי',
  'shufersal', 'שופרסל', 'super-pharm', 'סופר-פארם', 'סופר פארם', 'terminal x', 'terminalx',
  'מחסני חשמל', 'payngo', 'א.ל.מ', 'alm', 'שקם אלקטריק', 'טרקלין חשמל', 'אבי סופר',
  'tms', 'plonter', 'פלונטר', 'wellcom', 'startpc', 'rsm', 'zigzag', 'pc365', 'all4tech',
  'idigital', 'istore', 'gomobile', 'dynamica', 'דינמיקה', 'עולם הקולנוע',
  'הום סנטר', 'homecenter', 'ace', 'אייס', 'ikea', 'איקאה', 'רמי לוי',
  'יוחננוף', 'ויקטורי', 'חצי חינם', 'קרפור', 'אושר עד', 'טיב טעם',
  'קסטרו', 'castro', 'רנואר', 'renuar', 'פוקס', 'fox', 'דלתא', 'delta',
  'פקטורי 54', 'factory54', 'מגה ספורט', 'megasport', 'דקטלון', 'decathlon',
  'למטייל', 'ריקושט', 'סטימצקי', 'צומת ספרים', 'שילב', 'מוצצים',
  'טויס אר אס', 'גוד פארם', 'be פארם', 'אפריל', 'גילטי', 'guilty',
  'ללין', 'laline', 'sabon', 'וואלה שופס', 'wallashops', 'גרו', 'groo',
  'הייטקזון', 'htzone', 'lastprice', 'לאסטפרייס', 'אולסייל', 'olsale',
  'camera', 'ארליך', 'erlich', 'mdk', 'בסט מובייל', 'bestmobile', 'enosh', 'אנוש', 'vgs',
  'dominator', 'gamerzone', 'פרטנר', 'partner', 'פלאפון', 'pelephone', 'סלקום', 'cellcom',
  'hot mobile', 'אלוף הסלולר', 'גאדג׳ט', 'gadget', 'kamale', 'ret.co.il', 'p1000',
  'מובייל', 'סלולר', 'אלקטרוניקה', 'חשמל', 'גיימינג'
];

// חסימה רק של שוברים/כרטיסי מתנה ושירותי תיקון (לא חוסם שום מוצר אמיתי!)
const JUNK_KEYWORDS = [
  'gift card', 'כרטיס מתנה', 'שובר מתנה', 'קוד דיגיטלי', 'מעבדת תיקונים', 'תיקון מסך'
];

const OUT_OF_STOCK_KEYWORDS = [
  'אזל המלאי', 'אזל מהמלאי', 'לא במלאי', 'חסר במלאי', 'אין במלאי',
  'out of stock', 'sold out', 'currently unavailable', 'unavailable'
];

function isIsraeliStore(storeName, url) {
  const hay = `${storeName || ''} ${url || ''}`.toLowerCase();
  if (hay.includes('amazon') || hay.includes('aliexpress')) return false;
  if (hay.includes('.co.il') || hay.includes('.org.il')) return true;
  if (/[\u0590-\u05FF]/.test(storeName || '')) return true;
  return TRUSTED_ISRAELI_STORES.some(k => hay.includes(k));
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

function isJunkItem(title, query) {
  const t = (title || '').toLowerCase();
  const q = (query || '').toLowerCase();
  if (JUNK_KEYWORDS.some(k => q.includes(k))) return false;
  return JUNK_KEYWORDS.some(k => t.includes(k));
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

  // 1. מחשבים, טלפונים וקונסולות
  if (domain === 'computer') {
    const ramMatch = text.match(/\b(8|16|24|32|64|128)\s*GB\s*(?:RAM|DDR[45]|זיכרון)?\b/i);
    if (ramMatch) {
      const val = `${ramMatch[1]}GB RAM`;
      specMap.ram = val;
      specs.push({ label: val, type: 'spec' });
    }
    const gpuMatch = text.match(/\b(RTX\s*\d{4}(?:\s*Ti|\s*Super)?|GTX\s*\d{4}|RX\s*\d{4}(?:\s*XT)?|Arc\s*A\d{3}|Intel\s*Iris\s*Xe|Radeon\s*Graphics)\b/i);
    if (gpuMatch) {
      const gpuVal = gpuMatch[1].replace(/\s+/g, ' ').toUpperCase();
      specMap.gpu = gpuVal;
      specs.push({ label: gpuVal, type: 'spec' });
    }
    const cpuMatch = text.match(/\b(Intel\s*(?:Core\s*)?(?:i[3579]|Ultra\s*[579])|Core\s*i[3579]|Ryzen\s*[3579]|Apple\s*M[1-4](?:\s*Pro|\s*Max)?|\bM[1-4]\b)/i);
    if (cpuMatch) {
      const cpuVal = cpuMatch[1].replace(/\s+/g, ' ').trim();
      specMap.cpu = cpuVal;
      specs.push({ label: cpuVal, type: 'spec' });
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

  // 2. גודל מסך — רק למסכים, טלוויזיות ומחשבים ניידים!
  if (domain === 'screen' || domain === 'computer') {
    const screenMatch = text.match(/\b(13|14|15\.6|15|16|17|24|27|32|43|50|55|65|75|85)\s*(?:"|''|אינץ|inch)\b/i);
    if (screenMatch) {
      specMap.screen = `${screenMatch[1]}"`;
      specs.push({ label: `מסך ${screenMatch[1]}"`, type: 'spec' });
    }
  }

  // 3. מפצלים, כבלים ומתאמים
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

  // 4. מוצרי חשמל ובית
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

  // 5. פארם, בשמים ומזון
  if (domain === 'liquid_food') {
    const volMatch = text.match(/\b(\d{2,4})\s*(?:מ"ל|מ״ל|מל|ml|גרם|ג'|g|ליטר|ק"ג|ק״ג)\b/i);
    if (volMatch) {
      specMap.volume = volMatch[0].trim();
      specs.push({ label: volMatch[0].trim(), type: 'storage' });
    }
  }

  // 6. אופנה ונעליים
  if (domain === 'fashion') {
    if (/גברים|men/i.test(lower)) { specMap.gender = 'גברים'; specs.push({ label: 'גברים', type: 'spec' }); }
    else if (/נשים|women/i.test(lower)) { specMap.gender = 'נשים'; specs.push({ label: 'נשים', type: 'spec' }); }
    else if (/ילדים|נוער|kids/i.test(lower)) { specMap.gender = 'ילדים'; specs.push({ label: 'ילדים', type: 'spec' }); }
  }

  // 7. מצב + יבואן (רלוונטי לכל מוצר)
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
    if (/digital edition|דיגיטלית|ללא כונן/i.test(lower)) specs.push({ label: 'גרסה דיגיטלית', type: 'spec' });
    else if (/עם כונן|blu-?ray|disc/i.test(lower)) specs.push({ label: 'כולל כונן דיסקים', type: 'spec' });
  }

  return { specs, specMap };
}

// התאמה גמישה למילים (כולל שגיאות כתיב קלות כמו SEIRES -> SERIES)
function editDistance1(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || a.length < 4 || b.length < 4) return false;
  let diffs = 0;
  if (a.length === b.length) {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diffs++;
    return diffs <= 2; // תופס גם החלפת 2 אותיות כמו seires/series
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

function computeTitleRelevance(title, query) {
  const stopWords = new Set(['של', 'עם', 'ל', 'את', 'על', 'או', 'the', 'for', 'with', 'and', 'in']);
  const qTokens = (query || '')
    .toLowerCase()
    .split(/[\s\-_/]+/)
    .filter(w => w.length >= 1 && !stopWords.has(w));
  if (!qTokens.length) return 1;

  const tLower = (title || '').toLowerCase();
  const tWords = tLower.split(/[\s\-_/.,()]+/).filter(Boolean);

  let matched = 0;
  for (const qt of qTokens) {
    if (tLower.includes(qt)) {
      matched++;
    } else if (qt.length >= 4 && tWords.some(tw => editDistance1(qt, tw))) {
      matched++;
    }
  }
  return matched / qTokens.length;
}

function filterByRelevance(offers, query) {
  if (!offers.length) return offers;
  const scored = offers.map(o => ({
    ...o,
    _rel: computeTitleRelevance(o.title, query)
  }));
  const maxRel = Math.max(...scored.map(o => o._rel));
  // אם יש תוצאות שמתאימות לרוב מילות החיפוש, סנן תוצאות חלקיות (כמו "כבל HDMI" כשמחפשים "מפצל HDMI")
  const threshold = maxRel >= 0.85 ? 0.70 : Math.max(0.5, maxRel * 0.75);
  const filtered = scored.filter(o => o._rel >= threshold);
  return filtered.length ? filtered : scored;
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
  const m1 = text.match(/₪\s*([\d,]{2,7})/);
  if (m1) return parsePrice(m1[1]);
  const m2 = text.match(/([\d,]{2,7})\s*(?:₪|ש"ח|ש״ח|שקל)/);
  if (m2) return parsePrice(m2[1]);
  return 0;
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
  if (offers.length < 6) return offers;
  const sorted = [...offers].map(o => o.price).sort((a, b) => a - b);
  const p75 = sorted[Math.floor(sorted.length * 0.75)];
  if (p75 >= 1000) {
    const filtered = offers.filter(o => o.price >= p75 * 0.30);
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
      const url = item.link || item.product_link || `https://www.zap.co.il/search.aspx?keyword=${encodeURIComponent(query)}`;

      const isIL = isIsraeliStore(store, url);
      const foreignBrand = getForeignBrand(store, url);

      // רק חנויות ישראליות, Amazon או AliExpress
      if (!isIL && !foreignBrand) return null;
      if (isJunkItem(title, query)) return null;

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
        rating: item.rating || (isIL ? 4.6 : 4.4),
        reviews: item.reviews || 20,
        warranty: isIL ? 12 : 6,
        official: isIL,
        isIsraeli: isIL,
        foreignBrand,
        outOfStock,
        url
      };
    })
    .filter(Boolean);
}

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    liveMode: Boolean(SERPAPI_KEY),
    message: SERPAPI_KEY
      ? 'השרת מחובר ל-SerpApi ומוכן לחיפוש מחירים חי בישראל'
      : 'השרת פועל במצב הדגמה (חסר SERPAPI_KEY בקובץ .env)'
  });
});

app.get('/api/search', async (req, res) => {
  const query = (req.query.q || '').trim();
  if (!query) {
    return res.status(400).json({ error: 'נא לספק מילת חיפוש בפרמטר q' });
  }

  if (!SERPAPI_KEY) {
    return res.status(503).json({
      error: 'לא הוגדר SERPAPI_KEY בשרת'
    });
  }

  try {
    let offers = [];

    // 1. Google Shopping בישראל
    try {
      const shopData = await fetchSerpApi({
        engine: 'google_shopping',
        q: query,
        gl: 'il',
        hl: 'he',
        num: 40
      });
      const rawShop = [
        ...(shopData.shopping_results || []),
        ...(shopData.inline_shopping_results || [])
      ];
      offers = mapShoppingItems(rawShop, query);
    } catch (shopErr) {
      console.warn('google_shopping fallback:', shopErr.message);
    }

    // 2. השלמה מחיפוש Google ישראל רגיל
    if (offers.length < 15) {
      const webData = await fetchSerpApi({
        engine: 'google',
        q: `${query} מחיר`,
        gl: 'il',
        hl: 'he',
        num: 40
      });

      const inlineShop = mapShoppingItems(
        [...(webData.shopping_results || []), ...(webData.inline_shopping_results || [])],
        query
      );

      const organicOffers = (webData.organic_results || [])
        .map((item, idx) => {
          const extTop = item.rich_snippet && item.rich_snippet.top && item.rich_snippet.top.detected_extensions;
          const extBot = item.rich_snippet && item.rich_snippet.bottom && item.rich_snippet.bottom.detected_extensions;
          const rawPrice = (extTop && (extTop.price || extTop.currency)) || (extBot && (extBot.price || extBot.currency));
          let price = parsePrice(rawPrice);
          if (!price) {
            price = extractShekelPriceFromText(`${item.title || ''} ${item.snippet || ''}`);
          }
          if (!price || price <= 0) return null;

          let domain = 'חנות ברשת';
          try {
            domain = new URL(item.link).hostname.replace(/^www\./, '');
          } catch (e) {}

          const isIL = isIsraeliStore(domain, item.link);
          const foreignBrand = getForeignBrand(domain, item.link);
          if (!isIL && !foreignBrand) return null;
          if (isJunkItem(item.title, query)) return null;

          const outOfStock = checkOutOfStock(item.title, item.snippet, extTop && extTop.availability);
          const { specs, specMap } = extractSpecs(item.title, item.snippet, '', query);

          return {
            id: `org-${idx}-${Date.now()}`,
            store: foreignBrand || domain,
            title: item.title || query,
            snippet: item.snippet || '',
            specs,
            specMap,
            price,
            shipping: 0,
            shippingNote: '',
            days: isIL ? 2 : 7,
            rating: (extTop && extTop.rating) || (extBot && extBot.rating) || 4.5,
            reviews: (extTop && extTop.reviews) || (extBot && extBot.reviews) || 15,
            warranty: 12,
            official: isIL,
            isIsraeli: isIL,
            foreignBrand,
            outOfStock,
            url: item.link
          };
        })
        .filter(Boolean);

      const combined = [...offers, ...inlineShop, ...organicOffers];
      const seen = new Set();
      offers = combined.filter(o => {
        const key = `${o.store.toLowerCase()}-${o.price}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    offers = filterByRelevance(offers, query);
    offers = filterPriceOutliers(offers);

    if (!offers.length) {
      return res.json({ query, products: [] });
    }

    const product = {
      id: 'live-' + Date.now(),
      name: query,
      category: 'all',
      emoji: '🔎',
      summary: `נמצאו ${offers.length} הצעות מחיר חיות מחנויות בארץ (ומאמזון/עלי אקספרס)`,
      isLive: true,
      offers
    };

    res.json({ query, products: [product] });
  } catch (err) {
    console.error('Search error:', err.message);
    res.status(500).json({ error: `שגיאה מ-SerpApi: ${err.message}` });
  }
});

app.listen(PORT, () => {
  console.log(`SmartShop IL Server running on http://localhost:${PORT}`);
});
