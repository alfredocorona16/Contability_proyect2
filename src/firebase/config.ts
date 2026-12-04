import { initializeApp } from 'firebase/app'
import { getAnalytics, type Analytics } from 'firebase/analytics'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'

// Los valores se toman de variables de entorno (.env), con respaldo de despachocontable-8ad6a.
const useEmulators =
  import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true'

export const firebaseConfig = {
  apiKey:
    import.meta.env.VITE_FIREBASE_API_KEY ||
    'AIzaSyAOGiLZ6PcK73ys5czugXwCT6Gn1AKqCXA',
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ||
    'despachocontable-8ad6a.firebaseapp.com',
  projectId: useEmulators
    ? 'demo-contability-test'
    : import.meta.env.VITE_FIREBASE_PROJECT_ID ||
      'despachocontable-8ad6a',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
    'despachocontable-8ad6a.firebasestorage.app',
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    '190802514244',
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID ||
    '1:190802514244:web:d0e8f23542e0222eec4711',
  measurementId:
    import.meta.env.VITE_FIREBASE_MEASUREMENT_ID ||
    'G-4P90V270PT',
}

// Validar las variables de configuración requeridas.
const requiredKeys = [
  'apiKey',
  'authDomain',
  'projectId',
  'storageBucket',
  'messagingSenderId',
  'appId',
] as const

const missing = requiredKeys.filter((key) => !firebaseConfig[key])

if (missing.length > 0) {
  throw new Error(
    `Faltan variables de configuración de Firebase: ${missing.join(', ')}. ` +
      'Revisa tu archivo .env y reinicia npm run dev.'
  )
}

export const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)
export const db = getFirestore(app)
export const analytics: Analytics | null =
  typeof window !== 'undefined' && !useEmulators
    ? getAnalytics(app)
    : null

// Conexiones locales, únicamente cuando se habilitan explícitamente.
if (useEmulators) {
  connectFirestoreEmulator(db, '127.0.0.1', 8080)

  connectAuthEmulator(auth, 'http://127.0.0.1:9099', {
    disableWarnings: true,
  })

  console.info('Firebase conectado a los emuladores locales')
}