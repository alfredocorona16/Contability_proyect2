import {
  addDoc,
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  Unsubscribe,
  type QueryConstraint,
} from 'firebase/firestore';
import { auth, db } from '../../firebase/config';
import {
  ClientGeoItem,
  FieldRouteRecord,
  GeoPointData,
  OfficeLocationConfig,
} from './geoMath';

const DEFAULT_OFFICE: OfficeLocationConfig = {
  name: 'Despacho Contable Téllez Ponce',
  lat: 19.3139,
  lng: -97.9234,
  radiusMeters: 60,
};

export const fieldRoutesService = {
  subscribe(
    onData: (items: FieldRouteRecord[]) => void,
    constraints: QueryConstraint[] = [],
    onError?: (err: unknown) => void
  ): () => void {
    const colRef = collection(db, 'fieldRoutes');
    const q = constraints.length ? query(colRef, ...constraints) : colRef;

    return onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ ...(d.data() as Omit<FieldRouteRecord, 'id'>), id: d.id }))
          .sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
        onData(rows);
      },
      (err) => {
        if (onError) onError(err);
        else console.warn('Error escuchando fieldRoutes:', err);
      }
    );
  },

  async createRoute(entry: Omit<FieldRouteRecord, 'id'>): Promise<string> {
    const ref = doc(collection(db, 'fieldRoutes'));
    await setDoc(ref, entry);
    return ref.id;
  },

  async updateRoute(id: string, patch: Partial<FieldRouteRecord>): Promise<void> {
    await updateDoc(doc(db, 'fieldRoutes', id), patch);
  },
};

export async function fetchOfficeLocation(): Promise<OfficeLocationConfig> {
  const snap = await getDoc(doc(db, 'settings', 'officeLocation'));
  if (!snap.exists()) return DEFAULT_OFFICE;
  return { ...DEFAULT_OFFICE, ...(snap.data() as Partial<OfficeLocationConfig>) };
}

export async function saveOfficeLocation(config: OfficeLocationConfig): Promise<void> {
  await setDoc(doc(db, 'settings', 'officeLocation'), config, { merge: true });
}

export function subscribeClients(
  onData: (clients: ClientGeoItem[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'clients'),
    (snap) => {
      const list: ClientGeoItem[] = snap.docs.map((d) => ({
        id: d.id,
        name: (d.data().name as string) || d.id,
        lat: d.data().lat,
        lng: d.data().lng,
        radiusMeters: d.data().radiusMeters,
        addressLabel: d.data().addressLabel,
      }));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      else console.warn('Error escuchando clients en rutas:', err);
    }
  );
}

export function subscribeFieldRoutes(
  onData: (routes: FieldRouteRecord[], activeMine: FieldRouteRecord | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'fieldRoutes'), orderBy('startedAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const uid = auth.currentUser?.uid;
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as FieldRouteRecord));
      const activeMine =
        list.find((r) => r.userId === uid && r.status !== 'FINALIZADA') ?? null;
      onData(list, activeMine);
    },
    (err) => {
      if (onError) onError(err);
      else console.warn('Error escuchando fieldRoutes:', err);
    }
  );
}

export async function createFieldRoute(params: {
  office: OfficeLocationConfig;
  startCoords: GeoPointData;
  selectedClient?: ClientGeoItem;
  customPlace: string;
  radiusInput: number;
}): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;

  const { office, startCoords, selectedClient, customPlace, radiusInput } = params;
  const hasSavedCoords =
    selectedClient?.lat !== undefined && selectedClient?.lng !== undefined;

  const newRoute: Omit<FieldRouteRecord, 'id'> = {
    userId: user.uid,
    userName: user.displayName || user.email || 'Colaborador',
    date: new Date().toLocaleDateString('es-MX'),
    status: 'EN_TRASLADO_CLIENTE',
    originLabel: office.name || 'Despacho',
    originCoords: { lat: office.lat, lng: office.lng },
    clientId: selectedClient?.id ?? '',
    destinationLabel: selectedClient?.name || customPlace || 'Cliente por asignar',
    destinationCoords: hasSavedCoords
      ? { lat: selectedClient!.lat!, lng: selectedClient!.lng! }
      : null,
    clientRadiusMeters: selectedClient?.radiusMeters || radiusInput || 15,
    startedAt: Date.now(),
    arrivedAtClientAt: null,
    leftClientAt: null,
    returnedToOfficeAt: null,
    travelToClientSeconds: 0,
    stayAtClientSeconds: 0,
    returnToOfficeSeconds: 0,
    path: [{ ...startCoords, timestamp: Date.now(), phase: 'EN_TRASLADO_CLIENTE' }],
  };

  const docRef = await addDoc(collection(db, 'fieldRoutes'), newRoute);
  return docRef.id;
}

