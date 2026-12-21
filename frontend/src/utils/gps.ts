// src/utils/gps.ts

export interface LocationCoordinates {
  latitude: number;
  longitude: number;
}

/** Wait for the phone to refine its initial location estimate. */
export function waitForAccurateLocation(maxAccuracy: number, signal: AbortSignal): Promise<GeolocationCoordinates> {
  return new Promise((resolve, reject) => {
    const geolocation = navigator.geolocation;
    if (!geolocation) return reject(new Error('This browser does not support location verification.'));

    let watchId: number | undefined;
    let bestAccuracy = Infinity;
    let finished = false;
    const cleanup = () => {
      finished = true;
      window.clearTimeout(deadline);
      if (watchId !== undefined) geolocation.clearWatch(watchId);
      signal.removeEventListener('abort', abort);
    };
    const fail = (message: string) => {
      cleanup();
      reject(new Error(message));
    };
    const abort = () => fail('Location request cancelled.');
    const deadline = window.setTimeout(() => {
      const message = Number.isFinite(bestAccuracy)
        ? `GPS accuracy is too low (best reading: ${Math.round(bestAccuracy)} m; required: ${maxAccuracy} m or better).`
        : 'Your phone did not return a GPS reading.';
      fail(`${message} Enable Precise Location for your browser and retry near a window or outdoors.`);
    }, 25000);
    if (signal.aborted) return abort();
    signal.addEventListener('abort', abort, { once: true });

    try {
      watchId = geolocation.watchPosition(({ coords }) => {
        if (finished) return;
        const { latitude, longitude, accuracy } = coords;
        if (![latitude, longitude, accuracy].every(Number.isFinite)
            || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || accuracy < 0) return;
        bestAccuracy = Math.min(bestAccuracy, accuracy);
        if (accuracy <= maxAccuracy) {
          cleanup();
          resolve(coords);
        }
      }, error => {
        if (!finished && error.code === 1) {
          fail('Allow location access and enable Precise Location for your browser, then retry.');
        }
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 25000 });
      if (finished) geolocation.clearWatch(watchId);
    } catch {
      fail('Could not start location verification. Check browser location permissions and retry.');
    }
  });
}

/**
 * Returns the user's current GPS coordinates.
 */
export function getCurrentLocation(): Promise<LocationCoordinates> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Geolocation is not supported."));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        // Browser geolocation accuracy is an estimate, not the distance from the
        // campus anchor. Desktop Wi-Fi/IP location commonly reports 100-200m.
        // Reject only readings that are too coarse for the attendance radius.
        if (![latitude, longitude, accuracy].every(Number.isFinite) || accuracy < 0 || accuracy > 200) {
          reject(new Error('Your device cannot locate you accurately enough for a 200m attendance session. Enable precise location and retry near a window, or start the session from a GPS-enabled phone.'));
          return;
        }
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      (error) => {
        switch (error.code) {
          case error.PERMISSION_DENIED:
            reject(new Error("Location permission denied."));
            break;

          case error.POSITION_UNAVAILABLE:
            reject(new Error("Location unavailable."));
            break;

          case error.TIMEOUT:
            reject(new Error("Location request timed out."));
            break;

          default:
            reject(new Error("Unable to get current location."));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 20000,
        maximumAge: 30000,
      }
    );
  });
}

/**
 * Calculate distance between two coordinates
 * using the Haversine Formula.
 *
 * Returns distance in meters.
 */
export function calculateDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;

  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.round(R * c);
}

/**
 * Check whether the student is inside the campus.
 */
export function isInsideGeofence(
  currentLat: number,
  currentLng: number,
  campusLat: number,
  campusLng: number,
  radiusMeters: number
): boolean {
  const distance = calculateDistance(
    currentLat,
    currentLng,
    campusLat,
    campusLng
  );

  return distance <= radiusMeters;
}
