/* Shared by all pages: texts, language, database calls. */
const T = {
  en: {
    title: 'websites, online stores and QR menus', making: 'What we make', prices: 'Prices', how: 'How it works', contact: 'Contact us', back: 'Back to the site',
    h1: 'Your shop is open. Put it online.', lead: 'We build websites, online stores and QR menus for shops, markets and companies. Write your name on the sign and pick a look.',
    sign: 'Name of your shop', signDefault: 'Your shop', look: 'Look', open: 'Open',
    website: 'Website', websiteD: 'Who you are, what you sell, where to find you. For companies and shops that people search for before they visit.',
    store: 'Online store', storeD: 'Your products with photos, prices and a basket, so customers can order while the shutter is down.',
    menu: 'QR menu', menuD: 'Guests scan the code on the table and read the menu on their phone. You change a price once and every table has it.',
    other: 'Something else', ask: 'Ask for this',
    pricesD: 'Nothing is bought on this site. Choose a package, tell us what you need, and we agree on the details with you first.',
    site: 'Site only', siteD: 'We build the site and hand it over to you.', care: 'Site and one year of care', careD: 'The site, plus maintenance during the first year.',
    yearly: 'Site and a yearly check', yearlyD: 'The site, plus a full error check once a year.', monthly: 'Site, setup and a monthly check', monthlyD: 'We build it, set everything up for you, and check it for errors every month.',
    once: 'once', month: 'a month', noMonth: 'No monthly fee', for: 'for as long as you use the service',
    s1: 'You write to us', s1d: 'Say what you need, for which shop, and in what style.', s2: 'We talk', s2d: 'We answer on WhatsApp or by e-mail and settle the details and the price.', s3: 'We build it', s3d: 'You see the site before it opens and tell us what to change.', s4: 'It opens', s4d: 'Your site goes live, and we look after it if your package includes checks.',
    wa: 'Write on WhatsApp', panel: 'Panel login',
    cH: 'What can we make for you?', cL: 'Choose or write in your own words. We read every request and answer you ourselves.',
    qKind: 'What do you want?', details: 'Describe it in your own words', detailsP: 'For example: a menu with photos in two languages', reason: 'Why do you need it?', reasonP: 'For example: customers keep asking for our prices on the phone',
    shop: 'Shop or company name', link: 'Link to your shop', linkH: 'Website, Instagram or Google Maps, if you have one', qStyle: 'Which style do you like?',
    classic: 'Classic', fresh: 'Fresh', night: 'Elegant', candy: 'Playful', own: 'Like another site', ownP: 'Paste the link of a site you like', qPlan: 'Which package?',
    you: 'How do we reach you?', yourName: 'Your name', phone: 'Phone or WhatsApp', email: 'E-mail', either: 'A phone number or an e-mail address is enough.',
    send: 'Send request', sending: 'Sending', privacy: 'We use these details only to answer your request.',
    needContact: 'Enter a phone number or an e-mail address so we can answer.', e_email: 'Check the e-mail address.', e_phone: 'Check the phone number. It needs at least 7 digits.', e_too_many: 'Too many requests were sent from here. Try again in an hour.', e_any: 'The request was not sent. Check your connection and try again.',
    doneH: 'Request sent', doneD: 'We will contact you with the details you gave. Your request number is', doneWa: 'Want a faster answer? Send it on WhatsApp too.', waText: 'Hello, I sent a request on your website.',
  },
  tr: {
    title: 'web siteleri, online mağazalar ve QR menüler', making: 'Neler yapıyoruz', prices: 'Fiyatlar', how: 'Nasıl çalışıyor', contact: 'Bize ulaşın', back: 'Siteye dön',
    h1: 'Dükkânınız açık. Şimdi internette de açın.', lead: 'Dükkânlar, marketler ve şirketler için web sitesi, online mağaza ve QR menü yapıyoruz. Tabelaya adınızı yazın, bir görünüm seçin.',
    sign: 'Dükkânınızın adı', signDefault: 'Dükkânınız', look: 'Görünüm', open: 'Açık',
    website: 'Web sitesi', websiteD: 'Kimsiniz, ne satıyorsunuz, neredesiniz. Müşterinin gelmeden önce internette aradığı şirketler ve dükkânlar için.',
    store: 'Online mağaza', storeD: 'Fotoğrafı, fiyatı ve sepetiyle ürünleriniz. Kepenk kapalıyken de sipariş gelir.',
    menu: 'QR menü', menuD: 'Misafir masadaki kodu okutur, menüyü telefonunda görür. Fiyatı bir kez değiştirirsiniz, bütün masalarda değişir.',
    other: 'Başka bir şey', ask: 'Bunu isteyin',
    pricesD: 'Bu sitede satın alma yok. Paketi seçin, ne istediğinizi yazın, ayrıntıları önce sizinle konuşalım.',
    site: 'Sadece site', siteD: 'Siteyi yapar, size teslim ederiz.', care: 'Site ve bir yıllık bakım', careD: 'Site ve ilk yıl boyunca bakım.',
    yearly: 'Site ve yılda bir kontrol', yearlyD: 'Site ve yılda bir kez baştan sona hata kontrolü.', monthly: 'Site, kurulum ve ayda bir kontrol', monthlyD: 'Siteyi yapar, her şeyi sizin için kurar, her ay hata kontrolü yaparız.',
    once: 'tek sefer', month: 'aylık', noMonth: 'Aylık ücret yok', for: 'hizmeti kullandığınız sürece',
    s1: 'Bize yazarsınız', s1d: 'Ne istediğinizi, hangi dükkân için ve nasıl bir tarzda olacağını anlatırsınız.', s2: 'Konuşuruz', s2d: 'WhatsApp veya e-posta ile döner, ayrıntıları ve fiyatı netleştiririz.', s3: 'Yaparız', s3d: 'Siteyi açılmadan önce görür, değişmesini istediğiniz yerleri söylersiniz.', s4: 'Açılır', s4d: 'Siteniz yayına girer. Paketinizde kontrol varsa bakımını biz yaparız.',
    wa: 'WhatsApp’tan yazın', panel: 'Panel girişi',
    cH: 'Sizin için ne yapalım?', cL: 'Seçin ya da kendi cümlelerinizle yazın. Her talebi okuyor, kendimiz dönüyoruz.',
    qKind: 'Ne istiyorsunuz?', details: 'Kendi cümlelerinizle anlatın', detailsP: 'Örneğin: iki dilde, fotoğraflı bir menü', reason: 'Neden ihtiyacınız var?', reasonP: 'Örneğin: müşteriler sürekli telefonla fiyat soruyor',
    shop: 'Mağaza veya şirket adı', link: 'Mağazanızın linki', linkH: 'Varsa web sitesi, Instagram veya Google Haritalar', qStyle: 'Hangi tarzı istersiniz?',
    classic: 'Klasik', fresh: 'Ferah', night: 'Şık', candy: 'Eğlenceli', own: 'Başka bir site gibi', ownP: 'Beğendiğiniz sitenin linkini yapıştırın', qPlan: 'Hangi paket?',
    you: 'Size nasıl ulaşalım?', yourName: 'Adınız', phone: 'Telefon veya WhatsApp', email: 'E-posta', either: 'Telefon ya da e-postadan biri yeterli.',
    send: 'Talebi gönder', sending: 'Gönderiliyor', privacy: 'Bu bilgileri yalnızca talebinize dönmek için kullanırız.',
    needContact: 'Size dönebilmemiz için telefon ya da e-posta yazın.', e_email: 'E-posta adresini kontrol edin.', e_phone: 'Telefon numarasını kontrol edin. En az 7 rakam olmalı.', e_too_many: 'Buradan çok fazla talep gönderildi. Bir saat sonra tekrar deneyin.', e_any: 'Talep gönderilmedi. Bağlantınızı kontrol edip tekrar deneyin.',
    doneH: 'Talebiniz gönderildi', doneD: 'Verdiğiniz bilgilerden size ulaşacağız. Talep numaranız', doneWa: 'Daha hızlı cevap için WhatsApp’tan da yazabilirsiniz.', waText: 'Merhaba, sitenizden talep gönderdim.',
  },
};
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
let lang = store.get('lang') || (navigator.language.startsWith('tr') ? 'tr' : 'en');
const t = (k) => T[lang][k] ?? k;
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const waLink = (text) => `https://wa.me/${V.whatsapp}?text=${encodeURIComponent(text)}`;

