# NEXO: kurulum özeti

Demo hemen çalışır, hesap veya anahtar gerekmez:

```bash
cd nexo
npm install
npm run dev
```

Tarayıcıda http://127.0.0.1:5173/demo adresini açın.

## Canlı sistem

- Adres: https://mert758.github.io/PriceScope/nexo/ (`main` dalına her gönderimde yayınlanır)
- Veritabanı: Supabase projesi `yyihqblbiipwvbvsowlg`. Tablolar ve sunucu fonksiyonları kurulu.

## Sizin yapmanız gerekenler

1. **Yönetici olun**: Sitede kaydolun, sonra Supabase'te bu projenin SQL Editor'ünde çalıştırın:
   ```sql
   update public.users set platform_role = 'admin' where email = 'siz@ornek.com';
   ```
   Yönetim paneli: https://mert758.github.io/PriceScope/nexo/admin
2. **Shopify ile ödeme** (Yönetim, Ödeme yöntemi):
   1. Shopify'da Başlangıç, Büyüme ve Profesyonel için birer ürün açın. Her birine aylık abonelik planı ekleyin, örneğin ücretsiz Shopify Subscriptions uygulamasıyla.
   2. Shopify'da Ayarlar, Bildirimler, Webhook'lar bölümünde iki webhook oluşturun: "Order payment" ve "Refund create", biçim JSON. Adres panelde yazıyor.
   3. Üç ürün bağlantısını ve aynı sayfadaki imza anahtarını panele yapıştırıp "Denetle ve kaydet"e basın.
   4. "Test siparişlerini de kabul et"i açıp bir test siparişi verin. Satışa başlamadan önce kapatın.
3. **İletişim bilgileri** (Yönetim, İletişim bilgileri): Girdikleriniz her sayfanın altında görünür.
4. **Parola sıfırlama e-postaları**: Supabase, Authentication, URL Configuration bölümünde Site URL olarak `https://mert758.github.io/PriceScope/nexo/`, Redirect URLs olarak `https://mert758.github.io/PriceScope/nexo/**` girin. Başkalarına e-posta gidebilmesi için ayrıca bir SMTP sağlayıcısı ekleyin.
5. **E-posta onayı (isteğe bağlı)**: SMTP çalışınca Edge Functions, Secrets bölümüne `EMAIL_CONFIRMATION` = `on` ekleyin.
6. **Sizin yapay zekâ anahtarınız (isteğe bağlı)**: Aynı yere `ANTHROPIC_API_KEY` ekleyin. Müşteriler kendi hesaplarını Ayarlar, Yapay zekâ hesapları bölümünden bağlar; o sorular sizin hesabınızı kullanmaz.

Gizli anahtarları asla web sitesi dosyalarına veya sohbete yazmayın.

İlk ödeyen müşteriden önce: koşullar ve gizlilik metinleri şablondur, tamamlatıp bir avukata inceletin; veritabanı yedeklemesini ayarlayın.
