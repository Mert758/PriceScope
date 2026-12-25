# PriceScope: yayına alma rehberi

Bu klasörde iki parça var:

| Klasör | Ne işe yarar |
|---|---|
| `web/` | Web sitesi + müşteri programı + admin paneli (statik dosyalar, PWA). Herhangi bir statik barındırmada çalışır: Netlify, Vercel, Cloudflare Pages, GitHub Pages. |
| `supabase/` | Veritabanı (müşteriler, ürünler, fiyat geçmişi, alarmlar), otomatik fiyat kontrolü, ödeme, telefon alarmları ve AI asistanı. |

`web/config.js` boş bırakılırsa site **test modunda** çalışır: veriler tarayıcıda saklanır, ödeme simülasyondur, admin girişi `admin` / `admin123`. Supabase bilgilerini girince **canlı mod** açılır.

---

## 1. Supabase projesi

1. https://supabase.com adresinde yeni proje oluşturun.
2. Bilgisayarınıza Supabase CLI kurun ve bu klasörde projeye bağlanın:

```bash
npx supabase login
```

```bash
npx supabase link --project-ref PROJE-REF
```

3. Veritabanı tablolarını oluşturun:

```bash
npx supabase db push
```

Bu komut `supabase/migrations/` içindeki tüm dosyaları sırayla uygular (müşteri sınırı, ödeme hesabı ve iletişim talepleri tabloları dahil). Daha önce kurduysanız yeni sürümden sonra aynı komutu tekrar çalıştırmanız yeterlidir.

## 2. Gizli anahtarlar (secrets)

Telefon alarmları için VAPID anahtarı üretin (bir kere):

```bash
npx web-push generate-vapid-keys
```

Sonra anahtarları Supabase’e kaydedin. Bu değerler **asla** `web/` klasörüne yazılmaz:

```bash
npx supabase secrets set SITE_URL=https://alanadiniz.com CRON_SECRET=uzun-rastgele-bir-metin VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:destek@alanadiniz.com
```

Ödeme (Stripe) ve AI asistanı için:

```bash
npx supabase secrets set STRIPE_SECRET_KEY=sk_live_... STRIPE_WEBHOOK_SECRET=whsec_...
```

| Anahtar | Gerekli mi | Açıklama |
|---|---|---|
| `SITE_URL` | Evet | Sitenizin adresi (ödeme dönüşleri ve güvenlik için) |
| `CRON_SECRET` | Evet | Otomatik fiyat kontrolünü korur; `cron.sql` içine de aynısını yazın |
| `VAPID_*` | Alarmlar için | Telefon bildirimleri |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Satış için | Yoksa yalnızca ücretsiz deneme başlatılabilir |

## 3. Fonksiyonları yükleyin

```bash
npx supabase functions deploy billing push-test
```

```bash
npx supabase functions deploy check-prices stripe-webhook --no-verify-jwt
```

## 4. Otomatik fiyat kontrolü (her 15 dakika)

`supabase/cron.sql` dosyasındaki `YOUR-PROJECT-REF` ve `YOUR-CRON-SECRET` değerlerini değiştirip Supabase → SQL Editor’da bir kere çalıştırın. Fonksiyon her müşterinin paketine göre (günlük / saatlik / 15 dk) fiyatları okur, geçmişe yazar, alarmları çaldırır.

Fiyat okuma, mağazaların arama motorları için yayınladığı yapılandırılmış veriyi (JSON-LD, meta etiketleri) kullanır; robots.txt’ye uyar, giriş yapmaz. Bazı mağazalar otomatik okumayı engeller: o ürünler için uygulama hatayı gösterir, fiyat elle girilebilir. Mümkünse mağazaların resmi API / ürün feed’lerini tercih edin.

## 5. Stripe

1. Stripe Dashboard → Developers → Webhooks → **Add endpoint**:
   `https://PROJE-REF.supabase.co/functions/v1/stripe-webhook`
