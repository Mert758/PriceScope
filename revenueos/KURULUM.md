# RevenueOS: kurulum özeti

Demo hemen çalışır, hesap veya anahtar gerekmez:

```bash
cd revenueos
npm install
npm run dev
```

Tarayıcıda http://127.0.0.1:5173/demo adresini açın.

## Yayına alma

1. **Supabase**: PriceScope'tan ayrı, yeni bir proje açın. Ardından:
   ```bash
   npx supabase login
   npx supabase link --project-ref PROJE-REF
   npx supabase db push
   npx supabase functions deploy
   ```
2. **Giriş ayarları** (Supabase paneli, Authentication): site adresinizi ve `https://alan-adiniz/**` yönlendirmesini girin, "Confirm email" açık kalsın, en kısa parola 10 olsun. E-postalar için bir SMTP sağlayıcısı ekleyin; Supabase kendi başına saatte yalnızca birkaç e-posta gönderir.
3. **Web sitesi**: `.env.example` dosyasını `.env.production.local` olarak kopyalayıp doldurun, `npm run build` çalıştırın, `dist/` klasörünü Vercel, Netlify veya Cloudflare Pages'e yükleyin.
4. **Yönetici olun**: Kendi sitenizde kaydolun, sonra Supabase SQL Editor'da çalıştırın:
   ```sql
   update public.users set platform_role = 'admin' where email = 'siz@ornek.com';
   ```
   Yönetim paneli: `/admin`
5. **Yapay zekâ (sonra)**: `npx supabase secrets set ANTHROPIC_API_KEY=...`. Anahtar yokken yerleşik analiz yanıt verir ve bunu açıkça söyler.
6. **Ödeme (en son)**: `npx supabase secrets set SITE_URL=... STRIPE_SECRET_KEY=... STRIPE_WEBHOOK_SECRET=...`. Webhook ayrıntıları README'de. Önce Stripe test anahtarlarıyla deneyin.

Gizli anahtarları asla web sitesi dosyalarına veya sohbete yazmayın.

İlk ödeyen müşteriden önce: koşullar ve gizlilik metinleri şablondur, tamamlatıp bir avukata inceletin; şirket bilgilerini girin; veritabanı yedeklemesini ayarlayın.
