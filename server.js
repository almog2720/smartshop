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

const ACCESSORY_AND_GAME_KEYWORDS = [
  'כיסוי', 'מגן', 'מדבקה', 'נרתיק', 'כבל', 'מעמד', 'מטען', 'תיק ל', 'עטיפה', 'סיליקון',
  'שלט', 'בקר', 'משחק', 'סוללה', 'רצועה', 'אוזניות', 'מיקרופון', 'קירור', 'מאוורר',
  'כרטיס הרחבה', 'כרטיס זיכרון', 'הגה', 'דוושות', 'תיקון', 'השכרה', 'מעבדה',
  'case', 'cover', 'skin', 'sticker', 'cable', 'stand', 'charger', 'dock', 'mount',
  'controller', 'dualsense', 'protector', 'tempered glass', 'bag for', 'headset',
  'cooling', 'fan', 'expansion card', 'battery', 'steering wheel', 'silicone', 'repair',
  'gift card', 'כרטיס מתנה', 'שובר', 'קוד דיגיטלי', 'game pass', 'xbox live', 'psn',
  'fc 24', 'fc 25', 'fc 26', 'fifa', 'gta', 'call of duty', 'minecraft', 'forza', 'halo',
  'nba 2k', 'elden ring', 'hogwarts', 'spider-man', 'god of war', 'assassin', 'cyberpunk',
  'diablo', 'starfield', 'red dead', 'witcher', 'resident evil', 'mortal kombat', 'tekken'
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

function isIrrelevantItem(title, query) {
  const t = (title || '').toLowerCase();
  const q = (query || '').toLowerCase();

  // אם המשתמש חיפש אביזר או משחק בעצמו, אל תסנן אותם
  const userAskedForAccessory = ACCESSORY_AND_GAME_KEYWORDS.some(k => q.includes(k));
  if (!userAskedForAccessory) {
    if (ACCESSORY_AND_GAME_KEYWORDS.some(k => t.includes(k))) return true;
    if (t.includes('מתאים ל') || t.includes('עבור ') || t.includes('for ps5') || t.includes('for playstation') || t.includes('for xbox') || t.includes('for iphone')) {
      return true;
    }
  }

  // ודא שרוב מילות החיפוש אכן מופיעות בכותרת המוצר
  const qWords = q.split(/\s+/).filter(w => w.length >= 2);
  if (qWords.length >= 2) {
    const matched = qWords.filter(w => t.includes(w)).length;
    if (matched / qWords.length < 0.6) return true;
  }

  return false;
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

function filterPriceOutliers(offers, query) {
  if (offers.length < 3) return offers;
  const q = (query || '').toLowerCase();
  const userAskedForAccessory = ACCESSORY_AND_GAME_KEYWORDS.some(k => q.includes(k));
  if (userAskedForAccessory) return offers;

  const sorted = [...offers].map(o => o.price).sort((a, b) => a - b);
  // אחוזון 75 מייצג את מחיר המוצר האמיתי גם אם השתרבבו פריטים זולים
  const p75 = sorted[Math.floor(sorted.length * 0.75)];
  if (p75 >= 800) {
    return offers.filter(o => o.price >= p75 * 0.45);
  }
  if (p75 >= 200) {
    return offers.filter(o => o.price >= p75 * 0.30);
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

      // רק חנויות ישראליות, Amazon או AliExpress — כל שאר אתרי חו"ל נזרקים!
      if (!isIL && !foreignBrand) return null;
      if (isIrrelevantItem(title, query)) return null;

      const outOfStock = checkOutOfStock(title, item.snippet, item.delivery, item.availability, item.tag);

      return {
        id: `offer-${idx}-${Date.now()}`,
        store: foreignBrand || store,
        title,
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
          if (isIrrelevantItem(item.title, query)) return null;

          const outOfStock = checkOutOfStock(item.title, item.snippet, extTop && extTop.availability);

          return {
            id: `org-${idx}-${Date.now()}`,
            store: foreignBrand || domain,
            title: item.title || query,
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

    offers = filterPriceOutliers(offers, query);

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