2. Olaylar: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`
3. Verilen `whsec_...` değerini `STRIPE_WEBHOOK_SECRET` olarak kaydedin.
4. Stripe’ta ürün/fiyat oluşturmanıza gerek yok: fiyatlar admin panelindeki değerlerden otomatik oluşur. Admin panelinde fiyat değiştirdiğinizde yeni abonelikler yeni fiyatla açılır.
5. Settings → Billing → Customer portal’ı açın (müşterinin kart ve fatura sayfası için).

## 6. Admin kullanıcısı

1. Sitede normal bir hesap oluşturun (veya Supabase → Authentication → Add user).
2. SQL Editor’da:

```sql
insert into public.admins (user_id)
select id from auth.users where email = 'sizin@epostaniz.com';
```

Admin paneline sitenin altındaki **Admin paneli** bağlantısından, bu e-posta ve şifreyle girersiniz. Paket fiyatları, yıllık fiyatlar ve sitenin altındaki iletişim bilgileri buradan değişir.

## 7. E-posta onayı (isteğe bağlı)

Supabase → Authentication → Providers → Email → **Confirm email** açıksa müşteri önce e-postasını onaylar, sonra giriş yapıp denemeyi başlatır. Kapalıysa satın alma anında tamamlanır. Authentication → URL Configuration → Site URL alanına sitenizin adresini yazın.

## 8. Web sitesini bağlayın

`web/config.js` dosyasını doldurun (bu iki anahtar herkese açık olabilir, gizli değildir):

```js
window.PS_CONFIG = {
  supabaseUrl: 'https://PROJE-REF.supabase.co',
  supabaseAnonKey: 'eyJ...',          // Project Settings → API → anon public
  vapidPublicKey: 'B...',             // 2. adımdaki public key
  siteName: 'PriceScope',
  appUrl: ''                          // boş bırakın: sitenin kendi adresi kullanılır
};
```

## 9. Yayınlayın

`web/` klasörünü yükleyin:

- **Netlify:** klasörü https://app.netlify.com/drop sayfasına sürükleyin (`netlify.toml` hazır).
- **Vercel:** `cd web` ve `npx vercel --prod` (`vercel.json` hazır).
- **Cloudflare Pages / GitHub Pages:** `web/` içeriğini yükleyin.

Sonra:

- `robots.txt` ve `sitemap.xml` içindeki `YOUR-DOMAIN` kısmını değiştirin.
- `privacy.html` ve `terms.html` şablonlarındaki `[ŞİRKET ÜNVANI]` gibi alanları doldurun ve bir hukukçuya kontrol ettirin.
- Telefon alarmları ve "Uygulamayı yükle" düğmesi yalnızca **https** üzerinde çalışır. iPhone’da müşteri siteyi Safari’den Ana Ekran’a ekleyip oradan açmalıdır (iOS 16.4+).

## 10. Windows masaüstü uygulaması (.exe)

"Bilgisayara indir" düğmesi `web/download/PriceScope-Setup.exe` dosyasını indirir. Site, indirme sırasında **kendi adresini** dosyanın sonuna ekler; böylece kurulan program her zaman sizin sitenizi açar. Yani dosyayı yeniden derlemeniz gerekmez.

Yine de kendi alan adınızı varsayılan olarak gömmek isterseniz (Go 1.21+ gerekir):

```bash
./desktop/build.sh https://alanadiniz.com
```

Kurulum dosyası yönetici izni istemez: programı `%LOCALAPPDATA%\PriceScope` klasörüne kopyalar, masaüstü ve Başlat menüsü kısayolu oluşturur, "Uygulamalar" listesine kaldırma kaydı ekler ve PriceScope’u Edge/Chrome uygulama penceresinde açar.

**Önemli:** Dosya dijital olarak imzalı değildir; Windows SmartScreen ilk açılışta "bilinmeyen yayımcı" uyarısı gösterir (müşteri "Ek bilgi → Yine de çalıştır" der). Uyarının çıkmaması için bir kod imzalama sertifikası (OV/EV Code Signing) alıp `signtool sign` ile imzalayın.

## 11. Admin paneli: ödeme hesabı, müşteri sınırı, talepler

- **Ödeme hesabı:** Admin → Ödeme hesabı sayfasına IBAN ve fatura bilgilerinizi girin. Bu bilgiler yalnızca adminlerin okuyabildiği `admin_settings` tablosunda durur. Paranın gerçekten bu hesaba gelmesi için aynı IBAN’ı Stripe panelinde Settings → Payouts bölümüne eklemelisiniz; site kart bilgisi toplamaz, ödemeyi Stripe alır.
- **Müşteri sınırı:** Admin → Ayarlar → Müşteri sınırı. Aktif (ücretli + denemede) müşteri sayısı sınıra ulaşınca yeni satın alma kapanır (0 = sınırsız). Genel Bakış sayfası aktif kullanıcıları, en yüksek sayıyı, gelirleri ve uyarıları gösterir.
- **Talepler:** Sitedeki iletişim formu ve program içi destek mesajları Admin → Talepler’e düşer (aynı e-postadan saatte en fazla 5 mesaj).
- **Üstü çizili fiyat:** Admin → Fiyatlar’da ayarlanır (varsayılan +5 $). Türkiye’de ve AB’de "indirimden önceki fiyat", son 30 günde gerçekten uygulanmış bir fiyat olmalıdır; gerçek bir eski fiyat yoksa 0 yapın.

## 12. Müşteri ödeme sayfası, girişimci indirimi, ücretsiz admin hesabı, "beni hatırla"

Bu sürüm yeni bir veritabanı dosyası getirir (`20261219020000_startup_payments.sql`). Yeni sürümü yükledikten sonra tekrar çalıştırın:

```bash
npx supabase db push
```

```bash
npx supabase functions deploy billing
```

- **Müşterilerin ödeme yapacağı hesap:** Admin → Ödeme hesabı → "Müşterilerin ödeme yapacağı hesap". Alıcı adı, kart açık/kapalı ve Havale/EFT (hesap sahibi, banka, IBAN, not) buradan değişir. "Kendi banka hesabımı kullan" soldaki gizli formdaki IBAN’ı kopyalar. Bu kart **herkese açık** ödeme sayfasında görünür; vergi/fatura bilgileri gizli formda kalır.
- **Havale ile ödeme:** Müşteri havaleyi seçerse referans kodu (ör. `PS-3XZ8RMBL`) alır ve Talepler’e bir kayıt düşer. Para hesabınıza geçince Admin → Müşteriler’de **Havale alındı**’ya basın: hesap etkinleşir ve ödeme kaydedilir. Havaleyi banka hesabınızdan kendiniz kontrol etmelisiniz; site bunu otomatik doğrulamaz.
- **Girişimci indirimi:** Admin → Fiyatlar → "Yeni girişimci indirimi" (varsayılan Pro aylık 22,99 $, en fazla 24 aylık şirket). Başvuran müşteri kuruluş tarihi, sicil/vergi no ve isteğe bağlı kanıt bağlantısı girer; indirimli fiyat siz karar verene kadar geçici uygulanır. Admin → Müşteriler’de kanıtı kontrol edip **Onayla** veya **Reddet** deyin; reddedilirse Stripe aboneliği normal Pro fiyatına geçer (orantılama yapılmaz). Kanıtı sistem otomatik doğrulamaz.
- **Ücretsiz admin hesabı:** Admin → Genel Bakış → **Programı ücretsiz aç**. Admin olarak giriş yaptığınız hesaba süresiz Pro açılır (`admin_self_comp`). Bu hesap müşteri sayısına, sınıra ve gelire dahil edilmez.
- **Beni hatırla:** Giriş ve satın alma sayfasında. İşaretliyse oturum tarayıcı kapansa da açık kalır ve siteyi açınca doğrudan program açılır; işaretli değilse tarayıcı kapanınca çıkış yapılır.

## 13. Sahip hesabı, ilk 100 müşteri indirimi, otomatik ücret

Yeni dosyalar: `20261219030000_launch_offer.sql` ve `20261219040000_owner_admin.sql`. Yükledikten sonra `npx supabase db push` ve `npx supabase functions deploy billing` komutlarını tekrar çalıştırın.

- **Sahip hesabı:** `owner_admin.sql`, sizin e-postanızı otomatik olarak admin yapar ve ona süresiz ücretsiz Pro verir (müşteri sayılmaz). Kullanıcı zaten varsa hemen uygulanır, yoksa siteden bu e-postayla kaydolduğunuz anda uygulanır. Şifre hiçbir dosyada tutulmaz; kaydolurken kendiniz belirlersiniz. E-posta onayı açıksa önce gelen e-postayı onaylayın.
- **Admin paneli adresi:** Sitenin altındaki "Yönetici paneli" bağlantısı müşteriler görmesin diye kaldırıldı. Panele `https://SITENIZ/#admin` adresinden girin.
- **İlk müşteriler indirimi:** Admin → Fiyatlar → "İlk müşteriler indirimi" (varsayılan: ilk 100 müşteri, ilk 3 aylık ödeme %15). Stripe'ta tekrarlayan bir kupon (`ps-launch-15-3`) otomatik oluşturulur ve 3 ay sonra normal fiyata döner. Yalnızca aylık paketlere uygulanır, girişimci fiyatıyla birleşmez.
- **Deneme bitince ücret:** Stripe ödeme sayfası kartı satın alırken kaydeder (`payment_method_collection: always`), 7 günlük deneme bitince ilk ücreti otomatik çeker, sonra her ay/yıl yeniler. Havale seçen müşteri deneme bitince "ödeme bekliyor" durumuna geçer; parayı görünce "Havale alındı"ya basın.
- **Askıya alma / silme:** Askıya alınan müşterinin Stripe tahsilatı duraklatılır, tekrar etkinleştirilince devam eder. Silinen müşterinin aboneliği hemen iptal edilir.

