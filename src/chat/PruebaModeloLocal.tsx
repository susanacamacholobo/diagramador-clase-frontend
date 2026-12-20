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

  async function ejecutar() {
    setResultado(null)
    setError(null)
    try {
      setResultado(await probarModeloLocal())
    } catch {
      setError('No se pudo completar la prueba del modelo.')
    }
  }

  return (
    <div className="space-y-1">
      <button
        type="button"
        className="text-sky-700 underline disabled:text-slate-400"
        disabled={estado !== 'listo' || inferencia !== null || consultaPendiente}
        onClick={() => void ejecutar()}
      >
        {inferencia === 'prueba' ? 'Probando modelo local…' : 'Probar modelo local'}
      </button>
      {estado === 'listo' && !resultado && (
        <p className="text-slate-500">Para comprobarlo sin conexión, desconectá la red con el modelo listo y dejá abierta esta pestaña.</p>
      )}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {resultado && (
        <div role="status" className="space-y-1.5 rounded border border-slate-200 bg-slate-50 p-2">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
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
          </dl>
          <p>Pedimos repetir <code>{resultado.codigo}</code>.</p>
          <p className="break-words whitespace-pre-wrap">El modelo respondió <code>{resultado.texto}</code></p>
        </div>
      )}
    </div>
  )
}
