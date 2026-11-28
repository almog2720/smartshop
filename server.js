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

// חילוץ מספר נקי מתוך מחרוזת מחיר (למשל "₪1,189.00" -> 1189)
function parsePrice(raw) {
  if (typeof raw === 'number') return raw;
  if (!raw) return 0;
  const cleaned = String(raw).replace(/[^\d.]/g, '');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? Math.round(num) : 0;
}

// בדיקת תקינות השרת
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    liveMode: Boolean(SERPAPI_KEY),
    message: SERPAPI_KEY
      ? 'השרת מחובר ל-SerpApi ומוכן לחיפוש מחירים חי בישראל'
      : 'השרת פועל במצב הדגמה (חסר SERPAPI_KEY בקובץ .env)'
  });
});

// נקודת קצה לחיפוש מוצר ואיסוף הצעות מחיר מחנויות בישראל
app.get('/api/search', async (req, res) => {
  const query = (req.query.q || '').trim();
  if (!query) {
    return res.status(400).json({ error: 'נא לספק מילת חיפוש בפרמטר q' });
  }

  if (!SERPAPI_KEY) {
    return res.status(503).json({
      error: 'לא הוגדר SERPAPI_KEY בקובץ .env',
      hint: 'הירשם בחינם ב-serpapi.com, הדבק את המפתח בקובץ .env והפעל מחדש את השרת.'
    });
  }

  try {
    const url = new URL('https://serpapi.com/search.json');
    url.searchParams.set('engine', 'google_shopping');
    url.searchParams.set('q', query);
    url.searchParams.set('gl', 'il');      // תוצאות מישראל
    url.searchParams.set('hl', 'iw');      // שפה עברית
    url.searchParams.set('currency', 'ILS');
    url.searchParams.set('num', '20');
    url.searchParams.set('api_key', SERPAPI_KEY);

    const response = await fetch(url.toString());
    if (!response.ok) {
      throw new Error(`SerpApi error: ${response.status}`);
    }

    const data = await response.json();
    const results = data.shopping_results || [];

    if (!results.length) {
      return res.json({ query, products: [] });
    }

    // קיבוץ הצעות מחנויות שונות עבור החיפוש
    const offers = results
      .map((item) => {
        const price = item.extracted_price ? Math.round(item.extracted_price) : parsePrice(item.price);
        if (!price) return null;
        return {
          store: item.source || 'חנות אונליין',
          title: item.title || query,
          price,
          shipping: item.delivery && item.delivery.includes('חינם') ? 0 : 29,
          days: 3,
          rating: item.rating || 4.5,
          reviews: item.reviews || 25,
          warranty: 12,
          official: true,
          url: item.link || item.product_link || `https://www.zap.co.il/search.aspx?keyword=${encodeURIComponent(query)}`
        };
      })
      .filter(Boolean);

    const product = {
      id: 'live-' + Date.now(),
      name: `תוצאות חיות עבור: ${query}`,
      category: 'tech',
      emoji: '🔎',
      summary: `נמצאו ${offers.length} הצעות מחיר חיות מחנויות ברשת בישראל`,
      isLive: true,
      offers
    };

    res.json({ query, products: offers.length ? [product] : [] });
  } catch (err) {
    console.error('Search error:', err);
    res.status(500).json({ error: 'שגיאה במשיכת הנתונים משרת החיפוש' });
  }
});

app.listen(PORT, () => {
  console.log(`SmartShop IL Server running on http://localhost:${PORT}`);
});
