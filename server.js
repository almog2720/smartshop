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
  'shufersal', 'שופרסל', 'super-pharm', 'סופר-פארם', 'terminal x', 'terminalx',
  'מחסני חשמל', 'payngo', 'א.ל.מ', 'alm', 'שקם אלקטריק', 'טרקלין חשמל',
  'tms', 'plonter', 'פלונטר', 'wellcom', 'startpc', 'rsm', 'zigzag',
  'idigital', 'istore', 'gomobile', 'dynamica', 'דינמיקה', 'עולם הקולנוע',
  'הום סנטר', 'homecenter', 'ace', 'אייס', 'ikea', 'איקאה', 'רמי לוי',
  'יוחננוף', 'ויקטורי', 'חצי חינם', 'קרפור', 'אושר עד', 'טיב טעם',
  'קסטרו', 'castro', 'רנואר', 'renuar', 'פוקס', 'fox', 'דלתא', 'delta',
  'פקטורי 54', 'factory54', 'מגה ספורט', 'megasport', 'דקטלון', 'decathlon',
  'למטייל', 'ריקושט', 'סטימצקי', 'צומת ספרים', 'שילב', 'מוצצים',
  'טויס אר אס', 'גוד פארם', 'be פארם', 'אפריל', 'גילטי', 'guilty',
  'ללין', 'laline', 'sabon', 'וואלה שופס', 'wallashops', 'גרו', 'groo',
  'הייטקזון', 'htzone', 'lastprice', 'לאסטפרייס', 'אולסייל', 'olsale',
  'camera', 'ארליך', 'erlich', 'mdk', 'בסט מובייל', 'bestmobile', 'enosh', 'vgs'
];

const ACCESSORY_KEYWORDS = [
  'כיסוי', 'מגן', 'מדבקה', 'נרתיק', 'כבל', 'מעמד', 'מטען', 'תיק ל',
  'שלט', 'בקר', 'משחק ל', 'אוזניות ל', 'סוללה ל', 'רצועה ל',
  'case', 'cover', 'skin', 'sticker', 'cable', 'stand', 'charger', 'dock',
  'controller', 'dualsense', 'protector', 'tempered glass', 'bag for', 'mount'
];

function isTrustedIsraeli(storeName, url) {
  const hay = `${storeName || ''} ${url || ''}`.toLowerCase();
  if (hay.includes('.co.il') || hay.includes('.org.il')) return true;
  return TRUSTED_ISRAELI_STORES.some(k => hay.includes(k));
}

function isAllowedForeignStore(storeName, url) {
  const hay = `${storeName || ''} ${url || ''}`.toLowerCase();
  return hay.includes('amazon') || hay.includes('aliexpress');
}

function isIrrelevantAccessory(title, query) {
  const t = (title || '').toLowerCase();
  const q = (query || '').toLowerCase();
  // אם המשתמש עצמו חיפש אביזר, אל תסנן אביזרים
  const userAskedForAccessory = ACCESSORY_KEYWORDS.some(k => q.includes(k));
  if (userAskedForAccessory) return false;

  // אם הכותרת מכילה מילת אביזר ברורה
  if (ACCESSORY_KEYWORDS.some(k => t.includes(k))) return true;
  // ביטויים של התאמה ("מתאים ל...", "עבור...")
  if (t.includes('מתאים ל') || t.includes('עבור ') || t.includes('for ps5') || t.includes('for playstation') || t.includes('for xbox')) {
    return true;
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

function mapShoppingItems(items, query) {
  return (items || [])
    .map((item, idx) => {
      const price = item.extracted_price ? Math.round(item.extracted_price) : parsePrice(item.price);
      if (!price || price <= 0) return null;
      const store = item.source || 'חנות אונליין';
      const title = item.title || query;
      const url = item.link || item.product_link || `https://www.zap.co.il/search.aspx?keyword=${encodeURIComponent(query)}`;
      const isIL = isTrustedIsraeli(store, url);

      // הסר חנויות מחו"ל שאינן Amazon או AliExpress
      if (!isIL && !isAllowedForeignStore(store, url)) return null;

      // סנן אביזרים לא קשורים כשהמשתמש חיפש את המוצר הראשי
      if (isIrrelevantAccessory(title, query)) return null;

      return {
        id: `offer-${idx}-${Date.now()}`,
        store,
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

    // ניסיון 1: Google Shopping בישראל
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

    // ניסיון 2 (Fallback): חיפוש Google רגיל בישראל
    if (!offers.length) {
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
          const ext = item.rich_snippet && item.rich_snippet.top && item.rich_snippet.top.detected_extensions;
          const rawPrice = ext && (ext.price || ext.currency);
          const price = parsePrice(rawPrice);
          if (!price || price <= 0) return null;
          let domain = 'חנות ברשת';
          try {
            domain = new URL(item.link).hostname.replace(/^www\./, '');
          } catch (e) {}
          const isIL = isTrustedIsraeli(domain, item.link);
          if (!isIL && !isAllowedForeignStore(domain, item.link)) return null;
          if (isIrrelevantAccessory(item.title, query)) return null;
          return {
            id: `org-${idx}-${Date.now()}`,
            store: domain,
            title: item.title || query,
            price,
            shipping: 0,
            shippingNote: '',
            days: isIL ? 2 : 7,
            rating: (ext && ext.rating) || 4.5,
            reviews: (ext && ext.reviews) || 15,
            warranty: 12,
            official: isIL,
            isIsraeli: isIL,
            url: item.link
          };
        })
        .filter(Boolean);

      offers = [...inlineShop, ...organicOffers];
    }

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
