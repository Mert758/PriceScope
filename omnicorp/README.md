# OmniCorp AI

**One Command. An Entire Company.** Tek bir komutu 20 departmana dağıtan, bağımlılık sırasına göre çalıştıran, çelişkileri bulan ve tek rapor üreten şirket işletim sistemi.

PriceScope'tan tamamen bağımsızdır: kendi klasörü, kendi veritabanı ve kendi paketleri vardır.

## Nasıl çalışır?

1. Komut yazılır (İngilizce veya Türkçe). Kural motoru amacı, bütçe, ülke, süre gibi bilgileri ve ilgili departmanları belirler.
2. Her departman için görev ve bağımlılıklar oluşur. Bağımsız görevler paralel çalışır.
3. Her departman kendi kayıt defterini (ör. Finans: aylık defter, Satış: fırsatlar), diğer departmanların bulgularını ve şirket belgelerini kullanır.
4. Kalite kontrolü eksik bilgi, çelişen rakam, tekrar ve dayanaksız AI sayılarını işaretler. Pazarlama ile Finans bütçede anlaşamazsa ek açıklama görevi açılır; çözülmezse karar size sorulur.
5. Sonuç tek rapordur (PDF ve DOCX). Her bulgunun kaynağı yazılıdır: verinizden, hesaplanmış, belge, varsayım, genel öneri veya AI.

| Klasör | İçerik |
|---|---|
| `src/` | Arayüz: React, TypeScript, Tailwind |
| `supabase/functions/_shared/engine/` | Kural motoru ve 20 departman. Sunucu ve arayüz aynı kodu kullanır |
| `supabase/functions/` | `orchestrator` (iş akışı), `knowledge` (belgeler), `ai` (model bağlantısı) |
| `supabase/migrations/` | Tablolar, satır düzeyi güvenlik, yetkiler |
| `tests/` | Motor testleri ve gerçek veritabanıyla entegrasyon testleri |

## İki görünüm

- **Koyu mod (NEXUS, varsayılan):** `src/nexus/`. Holografik çekirdek, canlı akış, şirket haritası, asistan, karar merkezi ve analiz. Çekirdeğin 20 segmenti 20 departmandır ve görevlerin gerçek durumunu gösterir.
- **Açık mod:** klasik arayüz (`src/pages/`). Hesap menüsünden geçiş yapılır; seçim tarayıcıda saklanır.

Sesli komut tarayıcının kendi konuşma tanımasını kullanır (Chrome, Edge, Safari); ses, tarayıcı üreticisinin hizmetine gidebilir.

## Web sitesi

Sayfalar: ana sayfa (`#/`), şirket durumu (`#/status`), giriş (`#/login`), yönetici girişi (`#/admin`), gizlilik (`#/privacy`), koşullar (`#/terms`). Metinler `src/office/copy.ts` içinde. Yasal metinler başlangıç metnidir, satıştan önce bir uzmana inceletin.

**Şirket durumu** (`engine/status.ts`, `components/CompanyStatus.tsx`) uygulamada ve sitede aynıdır: neler var, neler yok, olup bitenler, yaklaşan tarihler ve günlük/haftalık/aylık rapor.

`src/office/`: 20 departmanın küçük insanlar olarak yaşadığı ofis katı (Türkçe ve İngilizce). Komutlar ziyaretçinin tarayıcısında, kurgusal NOVATECH verisiyle çalışır; sunucu gerekmez.

- **Birime tıklayınca görev verilir.** Her departmanın somut çıktı üreten hazır işleri vardır (`engine/jobs.ts`): teklif, iş ilanı, ödeme hatırlatması, sipariş önerisi, nakit tahmini gibi. Sitede kayıtlar ve görevler yalnızca ziyaretçinin tarayıcısında durur; uygulamada veritabanına yazılır.
- Hazır işlerin dışındaki serbest yazılar (ör. "doğum günü mektubu yaz") için AI modeli gerekir.
- `npm run build:site` yalnızca siteyi `dist-site/` klasörüne derler (veritabanı yokken yayınlamak için).
- `npm run build` ise `.env.local` doluysa site, giriş ve uygulamayı birlikte derler.
- Giriş yapanlar aynı katı **Office floor** sayfasında görür; orada masaya oturanlar şirketin gerçek görevlerini yapanlardır.

## Bilgisayarda çalıştırma

Gerekenler: Node.js 22.18+ ve Docker.

```bash
cd omnicorp
npm install
npm run db:start                                   # ANON_KEY değerini yazar
cp .env.example .env.local                         # VITE_SUPABASE_ANON_KEY alanını doldurun
cp supabase/functions/.env.example supabase/functions/.env
npm run functions                                  # ayrı bir terminalde
npm run dev                                        # http://localhost:5173
```

Hesap açın ve **Open the demo company** ile kurgusal NOVATECH şirketini deneyin.

## Yayınlama