async function api(path, { token, headers, ...o } = {}) {
  const r = await fetch(V.url + path, { ...o, headers: { apikey: V.key, 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...headers } });
  const d = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(d?.message || d?.msg || d?.error_code || 'error'), { status: r.status });
  return d;
}
function paint() {
  document.documentElement.lang = lang;
  $$('[data-t]').forEach((n) => { n.textContent = t(n.dataset.t); });
  $$('[data-p]').forEach((n) => { n.placeholder = t(n.dataset.p); });
  $$('[data-name]').forEach((n) => { n.textContent = V.name; });
  $$('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.lang === lang));
  $$('[data-wa]').forEach((a) => { a.hidden = !V.whatsapp; a.href = waLink(''); if (a.dataset.wa) a.textContent = `+${V.whatsapp}`; });
  document.title = `${V.name}, ${t('title')}`;
  window.render?.();
}
$$('[data-lang]').forEach((b) => { b.onclick = () => { lang = b.dataset.lang; store.set('lang', lang); paint(); }; });
async function loadPublic() {
  try {
    const [s, p] = await Promise.all([api('/rest/v1/settings?select=whatsapp'), api('/rest/v1/plans?select=key,once_usd,monthly_usd&order=sort')]);
    V.whatsapp = s[0]?.whatsapp || ''; if (p.length) V.plans = p;
  } catch { /* the built-in prices stay */ }
}
