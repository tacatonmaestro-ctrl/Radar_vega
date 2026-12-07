export interface GeoPoint {
    lat: number;
    lng: number;
  }
  
  export interface StopCandidate {
    id: string;
    full_name: string;
    pickup_address: string;
    lat: number;
    lng: number;
  }
  
  export interface OrderedStop extends StopCandidate {
    order: number;
    distanceFromPrevKm: number;
  }
  
  export interface ShortestRouteResult {
    orderedStops: OrderedStop[];
    totalDistanceKm: number;
    polylinePath: [number, number][];
  }
  
  export function distanceKm(a: GeoPoint, b: GeoPoint): number {
    const R = 6371;
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);
  
    const h =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  
    return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }
  
  function tourDistanceKm(start: GeoPoint | null, tour: StopCandidate[]): number {
    if (tour.length === 0) return 0;
    let total = 0;
    let prev: GeoPoint | null = start;
  
    for (const stop of tour) {
      if (prev) {
        total += distanceKm(prev, stop);
      }
      prev = stop;
    }
    return total;
  }
  
  /**
   * Calcula un orden de visita corto usando Vecino Más Cercano + mejora 2-opt.
   */
  export function computeShortestRoute(
    startPoint: GeoPoint | null,
    stops: StopCandidate[]
  ): ShortestRouteResult {
    const validStops = stops.filter(
      (s) => Number.isFinite(s.lat) && Number.isFinite(s.lng)
    );
  
    if (validStops.length === 0) {
      return {
        orderedStops: [],
        totalDistanceKm: 0,
        polylinePath: [],
      };
    }
  
    // 1. Vecino más cercano
    const remaining = [...validStops];
    const tour: StopCandidate[] = [];
    let current: GeoPoint =
      startPoint && Number.isFinite(startPoint.lat) && Number.isFinite(startPoint.lng)
        ? startPoint
        : { lat: remaining[0].lat, lng: remaining[0].lng };
  
    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestDist = Infinity;
  
      for (let i = 0; i < remaining.length; i++) {
        const d = distanceKm(current, remaining[i]);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
  
      const [chosen] = remaining.splice(bestIdx, 1);
      tour.push(chosen);
      current = { lat: chosen.lat, lng: chosen.lng };
    }
  
    // 2. Optimización 2-opt para reducir cruces
    let improved = true;
    let bestDist = tourDistanceKm(startPoint, tour);
  
    while (improved && tour.length > 2) {
      improved = false;
      for (let i = 0; i < tour.length - 1; i++) {
        for (let j = i + 1; j < tour.length; j++) {
          const candidate = [
            ...tour.slice(0, i),
            ...tour.slice(i, j + 1).reverse(),
            ...tour.slice(j + 1),
          ];
          const candidateDist = tourDistanceKm(startPoint, candidate);
          if (candidateDist + 1e-6 < bestDist) {
            tour.splice(0, tour.length, ...candidate);
            bestDist = candidateDist;
            improved = true;
          }
        }
      }
    }
  
    // 3. Construir paradas ordenadas y trazo de ruta sugerida
    const orderedStops: OrderedStop[] = [];
    const polylinePath: [number, number][] = [];
  
    if (startPoint && Number.isFinite(startPoint.lat) && Number.isFinite(startPoint.lng)) {
      polylinePath.push([startPoint.lat, startPoint.lng]);
    }
  
    let prevPoint: GeoPoint | null = startPoint;
    let totalKm = 0;
  
    tour.forEach((stop, index) => {
      const distFromPrev = prevPoint ? distanceKm(prevPoint, stop) : 0;
      totalKm += distFromPrev;
      orderedStops.push({
        ...stop,
        order: index + 1,
        distanceFromPrevKm: Number(distFromPrev.toFixed(2)),
      });
      polylinePath.push([stop.lat, stop.lng]);
      prevPoint = { lat: stop.lat, lng: stop.lng };
    });
  
    return {
      orderedStops,
      totalDistanceKm: Number(totalKm.toFixed(2)),
      polylinePath,
    };
  }