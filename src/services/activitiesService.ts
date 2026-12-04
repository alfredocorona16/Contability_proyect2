import {
  getFirestore,
  collection,
  query,
  where,
  onSnapshot,
  orderBy,
  type QueryConstraint,
} from 'firebase/firestore'

export interface ActivityItem {
  id: string
  userId: string
  userName: string
  action: string
  taskTitle: string
  createdAt: number
}

export const activitiesService = {
  subscribeToTeamActivities: (
    callback: (activities: ActivityItem[]) => void,
    options?: {
      userId?: string
      onError?: (err: unknown) => void
    }
  ): (() => void) => {
    const uid = options?.userId?.trim()
    if (options && 'userId' in options && !uid) {
      callback([])
      return () => {}
    }

    const db = getFirestore()
    const constraints: QueryConstraint[] = []
    if (uid) {
      constraints.push(where('userId', '==', uid))
    }
    constraints.push(orderBy('createdAt', 'desc'))

    const q = query(collection(db, 'activities'), ...constraints)

    return onSnapshot(
      q,
      (snapshot) => {
        const items: ActivityItem[] = []
        snapshot.forEach((docSnap) => {
          items.push({ id: docSnap.id, ...docSnap.data() } as ActivityItem)
        })
        callback(items)
      },
      (err) => {
        if (options?.onError) {
          options.onError(err)
        } else {
          console.error('Error escuchando activities:', err)
        }
      }
    )
  },
}