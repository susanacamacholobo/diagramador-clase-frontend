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

export type PruebaModeloLocal = {
  codigo: string
  texto: string
  modelo: string
  motor: 'WebGPU'
  tokens: number | null
  duracionMs: number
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

async function generarEnDispositivo(mensajes: ChatCompletionMessageParam[], inferencia: Inferencia, maxTokens: number) {
  const actual = sesion
  if (!actual?.motor || useIaDispositivo.getState().inferencia) throw new Error('El modelo local no está disponible.')
  useIaDispositivo.setState({ inferencia })
  const inicio = performance.now()
  try {
    const signal = AbortSignal.any([actual.control.signal, AbortSignal.timeout(PLAZO_MS)])
    const respuesta = await esperar(actual.motor.chat.completions.create({
      messages: mensajes,
      max_tokens: maxTokens,
      temperature: inferencia === 'prueba' ? 0 : undefined,
    }), signal)
    const texto = respuesta.choices[0]?.message.content?.trim()
    if (!texto) throw new Error('El modelo local devolvió una respuesta vacía.')
    return {
      texto,
      modelo: respuesta.model,
      tokens: respuesta.usage?.completion_tokens ?? null,
      duracionMs: Math.round(performance.now() - inicio),
    }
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

export async function responderEnDispositivo(mensajes: ChatCompletionMessageParam[]): Promise<string> {
  const { explicarRespuestas } = useIaDispositivo.getState()
  const conExplicacion = 'Primero, da la respuesta concreta. Después, escribí «Por qué:» y una frase con el dato, la regla o el cálculo que la justifica. Si podés resolver la pregunta con los datos que ya trae, respondela directamente. Usá el UML cuando sea pertinente.'
  const entrada = explicarRespuestas ? mensajes.map((mensaje) => mensaje.role === 'system'
    ? { ...mensaje, content: `${mensaje.content}\n\n${conExplicacion}` }
    : mensaje) : mensajes
  return (await generarEnDispositivo(entrada, 'consulta', 256)).texto
}

export async function probarModeloLocal(): Promise<PruebaModeloLocal> {
  const codigo = `PRUEBA-${Math.floor(1000 + Math.random() * 9000)}`
  const sinConexionAlIniciar = !navigator.onLine
  const resultado = await generarEnDispositivo([
    { role: 'system', content: 'Repeat the exact text in the user message. Output only that text, without quotes or comments.' },
    { role: 'user', content: codigo },
  ], 'prueba', 32)
  return { codigo, motor: 'WebGPU', sinConexionAlIniciar, ...resultado }
}