## Kontrol listesi

- [ ] Kayıt ol → 7 günlük deneme başladı → indirme sayfası açıldı
- [ ] Rakip + ürün bağlantısı eklendi → "Fiyatları şimdi kontrol et" fiyatı okudu
- [ ] Ürüne alarm kuruldu → telefonda alarmlar açıldı → "Test alarmı gönder" telefona geldi
- [ ] Stripe test kartıyla (4242 4242 4242 4242) ödeme → hesap "aktif"
- [ ] Admin panelinde fiyat ve iletişim bilgisi değişti → sitede göründü
- [ ] Windows’ta "Bilgisayara indir" → exe açıldı → masaüstünde PriceScope simgesi
- [ ] İletişim formundan mesaj → Admin → Talepler’de göründü
- [ ] Girişimci indirimiyle başvuru → özet 22,99 $ → Admin’de Onayla/Reddet çalıştı
- [ ] Havale açıldı → ödeme sayfasında IBAN ve referans → "Havale alındı" ile hesap aktif
- [ ] "Programı ücretsiz aç" → program Pro olarak açıldı, Genel Bakış’ta müşteri sayılmadı

## 14. v6: Mağaza bağlama, şirket tavsiyeleri, admin kullanıcı adı

- **Mağazalarım sekmesi:** Müşteri Shopify / WooCommerce mağaza adresini ekler, "Ürünleri içe aktar" ile ürün adı, SKU ve fiyatı gelir (şifre / API anahtarı istenmez, yalnızca herkese açık ürün listesi okunur). Diğer platformlar kaydedilir, ürünler elle eklenir. Canlıda içe aktarma `store-import` fonksiyonu üzerinden yapılır:
  `supabase functions deploy store-import`
