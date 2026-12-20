import { activarIaDispositivo, desactivarIaDispositivo, useIaDispositivo } from '@/ia/dispositivo'

export function ModoIaChat() {
  const { estado, progreso, error } = useIaDispositivo()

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
