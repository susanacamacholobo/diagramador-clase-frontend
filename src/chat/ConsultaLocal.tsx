import { Sparkles } from 'lucide-react'

import type { PruebaModeloLocal } from '@/ia/dispositivo'

export type RespuestaLocal =
  | { estado: 'generando'; texto: string }
  | { estado: 'lista'; resultado: PruebaModeloLocal }
  | { estado: 'error' }

export type ConsultaLocal = {
  id: string
  fecha: string
  prompt: string
  respuesta: RespuestaLocal
}

export function ConsultaLocal({ consulta }: { consulta: ConsultaLocal }) {
  const { prompt, respuesta } = consulta
  const resultado = respuesta.estado === 'lista' ? respuesta.resultado : null
  const texto = respuesta.estado === 'generando' ? respuesta.texto : resultado?.texto

  return (
    <div className="flex flex-col gap-1.5">
      <p className="max-w-[85%] self-end rounded-lg rounded-tr-sm bg-sky-600 px-2.5 py-1.5 text-[13px] break-words whitespace-pre-wrap text-white">
        {prompt}
      </p>
      <div aria-label="Respuesta local de Qwen" className="w-fit max-w-[88%] rounded-lg rounded-tl-sm border border-violet-300 bg-violet-50 px-2.5 py-1.5">
        <p className="mb-0.5 flex items-center gap-1 text-[11px] font-semibold text-violet-700">
          <Sparkles className="h-3 w-3" />
          Qwen · Solo en esta pestaña
        </p>
        {respuesta.estado === 'generando' && <p role="status" className="text-[11px] text-violet-700">Generando…</p>}
        {texto && <p className="text-[13px] leading-snug break-words whitespace-pre-wrap">{texto}</p>}
        {resultado && (
          <p className="mt-1 text-[11px] text-slate-600" title={resultado.modelo}>
            {resultado.motor} · {resultado.tokens ?? 'Sin medición de'} tokens · {(resultado.duracionMs / 1000).toLocaleString('es', { maximumFractionDigits: 2 })} s
          </p>
        )}
        {resultado?.llegoAlLimite && <p className="text-[11px] text-slate-600">La generación llegó al límite de tokens.</p>}
        {respuesta.estado === 'error' && <p role="alert" className="text-[11px] text-red-700">Qwen no pudo completar la respuesta local.</p>}
      </div>
    </div>
  )
}