export async function setDestinationAtCurrentLocation(params: {
  route: FieldRouteRecord;
  coords: GeoPointData;
  selectedClient?: ClientGeoItem;
  customPlace: string;
  radiusMeters: number;
  saveCoordsToClient: boolean;
}): Promise<string> {
  const {
    route,
    coords,
    selectedClient,
    customPlace,
    radiusMeters,
    saveCoordsToClient,
  } = params;
  const label = selectedClient?.name || customPlace || route.destinationLabel;
  const now = Date.now();
  const travelSecs = Math.floor((now - route.startedAt) / 1000);

  await updateDoc(doc(db, 'fieldRoutes', route.id), {
    clientId: selectedClient?.id || route.clientId || '',
    destinationLabel: label,
    destinationCoords: { lat: coords.lat, lng: coords.lng },
    clientRadiusMeters: radiusMeters || 15,
    status: 'EN_CLIENTE',
    arrivedAtClientAt: now,
    travelToClientSeconds: travelSecs,
  });

  if (selectedClient && saveCoordsToClient) {
    await updateDoc(doc(db, 'clients', selectedClient.id), {
      lat: coords.lat,
      lng: coords.lng,
      radiusMeters: radiusMeters || 15,
      addressLabel: customPlace || selectedClient.addressLabel || '',
    });
  }

  return label;
}

export async function markArrivalAtClient(
  route: FieldRouteRecord,
  nowMs: number = Date.now()
): Promise<void> {
  const travelSecs = Math.floor((nowMs - route.startedAt) / 1000);
  await updateDoc(doc(db, 'fieldRoutes', route.id), {
    status: 'EN_CLIENTE',
    arrivedAtClientAt: nowMs,
    travelToClientSeconds: travelSecs,
  });
}

export async function startReturnToOffice(
  route: FieldRouteRecord,
  nowMs: number = Date.now()
): Promise<void> {
  const stayStart = route.arrivedAtClientAt ?? route.startedAt;
  const staySecs = Math.floor((nowMs - stayStart) / 1000);
  await updateDoc(doc(db, 'fieldRoutes', route.id), {
    status: 'EN_RETORNO_DESPACHO',
    leftClientAt: nowMs,
    stayAtClientSeconds: staySecs,
  });
}

export async function finalizeFieldRoute(
  route: FieldRouteRecord,
  nowMs: number = Date.now()
): Promise<void> {
  let travelSecs = route.travelToClientSeconds;
  let staySecs = route.stayAtClientSeconds;
  let returnSecs = route.returnToOfficeSeconds;

  if (route.status === 'EN_TRASLADO_CLIENTE') {
    travelSecs = Math.floor((nowMs - route.startedAt) / 1000);
  } else if (route.status === 'EN_CLIENTE' && route.arrivedAtClientAt) {
    staySecs = Math.floor((nowMs - route.arrivedAtClientAt) / 1000);
  } else if (route.status === 'EN_RETORNO_DESPACHO' && route.leftClientAt) {
    returnSecs = Math.floor((nowMs - route.leftClientAt) / 1000);
  }

  await updateDoc(doc(db, 'fieldRoutes', route.id), {
    status: 'FINALIZADA',
    returnedToOfficeAt: nowMs,
    travelToClientSeconds: travelSecs,
    stayAtClientSeconds: staySecs,
    returnToOfficeSeconds: returnSecs,
  });
}

export async function appendRoutePathPoint(
  route: FieldRouteRecord,
  point: GeoPointData
): Promise<void> {
  const updatedPath = [
    ...(route.path || []),
    { ...point, timestamp: Date.now(), phase: route.status },
  ];
  await updateDoc(doc(db, 'fieldRoutes', route.id), { path: updatedPath });
}