- **Şirket tavsiyeleri** artık plan özelliği (`startup`): Basic hariç tüm planlarda açık. Admin → Fiyatlar'da her plan için özellikler ve fiyat kartında görünen **ek özellik satırları** düzenlenebilir.
- **Admin girişi:** Normal Giriş ekranında e-posta yerine admin kullanıcı adı yazılır. Test modunda başlangıç bilgileri `Admin.123.!!` / `Adminazor102030`; ilk girişte Admin → Ayarlar'dan hem kullanıcı adını hem şifreyi değiştirin (şifrenin yalnızca özeti saklanır). Canlıda kullanıcı adı `admin_settings` tablosunda tutulur (`20261219050000_admin_username.sql`), şifre ise admin hesabınızın kendi Supabase şifresidir.
- Admin panelinin üstündeki **"Pro uygulamayı aç"** tuşu programı ücretsiz Pro hesabınızla açar.

## 15. v7: Yapay zekâ kotası, admin hatırlama, şifre gözü

- **Yapay zekâ:** (v9'da değişti, bkz. bölüm 17 — artık her şirketin kendi Gemini anahtarı kullanılır.)
- **Admin hatırlama:** "Beni hatırla" açıkken admin oturumu bu bilgisayarda kalır; tarayıcı şifreyi kaydetmeyi önerir ve giriş kutusu kullanıcı adınızla dolu gelir.
- **Yükle tuşu:** Tarayıcı destekliyorsa (Chrome / Edge) tek tıkla masaüstü uygulaması olarak kurulur; desteklemiyorsa Windows'ta `download/PriceScope-Setup.exe` indirilir. Kurulum dosyasını siteyle birlikte yayınlamak için: `cd desktop && ./build.sh https://alan-adiniz.com`
- Satın alma formunda şirket adı zorunlu, web sitesi linki isteğe bağlı.

Canlıya almak için: `supabase db push` ve `supabase functions deploy store-import billing stripe-webhook`

## 16. v8: Ülke indirimi, güvenlik düzeltmeleri

- **Türkiye indirimi:** Satın alma formunda ülke seçilir; Türkiye seçenler her ödemede %2 indirim alır (açılış ve girişimci indirimleriyle birlikte). Admin → Fiyatlar → "Ülke indirimi" bölümünden açılıp kapatılabilir, oran ve ülke değiştirilebilir. Ülke müşterinin kendi beyanıdır.
- **Güvenlik:** Fiyat okuma ve mağaza içe aktarma artık yönlendirmeleri tek tek kontrol eder (iç ağ adreslerine yönlendirme engellenir). Rakip sayısı plan sınırı sunucuda da uygulanır.
- **Akıllı Fiyatlama:** "Altına in" artık gerçekten rakibin altında, "Eşitle" rakibin üstüne çıkmaz (eski 5'e yuvarlama kaldırıldı).

Canlıya almak için: `supabase db push` ve `supabase functions deploy billing check-prices store-import stripe-webhook`

## 17. v9: Yapay zekâ = her şirketin kendi Google Gemini anahtarı

- Asistan, AI rapor ve girişimci AI analizi artık **Google Gemini** ile çalışır. Her şirket kendi ücretsiz anahtarını (aistudio.google.com/apikey) uygulamada asistan penceresinden veya "Paket ve ödeme" sayfasından girer.
- Anahtar yalnızca müşterinin tarayıcısında saklanır ve tarayıcıdan doğrudan Google'a gider. PriceScope sunucuları ve sizin anahtarlarınız hiç kullanılmaz; sunucudaki eski `ai-agent` fonksiyonu kaldırıldı.
- Canlı projede eski fonksiyonu ve anahtarı silin:
  `supabase functions delete ai-agent` ve `supabase secrets unset ANTHROPIC_API_KEY AI_DAILY_LIMIT`
- Anahtar eklenmemişse asistan basit sorulara hazır cevaplar vermeye devam eder.

## 18. Canlı kurulum (yapıldı)

- **Supabase projesi:** `pricescope` (Frankfurt, eu-central-1), adres `https://ywqpeawizntolifjddud.supabase.co`. Tüm tablolar, güvenlik kuralları ve fonksiyonlar (`billing`, `check-prices`, `store-import`, `push-test`, `stripe-webhook`, `admin-login`) kuruldu.
- **Otomatik fiyat kontrolü:** her 15 dakikada bir çalışır (pg_cron). Anahtarı veritabanının dışarıya kapalı bölümünde rastgele üretildi; ayrıca bir şey girmeniz gerekmez.
- **Site:** `web/config.js` bu projeye bağlı. Claude önizlemesinde site test modunda kalır, gerçek veriye dokunmaz.
- **Sahip / admin hesabı:** Canlı sitede kendi e-postanızla **satın al / kayıt ol** yapın, gelen e-postadaki bağlantıyla doğrulayın. Doğrulanınca hesabınız otomatik olarak admin + sınırsız ücretsiz Pro olur. Admin paneline Giriş ekranında kullanıcı adı `Admin.123.!!` ve **kendi hesap şifrenizle** girersiniz; ilk girişte Ayarlar'dan kullanıcı adını değiştirin.
- **Henüz sizin eklemeniz gerekenler (isteğe bağlı):**
  - Gerçek ödeme için Stripe: Supabase → Edge Functions → Secrets → `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`; Stripe'ta webhook adresi `https://ywqpeawizntolifjddud.supabase.co/functions/v1/stripe-webhook`. Bunlar olmadan müşteriler sadece 7 günlük ücretsiz denemeyi başlatabilir.
  - Telefon alarmları için VAPID anahtarları (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` secret + `config.js` içine public anahtar).
  - E-posta: Supabase'in kendi e-posta servisi saatte birkaç e-postayla sınırlıdır. Çok kayıt bekliyorsanız Authentication → Emails → SMTP'den kendi e-posta servisinizi bağlayın.
  - Authentication → URL Configuration → Site URL'yi yayınlanan site adresi yapın (doğrulama e-postasındaki bağlantı oraya gider).

## 19. v10: Ekip, piyasa analizi, raporlar, izleme durumu, API

**Yayın sırası önemlidir:** önce veritabanı, sonra fonksiyonlar, en son site (site yeni tabloları bekler; eski site yeni veritabanıyla çalışmaya devam eder).

```bash
npx supabase db push
```

```bash
npx supabase functions deploy check-prices billing push-test api
```

Sonra `main` dalına gönderin; site otomatik yayınlanır.

- **Ekip:** Hesap sahibi veya yönetici, Ekip sayfasından davet bağlantısı oluşturur ve kendisi gönderir (tek kullanım, 7 gün, yalnızca o e-posta). Roller: yönetici, analist, izleyici. Kurallar veritabanında uygulanır. Üye sayısı Admin → Fiyatlar'dan değişir (varsayılan Basic 1, Growth 3, Pro 10).
- **Para birimi:** Başka para birimindeki rakip fiyatları Avrupa Merkez Bankası kuruyla çevrilir; kur ve tarihi fiyatla birlikte saklanır. Kur yoksa fiyat karşılaştırılmaz. Yalnızca kurdan kaynaklanan değişim alarm çalmaz.
- **Ürün eşleştirme:** Ürüne barkod girilirse ve rakip sayfadaki barkod farklıysa fiyat kullanılmaz ("Farklı ürün").
- **E-posta bildirimleri (isteğe bağlı):** https://resend.com hesabı açıp alan adınızı doğrulayın, sonra:
  `npx supabase secrets set RESEND_API_KEY=... EMAIL_FROM="PriceScope <bildirim@alanadiniz.com>"`
  Anahtar yoksa program bunu müşteriye açıkça söyler.
- **Şifremi unuttum:** Supabase → Authentication → URL Configuration'da Site URL ve Redirect URLs alanlarına sitenizin adresini ekleyin.
- **İndirim kodları, duyuru, sistem durumu:** Admin panelinde yeni sekmeler. Kodlar yalnızca aylık ödemede geçerlidir.
- **API:** API özelliği olan paketlerde Ayarlar sayfasından anahtar alınır (dakikada en çok 60 istek).


## 20. Karanlık mod: komuta merkezi

Karanlık modda program, holografik çekirdekli bir komuta merkezi olarak açılır (Komuta Merkezi, Yapay Zekâ Asistanı, Piyasa Haritası, Karar Merkezi). Açık mod değişmez. Dosyalar: `web/hud.css`, `web/hud.js`, `web/core-hud.js`, `web/i18n-v8.js`. Ekrandaki her sayı ve adım gerçek veridir; yapay zekâ için müşterinin kendi Gemini anahtarı gerekir.

### Testler

```bash
node --test tests/*.test.js
```

```bash
deno test -A supabase/tests/
```

```bash
supabase/tests/run_db_tests.sh
```

## 22. Shopify ile aylık ödeme

Yayın sırası: `supabase db push`, sonra `supabase functions deploy billing check-prices shopify-webhook`, en son site.

1. Shopify'da her paket için bir ürün oluşturun, ürüne aylık abonelik planı ekleyin (ör. Shopify Subscriptions uygulaması). Mağaza şifresiz, herkese açık olmalı.
2. Shopify → Ayarlar → Bildirimler → Webhook'lar: "Order payment" ve "Refund create" için JSON biçiminde `https://PROJE-REF.supabase.co/functions/v1/shopify-webhook` adresini ekleyin.
3. Admin → Ödeme hesabı → Shopify: ürün bağlantılarını ve aynı sayfadaki imza anahtarını girin, **Kontrol et ve kaydet**.

- Ödeme, Shopify müşteri numarası veya e-posta ile hesaba bağlanır. Farklı e-postayla ödeyen müşteri sipariş numarasıyla kendisi bağlayabilir; eşleşmeyenler Talepler'e düşer.
- Her ödeme hesabı bir dönem uzatır. Dönem bitince 3 gün beklenir, ödeme gelmezse hesap kilitlenir. Tam iade erişimi kapatır.
- Mağazanın diğer siparişleri kaydedilmez.

## 21. Demo sürümü

`demo/build.sh KLASÖR` komutu, `web/` klasöründen örnek verili bir demo üretir. Sunucuya bağlanmaz, ücret almaz, gerçek veri içermez.

## 23. Cloudflare Pages ve kendi alan adı

Ücretsiz adres: `pricescope.pages.dev`. Kendi alan adı bağlanınca Cloudflare projesinde `DOMAIN=pricescope.com.tr` ortam değişkeni eklenir.

Site, alan adı için `deploy/build-site.sh` ile derlenir (GitHub Pages ticari siteler için uygun değildir).

1. Alan adını `.tr` kayıt kuruluşlarından birinden alın.
2. https://dash.cloudflare.com → **Add a site** → `pricescope.com.tr`. Verilen iki ad sunucusunu (nameserver) alan adını aldığınız firmanın paneline yazın.
3. Cloudflare → **Workers & Pages → Pages → Connect to Git** → `PriceScope` deposu, dal `main`. Build command: `bash deploy/build-site.sh dist`, output: `dist`.
4. Aynı projede **Custom domains** → `pricescope.com.tr` ve `www.pricescope.com.tr`.
5. Supabase → Authentication → URL Configuration: Site URL ve Redirect URLs = `https://pricescope.com.tr`.
6. https://search.google.com/search-console → **Alan** türünde `pricescope.com.tr` ekleyip DNS ile doğrulayın, **Site haritaları** bölümüne `https://pricescope.com.tr/sitemap.xml` yazın.
7. `web/privacy.html` ve `web/terms.html` içindeki köşeli parantezli alanları doldurun.
8. Yeni adres açıldıktan sonra eski GitHub adresini yenisine yönlendirin.

## 24. Hata düzeltmeleri (25 Aralık)

Yayın sırası: `supabase db push`, hemen ardından `supabase functions deploy check-prices shopify-webhook store-import`, en son site.
Fiyat kontrolü bir çalışmada en çok 90 saniye okur; kalan bağlantılar sıradaki çalışmada (15 dakika sonra) devam eder.

## 25. 25 Aralık hata testi

- Havale ile ödeyenlerin süresi de bitince (3 gün ek süreyle) erişim kapanır; yönetici "Ödeme geldi" ile yeni dönemi onaylar (`20261226000000_transfer_periods.sql`).
- Askıdan çıkarılan hesap, gerçekten ödenmiş süresi yoksa ücretsiz açılmaz (`billing`).
- Giriş hataları ayrıldı: yanlış şifre, çok fazla deneme, bağlantı yok (`admin-login`, `web/api.js`).
- Ürün, rakip ve alarm formları hatada açık kalır; `https://` yazılmamışsa eklenir.
- **Müşterilere şifre sıfırlama e-postası gitmesi için** Supabase → Authentication → SMTP bölümüne bir e-posta hizmeti (ör. Resend, Brevo) bağlanmalıdır. Supabase'in hazır servisi yalnızca proje ekibinin adreslerine gönderir.
