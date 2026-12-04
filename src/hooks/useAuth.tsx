import React, { createContext, useContext, useEffect, useState } from 'react'
import {
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth'
import { doc, getDoc } from 'firebase/firestore'
import { auth, db } from '../firebase/config'
import { AppUser, Role } from '../models'
import { setDesktopAgentSession } from '../services/desktop_agente'

interface AuthContextValue {
  firebaseUser: FirebaseUser | null
  profile: AppUser | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  resetPassword: (email: string) => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null)
  const [profile, setProfile] = useState<AppUser | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return
      setFirebaseUser(fbUser)

      if (!fbUser) {
        void setDesktopAgentSession(null, false)
        setProfile(null)
        setLoading(false)
        return
      }

      setLoading(true)
      try {
        await fbUser.getIdToken()
        const snap = await getDoc(doc(db, 'users', fbUser.uid))
        if (!active) return

        if (snap.exists()) {
          const userData = { id: snap.id, ...snap.data() } as AppUser
          const isUserActive = userData.active !== false
          setProfile(userData)
          void setDesktopAgentSession(fbUser.uid, isUserActive)
        } else {
          void setDesktopAgentSession(fbUser.uid, false)
          setProfile(null)
        }
      } catch (err) {
        console.warn('No se pudo cargar el perfil de usuario en Firestore:', err)
        if (active) {
          void setDesktopAgentSession(null, false)
          setProfile(null)
        }
      } finally {
        if (active) setLoading(false)
      }
    })

    return () => {
      active = false
      unsub()
    }
  }, [])

  const login = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email, password)
  }

  const logout = async () => {
    await setDesktopAgentSession(null, false)
    setProfile(null)
    await signOut(auth)
  }

  const resetPassword = async (email: string) => {
    await sendPasswordResetEmail(auth, email)
  }

  return (
    <AuthContext.Provider value={{ firebaseUser, profile, loading, login, logout, resetPassword }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return ctx
}

export function homeRouteForRole(role: Role | undefined): string {
  switch (role) {
    case 'SUPERUSER':
    case 'ADMIN':
      return '/admin'
    case 'SUPERVISOR':
      return '/supervisor'
    case 'OPERATOR':
      return '/operator'
    default:
      return '/login'
  }
}