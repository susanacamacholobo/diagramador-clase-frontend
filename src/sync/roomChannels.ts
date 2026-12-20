import type { Socket } from 'socket.io-client'
import type { ChatCompletionMessageParam } from '@mlc-ai/web-llm'

import type { Mensaje, VersionResumen } from '@/api/types'
import { useAuthStore } from '@/auth/useAuthStore'
import { loadLatest, useChatStore, type ResultadoReinicioContexto, type SendResult } from '@/chat/useChatStore'
import { guardarInicioContextoLocal, leerInicioContextoLocal } from '@/ia/contextoLocal'
import { applyProposal, type ProposalAck } from '@/ia/proposal'
import { responderEnDispositivo } from '@/ia/dispositivo'
import { useVoteStore, type Vote } from '@/ia/useVoteStore'
import {
  escucharLlamada,
  esRespuestaDeLlamada,
  salaCaida,
  salaCerrada,
  salaUnida,
  type ParticipanteLlamada,
} from '@/llamada/useLlamadaStore'
import { loadVersions, useVersionStore } from '@/versions/useVersionStore'

/**
 * What the room says besides the document and presence: the chat (CU-02,
 * CU-03), the AI's proposed changes and the vote on them (CU-04), new
 * versions in the history (CU-05), and the group voice call with Jarvis.
 *
 * Kept apart from `useCollaboration`, which owns the connection and the
 * document; these only need a socket to talk through.
 */

/** A chat message or a vote without an ack after this long counts as not sent. */
const ACK_TIMEOUT_MS = 15_000

type SinConfirmacion = { ok: false; message: string; sinConfirmacion: true }

function ackOrFail<T extends { ok: boolean; message?: string }>(
  socket: Socket,
  event: string,
  payload: unknown,
  timeoutMessage: string,
): Promise<T | SinConfirmacion> {
  return new Promise((resolve) => {
    if (!socket.connected) {
      resolve({ ok: false, message: 'Sin conexión con la sala.', sinConfirmacion: true })
      return
    }
    socket.timeout(ACK_TIMEOUT_MS).emit(event, payload, (error: Error | null, ack: T) => {
      resolve(error ? { ok: false, message: timeoutMessage, sinConfirmacion: true } : ack)
    })
  })
}

/** Registers the listeners once per socket. */
export function listenRoomChannels(socket: Socket): void {
  socket.on('mensaje', (message: Mensaje) =>
    useChatStore.getState().received(message, useAuthStore.getState().usuario?.idUsuario ?? null, {
      // Jarvis's answers play in the call, for everyone in it.
      autoplay: !esRespuestaDeLlamada(message),
    }),
  )
  socket.on('ia-escribiendo', ({ activo, respondeA }: { activo: boolean; respondeA: string }) =>
    useChatStore.getState().setAiTyping(respondeA, activo),
  )
  socket.on('ia-error', ({ respondeA, message }: { respondeA: string; message: string }) =>
    useChatStore.getState().setAiError(respondeA, message),
  )
  socket.on('ia:dispositivo:inferir', async (
    { idProyecto, respondeA, mensajes }: { idProyecto: string; respondeA: string; mensajes: ChatCompletionMessageParam[] },
    ack: (result: { ok: true; texto: string; tokens: number | null; duracionMs: number } | { ok: false }) => void,
  ) => {
    if (typeof ack !== 'function') return
    const chat = useChatStore.getState()
    const usuario = useAuthStore.getState().usuario?.idUsuario
    if (chat.idProyecto !== idProyecto || !chat.messages.some((m) =>
      m.idMensaje === respondeA && m.usuario?.idUsuario === usuario && m.tipo === 'TEXTO',
    )) {
      ack({ ok: false })
      return
    }
    try {
      const { texto, tokens, duracionMs } = await responderEnDispositivo(mensajes, (parcial) => {
        if (socket.connected && useChatStore.getState().idProyecto === idProyecto) {
          useChatStore.setState({ borradorQwen: { respondeA, texto: parcial } })
        }
      })
      ack({ ok: true, texto, tokens, duracionMs })
    } catch {
      ack({ ok: false })
    }
  })
  socket.on('transcripcion-error', ({ idMensaje, message }: { idMensaje: string; message: string }) =>
    useChatStore.getState().setTranscriptionError(idMensaje, message),
  )

  // CU-04: the server picked this client to run what the AI proposed.
  socket.on('ia-propuesta', (payload: unknown, ack?: (result: ProposalAck) => void) => {
    const result = applyProposal(payload)
    if (typeof ack === 'function') ack(result)
  })
  socket.on('votacion', (vote: Vote | null) => useVoteStore.getState().received(vote))

  // CU-05: someone saved a version, the room made an automatic one, or a kept AI change.
  socket.on('version-creada', (version: VersionResumen) => useVersionStore.getState().received(version))

  // The group voice call and Jarvis.
  escucharLlamada(socket)
}

