import {
  addDoc,
  collection,
  doc,
  getFirestore,
  serverTimestamp,
  updateDoc
} from 'firebase/firestore'
import { normalizePhone10 } from './phoneUtils'

export interface SimulateCallParams {
  accountantId: string
  clientName?: string
  clientPhone?: string
  clientId?: string
}

export async function startSimulatedCall(params: SimulateCallParams) {
  const db = getFirestore()
  const cleanPhone = normalizePhone10(params.clientPhone || '2411234567')
  const callSid = `CA_SIM_${Date.now()}`

  const docRef = await addDoc(collection(db, 'callLogs'), {
    callSid,
    clientId: params.clientId || 'sim-client-id',
    clientName: params.clientName || 'Cliente de Prueba',
    clientPhone: cleanPhone,
    accountantId: params.accountantId,
    status: 'active',
    startedAt: serverTimestamp(),
    endedAt: null,
    durationSeconds: 0,
    deadMinutes: 0,
    simulated: true
  })

  return { id: docRef.id, callSid, startedAtMs: Date.now() }
}

export async function endSimulatedCall(callDocId: string, startedAtMs: number) {
  const db = getFirestore()
  const elapsedSeconds = Math.max(1, Math.round((Date.now() - startedAtMs) / 1000))
  const deadMinutes = Math.ceil(elapsedSeconds / 60)

  await updateDoc(doc(db, 'callLogs', callDocId), {
    status: 'completed',
    endedAt: serverTimestamp(),
    durationSeconds: elapsedSeconds,
    deadMinutes
  })

  return { durationSeconds: elapsedSeconds, deadMinutes }
}