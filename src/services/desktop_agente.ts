const AGENT_SESSION_URL = 'http://127.0.0.1:8765/session'

export async function setDesktopAgentSession(
  userId: string | null,
  active: boolean
): Promise<void> {
  try {
    await fetch(AGENT_SESSION_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, active }),
      keepalive: true,
    })
  } catch {
    // Si el agente no está corriendo o el puerto no responde, no interrumpe la sesión
  }
}