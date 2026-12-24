# RevenueOS: kurulum özeti

Demo hemen çalışır, hesap veya anahtar gerekmez:

```bash
cd revenueos
npm install
npm run dev
```

Tarayıcıda http://127.0.0.1:5173/demo adresini açın.

## Canlı sistem

- Adres: https://mert758.github.io/PriceScope/revenueos/ (`main` dalına her gönderimde PriceScope ile birlikte yayınlanır)
- Veritabanı: Supabase'te `revenueos` projesi (PriceScope'tan ayrı). Tablolar ve dört sunucu fonksiyonu kurulu.

## Sizin yapmanız gerekenler

1. **Yönetici olun**: Sitede kaydolun, sonra Supabase'te `revenueos` projesinin SQL Editor'ünde çalıştırın:
   ```sql
   update public.users set platform_role = 'admin' where email = 'siz@ornek.com';
   ```
   Yönetim paneli: https://mert758.github.io/PriceScope/revenueos/admin
2. **Parola sıfırlama e-postaları**: Supabase, Authentication, URL Configuration bölümünde Site URL olarak `https://mert758.github.io/PriceScope/revenueos/`, Redirect URLs olarak `https://mert758.github.io/PriceScope/revenueos/**` girin. Başkalarına e-posta gidebilmesi için ayrıca bir SMTP sağlayıcısı ekleyin.
3. **E-posta onayı (isteğe bağlı)**: SMTP çalışınca Edge Functions, Secrets bölümüne `EMAIL_CONFIRMATION` = `on` ekleyin. O zamana kadar hesaplar onaysız açılır.
4. **Yapay zekâ (sonra)**: Aynı yere `ANTHROPIC_API_KEY` ekleyin. Anahtar yokken yerleşik analiz yanıt verir ve bunu açıkça söyler.
5. **Ödeme (en son)**: `SITE_URL` (`https://mert758.github.io/PriceScope/revenueos`), `STRIPE_SECRET_KEY` ve `STRIPE_WEBHOOK_SECRET` ekleyin. Webhook ayrıntıları README'de. Önce Stripe test anahtarlarıyla deneyin.

Gizli anahtarları asla web sitesi dosyalarına veya sohbete yazmayın.

İlk ödeyen müşteriden önce: koşullar ve gizlilik metinleri şablondur, tamamlatıp bir avukata inceletin; şirket bilgilerini girin; veritabanı yedeklemesini ayarlayın.
