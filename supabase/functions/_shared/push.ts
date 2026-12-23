// Web Push ("phone alarms"): encrypts with VAPID keys, sends with fetch,
// removes subscriptions the phone has revoked (404/410).
import webpush from "npm:web-push@3.6.7";
import { admin } from "./db.ts";

const PUB = Deno.env.get("VAPID_PUBLIC_KEY") || "";
const PRIV = Deno.env.get("VAPID_PRIVATE_KEY") || "";
const SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:info@pricescope.app";

export const pushReady = () => !!(PUB && PRIV);

export type PushMsg = { title: string; body: string; url?: string; tag?: string };

type SubRow = { id: number; endpoint: string; p256dh: string; auth: string };

export async function sendPush(accountId: string, msg: PushMsg): Promise<{ sent: number; failed: number }> {
  if (!pushReady()) return { sent: 0, failed: 0 };
  const { data: subs } = await admin.from("push_subscriptions").select("id,endpoint,p256dh,auth").eq("account_id", accountId);
  let sent = 0, failed = 0;
  for (const s of (subs || []) as SubRow[]) {
    try {
      const req = webpush.generateRequestDetails(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ ...msg, url: msg.url || "/#app" }),
        { vapidDetails: { subject: SUBJECT, publicKey: PUB, privateKey: PRIV }, TTL: 3600, urgency: "high" },
      );
      const r = await fetch(req.endpoint, { method: req.method, headers: req.headers as Record<string, string>, body: req.body as BodyInit });
      if (r.status === 404 || r.status === 410) {
        await admin.from("push_subscriptions").delete().eq("id", s.id);
        failed++;
      } else if (r.ok) sent++;
      else failed++;
    } catch (e) {
      console.error("push", (e as Error).message);
      failed++;
    }
  }
  return { sent, failed };
}

// Short alarm texts in the customer's language
const T: Record<string, Record<string, string>> = {
  tr: { gone: "{prod} artık {comp} mağazasında satışta değil", avg: "{prod}: fiyatınız {from}, piyasa ortalamasının ({to}) üzerine çıktı", digest: "Son 24 saatte {n} fiyat bildirimi", digestH: "Günlük özet", alarm: "Fiyat alarmı", change: "Fiyat değişti", below: "{prod}: {comp} fiyatı {to} oldu (alarm: {lim} altı)", move: "{comp}: {prod} {from} → {to}", undercut: "{comp}, {prod} için sizden ucuz: {to}", test: "Test alarmı: telefon alarmları çalışıyor ✓" },
  en: { gone: "{prod} is no longer available at {comp}", avg: "{prod}: your price {from} is now above the market average ({to})", digest: "{n} price alerts in the last 24 hours", digestH: "Daily summary", alarm: "Price alarm", change: "Price changed", below: "{prod}: {comp} is now {to} (alarm: under {lim})", move: "{comp}: {prod} {from} → {to}", undercut: "{comp} is cheaper than you on {prod}: {to}", test: "Test alarm: phone alarms are working ✓" },
  de: { gone: "{prod} ist bei {comp} nicht mehr verfügbar", avg: "{prod}: Ihr Preis {from} liegt jetzt über dem Marktdurchschnitt ({to})", digest: "{n} Preismeldungen in den letzten 24 Stunden", digestH: "Tagesübersicht", alarm: "Preisalarm", change: "Preis geändert", below: "{prod}: {comp} jetzt {to} (Alarm: unter {lim})", move: "{comp}: {prod} {from} → {to}", undercut: "{comp} ist bei {prod} günstiger als Sie: {to}", test: "Testalarm: Handy-Alarme funktionieren ✓" },
  fr: { gone: "{prod} n’est plus disponible chez {comp}", avg: "{prod} : votre prix {from} dépasse la moyenne du marché ({to})", digest: "{n} alertes de prix en 24 heures", digestH: "Résumé du jour", alarm: "Alerte prix", change: "Prix modifié", below: "{prod} : {comp} est à {to} (alerte : sous {lim})", move: "{comp} : {prod} {from} → {to}", undercut: "{comp} est moins cher que vous sur {prod} : {to}", test: "Alerte test : les alertes mobiles fonctionnent ✓" },
  es: { gone: "{prod} ya no está disponible en {comp}", avg: "{prod}: tu precio {from} supera la media del mercado ({to})", digest: "{n} alertas de precio en las últimas 24 horas", digestH: "Resumen diario", alarm: "Alarma de precio", change: "Precio cambiado", below: "{prod}: {comp} ahora {to} (alarma: menos de {lim})", move: "{comp}: {prod} {from} → {to}", undercut: "{comp} es más barato que tú en {prod}: {to}", test: "Alarma de prueba: las alarmas del móvil funcionan ✓" },
  it: { gone: "{prod} non è più disponibile da {comp}", avg: "{prod}: il tuo prezzo {from} supera la media del mercato ({to})", digest: "{n} avvisi di prezzo nelle ultime 24 ore", digestH: "Riepilogo giornaliero", alarm: "Allarme prezzo", change: "Prezzo cambiato", below: "{prod}: {comp} ora a {to} (allarme: sotto {lim})", move: "{comp}: {prod} {from} → {to}", undercut: "{comp} costa meno di te su {prod}: {to}", test: "Allarme di prova: gli allarmi sul telefono funzionano ✓" },
  ru: { gone: "{prod} больше нет в наличии у {comp}", avg: "{prod}: ваша цена {from} выше средней по рынку ({to})", digest: "{n} ценовых уведомлений за 24 часа", digestH: "Ежедневная сводка", alarm: "Ценовой сигнал", change: "Цена изменилась", below: "{prod}: у {comp} теперь {to} (сигнал: ниже {lim})", move: "{comp}: {prod} {from} → {to}", undercut: "{comp} дешевле вас на {prod}: {to}", test: "Тестовый сигнал: оповещения на телефон работают ✓" },
  ar: { gone: "{prod} لم يعد متوفراً لدى {comp}", avg: "{prod}: سعرك {from} أصبح أعلى من متوسط السوق ({to})", digest: "{n} تنبيهات أسعار خلال آخر 24 ساعة", digestH: "ملخص يومي", alarm: "تنبيه سعر", change: "تغيّر السعر", below: "{prod}: سعر {comp} أصبح {to} (التنبيه: أقل من {lim})", move: "{comp}: {prod} {from} ← {to}", undercut: "{comp} أرخص منك في {prod}: {to}", test: "تنبيه تجريبي: تنبيهات الهاتف تعمل ✓" },
};

export const pt = (lang: string, key: string, vars: Record<string, string | number> = {}) =>
  ((T[lang] || T.en)[key] || T.en[key]).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
