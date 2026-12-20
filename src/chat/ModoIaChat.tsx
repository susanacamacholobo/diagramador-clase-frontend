import { useState } from 'react'

import { PruebaModeloLocal } from '@/chat/PruebaModeloLocal'
import { useChatStore, type ResultadoReinicioContexto } from '@/chat/useChatStore'
import { activarIaDispositivo, desactivarIaDispositivo, useIaDispositivo } from '@/ia/dispositivo'

export function ModoIaChat() {
  const { estado, progreso, error, explicarRespuestas } = useIaDispositivo()
  const reiniciarContexto = useChatStore((state) => state.reiniciarContextoLocal)
  const [reinicio, setReinicio] = useState<ResultadoReinicioContexto | 'pendiente' | null>(null)

  async function reiniciar() {
    if (!reiniciarContexto) return
    setReinicio('pendiente')
    setReinicio(await reiniciarContexto())
  }

  return (
    <div className="space-y-1 border-t border-slate-100 px-1 py-1.5 text-xs text-slate-600">
      <label className="flex items-center justify-between gap-2">
        <span>IA de texto</span>
        <select
          value={estado === 'apagado' ? 'openai' : 'dispositivo'}
          onChange={(event) => {
            if (event.target.value === 'dispositivo') void activarIaDispositivo()
            else desactivarIaDispositivo()
          }}
          className="max-w-full rounded border border-slate-200 bg-white px-2 py-1 text-slate-700 focus:border-sky-500"
        >
          <option value="openai">OpenAI</option>
          <option value="dispositivo">En este dispositivo</option>
        </select>
      </label>
      {estado === 'cargando' && (
        <p role="status" className="text-slate-500">Preparando el modelo local… {progreso}%</p>
      )}
      {estado === 'listo' && (
        <p role="status" className="text-slate-500">Modelo listo para consultas de texto con @IA. La respuesta se comparte en la sala.</p>
      )}
      {estado !== 'apagado' && (
        <>
          <label className="flex w-fit items-center gap-1.5">
            <input
              type="checkbox"
              checked={explicarRespuestas}
              onChange={(event) => useIaDispositivo.setState({ explicarRespuestas: event.target.checked })}
            />
            Incluir explicación breve
          </label>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <button
              type="button"
              className="text-sky-700 underline disabled:text-slate-400"
              disabled={!reiniciarContexto || reinicio === 'pendiente'}
              onClick={() => void reiniciar()}
            >
              {reinicio === 'pendiente' ? 'Reiniciando contexto…' : 'Reiniciar contexto'}
            </button>
            {reinicio && reinicio !== 'pendiente' && (
              reinicio.ok
                ? <span role="status">Contexto reiniciado para esta pestaña.</span>
                : <span role="alert" className="text-red-700">{reinicio.message}</span>
            )}
          </div>
          <PruebaModeloLocal />
        </>
      )}
      {error && (
        <div className="space-y-1">
          <p role="alert" className="text-red-700">{error}</p>
          <button type="button" className="text-sky-700 underline" onClick={() => void activarIaDispositivo()}>
            Reintentar carga
          </button>
        </div>
      )}
    </div>
  )
}
