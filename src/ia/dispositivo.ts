import type { ChatCompletionMessageParam, MLCEngineInterface } from '@mlc-ai/web-llm'
import { create } from 'zustand'

const MODELO = 'Qwen2.5-1.5B-Instruct-q4f32_1-MLC'
const PLAZO_MS = 85_000

type EstadoDispositivo = 'apagado' | 'cargando' | 'listo' | 'error'
type Sesion = { worker: Worker | null; motor: MLCEngineInterface | null; ocupado: boolean; control: AbortController }

let sesion: Sesion | null = null

export const useIaDispositivo = create<{ estado: EstadoDispositivo; progreso: number; error: string | null }>()(() => ({
  estado: 'apagado',
  progreso: 0,
  error: null,
}))

async function esperar<T>(trabajo: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abortar = () => reject(signal.reason)
    if (signal.aborted) abortar()
    else signal.addEventListener('abort', abortar, { once: true })
    void trabajo.then(resolve, reject).finally(() => signal.removeEventListener('abort', abortar))
  })
}

export function desactivarIaDispositivo(): void {
  sesion?.control.abort()
  sesion?.worker?.terminate()
  sesion = null
  useIaDispositivo.setState({ estado: 'apagado', progreso: 0, error: null })
}

function fallarSesion(actual: Sesion, error: string): void {
  if (sesion !== actual) return
  actual.control.abort()
  actual.worker?.terminate()
  sesion = null
  useIaDispositivo.setState({ estado: 'error', error })
}

export async function activarIaDispositivo(): Promise<void> {
  if (sesion !== null) return

  if (!('gpu' in navigator) || !navigator.gpu) {
    useIaDispositivo.setState({ estado: 'error', error: 'Este navegador no tiene WebGPU disponible.' })
    return
  }

  const actual: Sesion = { worker: null, motor: null, ocupado: false, control: new AbortController() }
  sesion = actual
  useIaDispositivo.setState({ estado: 'cargando', progreso: 0, error: null })

  try {
    const { CreateWebWorkerMLCEngine } = await import('@mlc-ai/web-llm')
    if (sesion !== actual) return
    const worker = new Worker(new URL('./dispositivo.worker.ts', import.meta.url), { type: 'module' })
    actual.worker = worker
    worker.addEventListener('error', () => fallarSesion(actual, 'El navegador no pudo ejecutar el modelo local.'))
    actual.motor = await esperar(CreateWebWorkerMLCEngine(worker, MODELO, {
      initProgressCallback: ({ progress }) => {
        if (sesion === actual) useIaDispositivo.setState({ progreso: Math.round(progress * 100) })
      },
    }), actual.control.signal)
    if (sesion === actual) useIaDispositivo.setState({ estado: 'listo', progreso: 100 })
  } catch {
    fallarSesion(actual, 'No se pudo cargar el modelo. Revisá la conexión o probá en un navegador con WebGPU.')
  }
}

export async function responderEnDispositivo(mensajes: ChatCompletionMessageParam[]): Promise<string> {
  const actual = sesion
  if (!actual?.motor || actual.ocupado) throw new Error('El modelo local no está disponible.')
  actual.ocupado = true
  try {
    const signal = AbortSignal.any([actual.control.signal, AbortSignal.timeout(PLAZO_MS)])
    const respuesta = await esperar(actual.motor.chat.completions.create({ messages: mensajes, max_tokens: 256 }), signal)
    const texto = respuesta.choices[0]?.message.content?.trim()
    if (!texto) throw new Error('El modelo local devolvió una respuesta vacía.')
    return texto
  } catch (error) {
    // Un worker bloqueado se reinicia antes de aceptar otra consulta.
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      fallarSesion(actual, 'El modelo tardó demasiado. Volvé a cargarlo para intentar otra consulta.')
    }
    throw error
  } finally {
    actual.ocupado = false
  }
}
