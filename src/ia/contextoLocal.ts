const cortes = new Map<string, number>()

function clave(idUsuario: string, idProyecto: string): string {
  return `diagramador.ia-local.contexto.${idUsuario}.${idProyecto}`
}

export function leerInicioContextoLocal(idUsuario: string, idProyecto: string): number | undefined {
  const key = clave(idUsuario, idProyecto)
  if (cortes.has(key)) return cortes.get(key)
  try {
    const desde = Number(sessionStorage.getItem(key))
    return Number.isSafeInteger(desde) && desde > 0 ? desde : undefined
  } catch {
    return undefined
  }
}

export function guardarInicioContextoLocal(idUsuario: string, idProyecto: string, desde: number): void {
  const key = clave(idUsuario, idProyecto)
  const inicio = Math.max(desde, leerInicioContextoLocal(idUsuario, idProyecto) ?? 0)
  cortes.set(key, inicio)
  try {
    sessionStorage.setItem(key, String(inicio))
  } catch {
    // El corte también queda disponible en memoria para esta pestaña.
  }
}