/** In the room (again): senders on, and whatever the room is voting on. */
export function roomJoined(
  socket: Socket,
  idProyecto: string,
  vote: Vote | null,
  rejoining: boolean,
  call: ParticipanteLlamada[] = [],
): void {
  let reinicioPendiente: Promise<ResultadoReinicioContexto> | null = null
  useChatStore.setState({
    send: async ({ ia, ...message }) => {
      if (ia === 'dispositivo' && reinicioPendiente) {
        const reinicio = await reinicioPendiente
        if (!reinicio.ok) return reinicio
      }

      const usuario = useAuthStore.getState().usuario
      const historialDesde = ia === 'dispositivo' && usuario
        ? leerInicioContextoLocal(usuario.idUsuario, idProyecto)
        : undefined
      return ackOrFail<SendResult>(
        socket,
        ia === 'dispositivo' ? 'mensaje:dispositivo' : 'mensaje',
        historialDesde === undefined ? message : { ...message, historialDesde },
        ia === 'dispositivo'
          ? 'El servidor no confirmó la consulta para este dispositivo.'
          : 'El servidor no confirmó el mensaje.',
      )
    },
    reiniciarContextoLocal: () => {
      if (reinicioPendiente) return reinicioPendiente
      const usuario = useAuthStore.getState().usuario
      if (!usuario) return Promise.resolve({ ok: false, message: 'Volvé a iniciar sesión.' })

      reinicioPendiente = ackOrFail<{ ok: true; desde: number } | { ok: false; message: string }>(
        socket,
        'ia:dispositivo:reiniciar-contexto',
        { idProyecto },
        'El servidor no confirmó el reinicio del contexto.',
      ).then((resultado): ResultadoReinicioContexto => {
        if (!resultado.ok) return resultado
        if (!Number.isSafeInteger(resultado.desde) || resultado.desde <= 0) {
          return { ok: false, message: 'El servidor no confirmó el reinicio del contexto.' }
        }
        guardarInicioContextoLocal(usuario.idUsuario, idProyecto, resultado.desde)
        return { ok: true }
      }).finally(() => { reinicioPendiente = null })
      return reinicioPendiente
    },
  })
  useVoteStore
    .getState()
    .setSender((payload) => ackOrFail(socket, 'votar', payload, 'El servidor no confirmó el voto.'))
  useVoteStore.getState().received(vote)
  salaUnida(socket, call)

  // Back after a drop: whatever was said, or saved, meanwhile never reached us.
  if (rejoining) {
    void loadLatest()
    if (useVersionStore.getState().loaded) void loadVersions()
  }
}

/** The connection dropped: nothing can be sent, and some answers will never come. */
export function roomDropped(): void {
  useChatStore.setState({ send: null, reiniciarContextoLocal: null })
  useVoteStore.getState().setSender(null)
  // The "done" for an AI answer in progress may never arrive now.
  useChatStore.setState({ aiTyping: [], borradorQwen: null })
  salaCaida()
}

/** Leaving the project: nothing of this room may show in the next one. */
export function roomClosed(): void {
  useChatStore.setState({ send: null, reiniciarContextoLocal: null, borradorQwen: null })
  useVoteStore.getState().reset()
  salaCerrada()
}
