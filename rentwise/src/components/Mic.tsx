import { useRef, useState } from 'react'
import { Mic as Icon } from 'lucide-react'
import { useApp } from '../lib/session'
import { cx, toast } from './ui'

/** Voice input through the browser's own speech recognition; not shown where the browser has none. */
export function Mic({ onText }: { onText: (text: string) => void }) {
  const { t, lang } = useApp(), [on, setOn] = useState(false), rec = useRef<any>(null), Speech = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition
  if (!Speech) return null
  const toggle = () => {
    if (on) return rec.current?.stop()
    try {
      const r = (rec.current = new Speech()); r.lang = { en: 'en-GB', tr: 'tr-TR', de: 'de-DE', es: 'es-ES', ar: 'ar' }[lang]; r.interimResults = true
      r.onresult = (e: any) => onText([...e.results].map((x: any) => x[0].transcript).join(''))
      r.onerror = (e: any) => { if (e.error !== 'aborted' && e.error !== 'no-speech') toast(t('cmd_voice_failed'), 'error') }
      r.onend = () => setOn(false); r.start(); setOn(true)
    } catch { setOn(false); toast(t('cmd_voice_failed'), 'error') }
  }
  return <button type="button" aria-pressed={on} title={t('cmd_voice')} aria-label={t('cmd_voice')} onClick={toggle} className={cx('grid size-11 shrink-0 place-items-center rounded-lg border', on ? 'border-red bg-red-soft text-red' : 'border-control text-blue hover:bg-blue-soft')}><Icon size={19} /></button>
}
