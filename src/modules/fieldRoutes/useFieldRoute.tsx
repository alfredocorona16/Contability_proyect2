import { useEffect, useRef, useState } from 'react';
import {
  ClientGeoItem,
  FieldRouteRecord,
  GeoPointData,
  OfficeLocationConfig,
  calculateHaversineMeters,
} from './geoMath';
import {
  appendRoutePathPoint,
  createFieldRoute,
  fetchOfficeLocation,
  finalizeFieldRoute,
  markArrivalAtClient,
  saveOfficeLocation,
  setDestinationAtCurrentLocation,
  startReturnToOffice,
  subscribeClients,
  subscribeFieldRoutes,
} from './fieldRoutesService';

export function useFieldRoute(profile: { uid?: string; id?: string; name?: string; role?: string } | null) {
  const [office, setOffice] = useState<OfficeLocationConfig>({
    name: 'Despacho Contable Téllez Ponce',
    lat: 19.3139,
    lng: -97.9234,
    radiusMeters: 60,
  });
  const [currentPos, setCurrentPos] = useState<GeoPointData | null>(null);
  const [clients, setClients] = useState<ClientGeoItem[]>([]);
  const [routes, setRoutes] = useState<FieldRouteRecord[]>([]);
  const [activeRoute, setActiveRoute] = useState<FieldRouteRecord | null>(null);
  const [nowMs, setNowMs] = useState<number>(Date.now());
  const [geoError, setGeoError] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  const lastPathPointRef = useRef<number>(0);
  const notifiedArrivalRef = useRef<string | null>(null);

  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
    fetchOfficeLocation().then(setOffice).catch(() => {});
    const unsubClients = subscribeClients(setClients);
    const unsubRoutes = subscribeFieldRoutes((list, mineActive) => {
      setRoutes(list);
      setActiveRoute(mineActive);
    });
    const timer = setInterval(() => setNowMs(Date.now()), 1000);

    return () => {
      unsubClients();
      unsubRoutes();
      clearInterval(timer);
    };
  }, []);

  const notifyArrival = (placeName: string) => {
    const msg = `Has llegado a la ubicación de ${placeName}. Inició el conteo de estancia en el establecimiento.`;
    setBannerMessage(msg);
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('Llegada al cliente detectada', { body: msg });
    }
  };

  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setGeoError('Este navegador no soporta geolocalización.');
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        setGeoError(null);
        const point: GeoPointData = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setCurrentPos(point);

        const distOffice = calculateHaversineMeters(
          point.lat,
          point.lng,
          office.lat,
          office.lng
        );

        if (!activeRoute && distOffice > office.radiusMeters && profile) {
          if (lastPathPointRef.current === 0) {
            lastPathPointRef.current = Date.now();
            await createFieldRoute({
              office,
              startCoords: point,
              customPlace: '',
              radiusInput: 15,
            });
          }
          return;
        }

        if (!activeRoute) return;

        const now = Date.now();
        if (now - lastPathPointRef.current >= 15000) {
          lastPathPointRef.current = now;
          await appendRoutePathPoint(activeRoute, point);
        }

        if (
          activeRoute.status === 'EN_TRASLADO_CLIENTE' &&
          activeRoute.destinationCoords
        ) {
          const distClient = calculateHaversineMeters(
            point.lat,
            point.lng,
            activeRoute.destinationCoords.lat,
            activeRoute.destinationCoords.lng
          );
          if (distClient <= (activeRoute.clientRadiusMeters || 15)) {
            await markArrivalAtClient(activeRoute, now);
            if (notifiedArrivalRef.current !== activeRoute.id) {
              notifiedArrivalRef.current = activeRoute.id;
              notifyArrival(activeRoute.destinationLabel);
            }
          }
        }

        if (
          activeRoute.status === 'EN_RETORNO_DESPACHO' &&
          distOffice <= office.radiusMeters
        ) {
          await finalizeFieldRoute(activeRoute, now);
          setBannerMessage('Llegada al despacho detectada. Recorrido finalizado.');
        }
      },
      (err) => setGeoError(`GPS: ${err.message}`),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [activeRoute, office, profile]);

  const liveTravelSecs = activeRoute
    ? activeRoute.status === 'EN_TRASLADO_CLIENTE'
      ? Math.floor((nowMs - activeRoute.startedAt) / 1000)
      : activeRoute.travelToClientSeconds
    : 0;

  const liveStaySecs = activeRoute
    ? activeRoute.status === 'EN_CLIENTE' && activeRoute.arrivedAtClientAt
      ? Math.floor((nowMs - activeRoute.arrivedAtClientAt) / 1000)
      : activeRoute.stayAtClientSeconds
    : 0;

  const liveReturnSecs = activeRoute
    ? activeRoute.status === 'EN_RETORNO_DESPACHO' && activeRoute.leftClientAt
      ? Math.floor((nowMs - activeRoute.leftClientAt) / 1000)
      : activeRoute.returnToOfficeSeconds
    : 0;

  const distanceMeters =
    activeRoute?.destinationCoords && currentPos
      ? calculateHaversineMeters(
          currentPos.lat,
          currentPos.lng,
          activeRoute.destinationCoords.lat,
          activeRoute.destinationCoords.lng
        )
      : null;

  const isReviewer = profile?.role
    ? ['SUPERVISOR', 'ADMIN', 'SUPERUSER'].includes(profile.role)
    : false;
  const uid = profile?.uid || profile?.id;
  const history = isReviewer ? routes : routes.filter((r) => r.userId === uid);

  return {
    office,
    currentPos,
    clients,
    activeRoute,
    history,
    elapsedSec: liveTravelSecs + liveStaySecs + liveReturnSecs,
    liveTravelSecs,
    liveStaySecs,
    liveReturnSecs,
    distanceMeters,
    geoError,
    bannerMessage,
    setBannerMessage,
    busy,
    saveOfficeHere: async () => {
      if (!currentPos) {
        setGeoError('Activa el permiso de ubicación en el navegador para fijar el despacho.');
        return;
      }
      setBusy(true);
      try {
        const next: OfficeLocationConfig = {
          name: office.name || 'Despacho Contable Téllez Ponce',
          lat: currentPos.lat,
          lng: currentPos.lng,
          radiusMeters: office.radiusMeters || 60,
        };
        await saveOfficeLocation(next);
        setOffice(next);
        setBannerMessage('Ubicación base del despacho (Punto A) actualizada.');
      } finally {
        setBusy(false);
      }
    },
    leaveOffice: async () => {
      setBusy(true);
      try {
        const startPoint = currentPos ?? { lat: office.lat, lng: office.lng };
        await createFieldRoute({
          office,
          startCoords: startPoint,
          customPlace: '',
          radiusInput: 15,
        });
      } finally {
        setBusy(false);
      }
    },
    assignDestination: async (params: {
      clientId: string;
      clientName: string;
      label: string;
      radiusMeters: number;
      saveToClient?: boolean;
    }) => {
      if (!activeRoute) return;
      if (!currentPos) {
        setGeoError('Esperando señal GPS para fijar la ubicación del destino.');
        return;
      }
      setBusy(true);
      try {
        const selectedClient = clients.find((c) => c.id === params.clientId);
        const label = await setDestinationAtCurrentLocation({
          route: activeRoute,
          coords: currentPos,
          selectedClient,
          customPlace: params.label,
          radiusMeters: params.radiusMeters,
          saveCoordsToClient: params.saveToClient ?? true,
        });
        notifiedArrivalRef.current = activeRoute.id;
        notifyArrival(label);
      } finally {
        setBusy(false);
      }
    },
    markArrived: async () => {
      if (!activeRoute) return;
      setBusy(true);
      try {
        await markArrivalAtClient(activeRoute, Date.now());
        notifyArrival(activeRoute.destinationLabel);
      } finally {
        setBusy(false);
      }
    },
    leaveClientToOffice: async () => {
      if (!activeRoute) return;
      setBusy(true);
      try {
        await startReturnToOffice(activeRoute, Date.now());
      } finally {
        setBusy(false);
      }
    },
    finishRoute: async () => {
      if (!activeRoute) return;
      setBusy(true);
      try {
        await finalizeFieldRoute(activeRoute, Date.now());
      } finally {
        setBusy(false);
      }
    },
  };
}