1. supabase.com'da **yeni** bir proje açın (PriceScope projesini kullanmayın).
2. `npx supabase login`, `npx supabase link --project-ref <ref>`, `npx supabase db push`, `npx supabase functions deploy`
3. Authentication ayarlarında **Confirm email** açık olsun. Davetler e-posta adresine göre çalışır; bu ayar kapalıysa biri başkasının adresiyle kayıt olup daveti kabul edebilir.
4. Authentication → URL Configuration: sitenizin adresini ekleyin.
5. `.env.local` dosyasına yeni projenin adresini ve anon anahtarını yazın, `npm run build` çalıştırın, `dist/` klasörünü herhangi bir statik sunucuya yükleyin.
6. `npx supabase secrets set APP_ORIGIN=https://siteniz.com`

## Üyelik, ödeme ve yönetici

- Her yeni hesap bir deneme süresiyle başlar (varsayılan 14 gün). Süre bitince her şey okunabilir kalır, değişiklik yapılamaz.
- **Yönetici olmak:** Kaydolun, sonra Supabase SQL Editor'de çalıştırın: `insert into platform_admins select id from users where email = 'siz@ornek.com';` Panel: `#/admin`.
- **Shopify:** Yönetim → Ödeme yöntemi. Her plan için aylık abonelikli bir ürün açın, bağlantılarını ve webhook imza anahtarını yapıştırın. "Order payment" ve "Refund create" webhook'larının adresi panelde yazar. Her ödeme hesabı bir ay açar, tam iade kapatır. Gecikmeli yenilemeye 3 gün tanınır. Uygulama anahtarı gerekmez.
- **Kendi yapay zekâ hesabı:** Her departman kendi Anthropic, OpenAI, Google (metin) veya ElevenLabs (ses) hesabını kullanabilir. Anahtarlar Supabase Vault'ta şifreli durur, tarayıcıya yalnızca son dört karakter gider.
- **Tanıtım turu** ilk girişte bir kez açılır, atlanabilir ve hesap menüsünden yeniden başlatılabilir.

## Ortam değişkenleri

| Değişken | Yer | Açıklama |
|---|---|---|
| `VITE_SUPABASE_URL` | `.env.local` | Proje adresi (herkese açık) |
| `VITE_SUPABASE_ANON_KEY` | `.env.local` | Anon anahtarı (herkese açık). Service role anahtarını asla buraya yazmayın |
| `APP_ORIGIN` | Supabase secrets | Fonksiyonları çağırabilecek site. Boşsa her site |
| `ALLOW_PRIVATE_AI_ENDPOINTS` | Supabase secrets | `true` ise AI adresi yerel ağda olabilir. Yalnızca her şeyi kendiniz barındırıyorsanız açın |

`SUPABASE_URL`, `SUPABASE_ANON_KEY` ve `SUPABASE_SERVICE_ROLE_KEY` fonksiyonlara Supabase tarafından verilir.

## Yerel AI modeli (isteğe bağlı)

AI settings sayfasında Ollama adresini ve model adını girin, bağlantıyı kontrol edin, AI'yı açın. Supabase bulutu bilgisayarınızdaki `localhost` adresine ulaşamaz; güvenli bir tünel veya kendi sunucunuz gerekir. Yerelde Docker ile çalışırken adres genellikle `http://host.docker.internal:11434` olur.

- 20 departman tek modeli, farklı talimatlarla kullanır. Net komutlarda departman seçimi için modele sorulmaz; aynı soru önbellekten yanıtlanır.
- Hesaplamaları her zaman kurallar yapar. AI yalnızca yorum ekler; girdide olmayan sayılar işaretlenir.
- Model kapalıysa veya hata verirse iş kural tabanlı sürer ve rapor bunu yazar.

## Testler

```bash
npm test                  # motor (veritabanı gerekmez)
npm run test:integration  # db:start ve functions çalışırken
# Entegrasyon testi için supabase/functions/.env dosyasına yerel vekil sunucu adresi de gerekir:
# AI_MOCK_URL=http://host.docker.internal:4910
# SHOPIFY_MOCK_URL=http://host.docker.internal:4910
npm run build             # tip kontrolü ve derleme
```

## Bilinen sınırlar

- **Dış işlemler yapılmaz.** E-posta, ödeme, satın alma, yayınlama için onay kaydı tutulur; bir servise bağlı değildir, onaydan sonra adımı siz yaparsınız.
- **İnternette araştırma yapılmaz.** Pazar bilgisi yalnızca kayıtlarınızdan ve belgelerinizden gelir.
- Arayüz ve raporlar İngilizcedir; komutlar İngilizce ve Türkçe anlaşılır.
- Para birimleri çevrilmez. Farklı para birimi yazılırsa tutar size sorulur.
- Taranmış (resim) PDF'ler okunmaz. PDF çıktısı Latin, Kiril ve Yunan harflerini destekler; Çince ve Japonca için DOCX kullanın.
- Hukuk ve vergi çıktıları kontrol listesidir; uzman incelemesi gerekir.
