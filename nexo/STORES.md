# NEXO'yu mağazalara koyma

Uygulamalar `.github/workflows/nexo-apps.yml` ile her değişiklikte derlenir ve gerçekten açılıp sınanır.
Dosyalar: GitHub, Actions, "NEXO apps", son çalıştırma, en alttaki "Artifacts".

| Platform | Dosya | Durum |
| --- | --- | --- |
| Windows | `NEXO-1.0.0-win-x64.exe` | Kurulur. İmzasız olduğu için Windows "tanınmayan uygulama" uyarısı verir. |
| macOS | `NEXO-1.0.0-mac-universal.dmg` | Kurulur. İlk açılışta Sistem Ayarları, Gizlilik ve Güvenlik, "Yine de Aç" gerekir. |
| Android | `app-debug.apk` / `app-release.aab` | apk telefonda denemek için, aab Google Play için (imza ister). |
| iPhone, iPad | – | Apple, ücretli hesap olmadan telefona kurulacak dosya üretilmesine izin vermez. |

## Sizin açmanız gereken hesaplar

1. **Apple Developer Program**, yıllık 99 USD: developer.apple.com. App Store ve uyarısız macOS sürümü için.
2. **Google Play Console**, bir kez 25 USD: play.google.com/console. Yeni kişisel hesaplarda Google, yayından önce en az 12 kişiyle 14 günlük kapalı test ister. Şirket hesabında bu yoktur.
3. **Windows kod imzalama sertifikası** (isteğe bağlı): uyarıyı kaldırır. Microsoft Store'a koymak da bir yoldur.

## Yayından önce verilecek kararlar

- **Ad:** "Nexo" adında tanınmış bir kripto şirketi ve onun App Store ile Google Play uygulaması var. Mağaza adı benzersiz olmalı ve marka itirazı gelebilir. Farklı veya ayırt edici bir ad seçin, bir marka araştırması yaptırın.
- **Uygulama kimliği:** Şu an `com.nexobusiness.app`. İlk yayından sonra değiştirilemez. Ad değişecekse önce o değişmeli (`capacitor.config.ts`, `desktop/package.json`, `android/app/build.gradle`, Xcode projesi).

## Ödeme kuralı

Apple ve Google, dijital aboneliğin uygulama içinde Shopify ile satılmasına ve oraya yönlendirilmesine genel olarak izin vermez.
Bu yüzden iPhone ve Android uygulamasında fiyat, satın alma düğmesi ve Shopify bağlantısı yoktur; planı olan müşteri giriş yapıp kullanır.
Satış web sitesinden ve Windows/macOS uygulamasından yürür. Apple'ın işletmelere yönelik uygulamalar için olan kuralına (3.1.3) dayanır,
son sözü inceleme ekibi söyler. Apple isterse uygulama içi satın alma ayrıca eklenmelidir; o satışlardan Apple pay alır.

## Mağaza formları için bilgiler

- Gizlilik politikası: https://mert758.github.io/PriceScope/nexo/privacy (şablonu tamamlayın, avukata inceletin)
- Destek adresi: https://mert758.github.io/PriceScope/nexo/contact
- Hesap silme (iki mağaza da ister): uygulamada Ayarlar, Verileriniz, "Hesabımı sil"
- Toplanan veriler: ad, e-posta, işletme kayıtları (finansal bilgi), fiş fotoğrafları, sorular. Hepsi hesaba bağlı, yalnızca uygulamanın çalışması için. Takip ve reklam yok.
- İnceleme için: "Canlı demoyu aç" hesapsız çalışır. Ayrıca deneme hesabı verin.
- Kategori: İş. Diller: Türkçe, İngilizce, Almanca, İspanyolca, Arapça.

## İmzalama

Hesaplar açılınca şu değerler GitHub'da Settings, Secrets and variables, Actions bölümüne girilir; sohbete yazılmaz:

- Android: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`
- macOS: `MAC_CERTIFICATE` (Developer ID, base64), `MAC_CERTIFICATE_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`
- Windows: `WINDOWS_CERTIFICATE` (base64), `WINDOWS_CERTIFICATE_PASSWORD`

App Store'a gönderim adımı, Apple hesabı açılınca eklenir; o olmadan sınanamaz.
