import type { ChatCompletionMessageParam, MLCEngineInterface } from '@mlc-ai/web-llm'
import { create } from 'zustand'

const MODELO = 'Qwen2.5-1.5B-Instruct-q4f32_1-MLC'
const PLAZO_MS = 85_000

type EstadoDispositivo = 'apagado' | 'cargando' | 'listo' | 'error'
type Inferencia = 'consulta' | 'prueba'
type Sesion = { worker: Worker | null; motor: MLCEngineInterface | null; control: AbortController }

type EstadoIaDispositivo = {
  estado: EstadoDispositivo
  progreso: number
  error: string | null
  inferencia: Inferencia | null
  explicarRespuestas: boolean
}

type Generacion = {
  texto: string
  modelo: string
  tokens: number | null
  duracionMs: number
  llegoAlLimite: boolean
}

export type PruebaModeloLocal = Generacion & {
  motor: 'WebGPU'
  sinConexionAlIniciar: boolean
}

let sesion: Sesion | null = null

export const useIaDispositivo = create<EstadoIaDispositivo>()(() => ({
  estado: 'apagado',
  progreso: 0,
  error: null,
  inferencia: null,
  explicarRespuestas: false,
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
  useIaDispositivo.setState({ estado: 'apagado', progreso: 0, error: null, inferencia: null })
}

function fallarSesion(actual: Sesion, error: string): void {
  if (sesion !== actual) return
  actual.control.abort()
  actual.worker?.terminate()
  sesion = null
  useIaDispositivo.setState({ estado: 'error', error, inferencia: null })
}

export async function activarIaDispositivo(): Promise<void> {
  if (sesion !== null) return

  if (!('gpu' in navigator) || !navigator.gpu) {
    useIaDispositivo.setState({ estado: 'error', error: 'Este navegador no tiene WebGPU disponible.' })
    return
  }

  const actual: Sesion = { worker: null, motor: null, control: new AbortController() }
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

async function generarEnDispositivo(
  mensajes: ChatCompletionMessageParam[],
  inferencia: Inferencia,
  alGenerar?: (texto: string) => void,
): Promise<Generacion> {
  const actual = sesion
  if (!actual?.motor || useIaDispositivo.getState().inferencia) throw new Error('El modelo local no está disponible.')
  const motor = actual.motor
  useIaDispositivo.setState({ inferencia })
  const inicio = performance.now()
  try {
    const signal = AbortSignal.any([actual.control.signal, AbortSignal.timeout(PLAZO_MS)])
    async function leerRespuesta(): Promise<Generacion> {
      const flujo = await motor.chat.completions.create({
        messages: mensajes,
        max_tokens: 256,
        stream: true,
        stream_options: { include_usage: true },
      })
      let texto = ''
      let modelo = MODELO
      let tokens: number | null = null
      let llegoAlLimite = false
      for await (const fragmento of flujo) {
        signal.throwIfAborted()
        modelo = fragmento.model
        tokens = fragmento.usage?.completion_tokens ?? tokens
        const parte = fragmento.choices[0]
        if (parte?.finish_reason === 'length') llegoAlLimite = true
        if (parte?.delta.content) {
          texto += parte.delta.content
          alGenerar?.(texto)
        }
      }
      texto = texto.trim()
      if (!texto) throw new Error('El modelo local devolvió una respuesta vacía.')
      return { texto, modelo, tokens, llegoAlLimite, duracionMs: Math.round(performance.now() - inicio) }
    }
    return await esperar(leerRespuesta(), signal)
  } catch (error) {
    // Un worker bloqueado se reinicia antes de aceptar otra consulta.
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      fallarSesion(actual, 'El modelo tardó demasiado. Volvé a cargarlo para intentar otra consulta.')
    }
    throw error
  } finally {
    if (sesion === actual) useIaDispositivo.setState({ inferencia: null })
  }
}

export function responderEnDispositivo(mensajes: ChatCompletionMessageParam[], alGenerar: (texto: string) => void): Promise<Generacion> {
  const { explicarRespuestas } = useIaDispositivo.getState()
  const conExplicacion = 'Primero, da la respuesta concreta. Después, escribí «Por qué:» y una frase con el dato, la regla o el cálculo que la justifica. Si podés resolver la pregunta con los datos que ya trae, respondela directamente. Usá el UML cuando sea pertinente.'
  const entrada = explicarRespuestas ? mensajes.map((mensaje) => mensaje.role === 'system'
    ? { ...mensaje, content: `${mensaje.content}\n\n${conExplicacion}` }
    : mensaje) : mensajes
  return generarEnDispositivo(entrada, 'consulta', alGenerar)
}

export async function probarModeloLocal(prompt: string, alGenerar: (texto: string) => void): Promise<PruebaModeloLocal> {
  const sinConexionAlIniciar = !navigator.onLine
  const resultado = await generarEnDispositivo([
    { role: 'user', content: prompt },
  ], 'prueba', alGenerar)
  return { motor: 'WebGPU', sinConexionAlIniciar, ...resultado }
}
