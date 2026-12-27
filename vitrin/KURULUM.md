# Vitrin

Web sitesi, talep formu ve yönetim paneli. Sitede satın alma yok; ziyaretçi "Bize ulaşın" ile talep gönderir.

- `site/`: Cloudflare Pages'e yüklenen dosyalar (derleme yok). Marka adı `config.js`, metinler `core.js`, görünüm `style.css`.
- `supabase/`: veritabanı (`vitrin` projesi, ref `tbtdmpqnmgtrscqzqpsv`).
- Fiyatlar ve WhatsApp numarası panelde, **Ayarlar** bölümünden değişir. Fiyat değişirse `config.js` içindeki yedek fiyatları da güncelleyin.

## Mağaza sahibi ekleme

Supabase → SQL Editor (şifre en az 10 karakter):

```sql
select public.add_staff('kullaniciadi', 'sifre', 'store');
```

Mağaza sahibi yalnızca panelde kendisine açılan talepleri görür, değiştiremez. Her şeyi görüp yönetecekse `'store'` yerine `'owner'` yazın.
Erişimi kaldırma: `delete from auth.users where email = 'kullaniciadi@panel.invalid';`

## Testler

- `bash supabase/tests/run.sh`: kimin neyi görebildiği (yerel Postgres)
- `node tests/site.test.js`: sayfalar gerçek tarayıcıda
