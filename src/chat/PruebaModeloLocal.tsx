import { useState } from 'react'

import { useAuthStore } from '@/auth/useAuthStore'
import { useChatStore } from '@/chat/useChatStore'
import { probarModeloLocal, useIaDispositivo, type PruebaModeloLocal as ResultadoPrueba } from '@/ia/dispositivo'

export function PruebaModeloLocal() {
  const { estado, inferencia } = useIaDispositivo()
  const usuario = useAuthStore((state) => state.usuario?.idUsuario)
  const consultaPendiente = useChatStore((state) =>
    state.pending.some((mensaje) => mensaje.ia === 'dispositivo' && mensaje.status === 'sending') ||
    state.aiTyping.some((id) => state.messages.some((mensaje) =>
      mensaje.idMensaje === id && mensaje.usuario?.idUsuario === usuario,
    )),
  )
  const [resultado, setResultado] = useState<ResultadoPrueba | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [prompt, setPrompt] = useState('')
  const [parcial, setParcial] = useState('')
  const texto = resultado?.texto ?? parcial

  async function ejecutar() {
    const entrada = prompt.trim()
    if (!entrada) return
    setResultado(null)
    setError(null)
    setParcial('')
    try {
      setResultado(await probarModeloLocal(entrada, setParcial))
    } catch {
      setError('No se pudo completar la prueba del modelo.')
    }
  }

  return (
    <form className="space-y-1" onSubmit={(event) => { event.preventDefault(); void ejecutar() }}>
      <label className="block">
        <span className="font-medium">Prompt de prueba</span>
        <textarea
          rows={2}
          maxLength={2000}
          className="mt-0.5 block w-full resize-y rounded border border-slate-300 px-1.5 py-1"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          disabled={inferencia === 'prueba'}
        />
      </label>
      <button
        type="submit"
        className="text-sky-700 underline disabled:text-slate-400"
        disabled={estado !== 'listo' || inferencia !== null || consultaPendiente || !prompt.trim()}
      >
        {inferencia === 'prueba' ? 'Probando modelo local…' : 'Probar modelo local'}
      </button>
      {estado === 'listo' && !resultado && (
        <p className="text-slate-500">Para comprobarlo sin conexión, desconectá la red con el modelo listo y dejá abierta esta pestaña.</p>
      )}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {(texto || resultado) && (
        <div className="space-y-1.5 rounded border border-slate-200 bg-slate-50 p-2">
          {resultado && <dl role="status" className="grid grid-cols-2 gap-x-3 gap-y-1.5">
            <div className="col-span-2">
              <dt className="font-medium">Modelo</dt>
              <dd className="break-all">{resultado.modelo}</dd>
            </div>
            <div>
              <dt className="font-medium">Motor</dt>
              <dd>{resultado.motor}</dd>
            </div>
            <div>
              <dt className="font-medium">Tokens generados</dt>
              <dd>{resultado.tokens ?? 'Sin medición'}</dd>
            </div>
            <div>
              <dt className="font-medium">Duración</dt>
              <dd>{(resultado.duracionMs / 1000).toLocaleString('es', { maximumFractionDigits: 2 })} s</dd>
            </div>
            <div>
              <dt className="font-medium">Red al iniciar</dt>
              <dd>{resultado.sinConexionAlIniciar ? 'Sin conexión' : 'Con conexión'}</dd>
            </div>
          </dl>}
          <div>
            <p className="font-medium" id="respuesta-prueba-local">Respuesta de Qwen</p>
            <pre aria-labelledby="respuesta-prueba-local" className="max-h-52 overflow-auto break-words whitespace-pre-wrap font-sans">{texto}</pre>
          </div>
          {resultado?.llegoAlLimite && <p className="text-slate-500">La generación llegó al límite de tokens.</p>}
        </div>
      )}
    </form>
  )
}
