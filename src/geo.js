/**
 * Acquires the most accurate fresh geolocation reading available within maxWaitMs.
 * Uses maximumAge: 0 so stale cached positions are never reused, and samples
 * watchPosition briefly so phones indoors can lock onto GPS satellites instead
 * of returning an initial coarse cell/Wi-Fi estimate.
 */
export function getBestGeoPosition({
  desiredAccuracyMeters = 35,
  maxWaitMs = 7000,
  timeoutMs = 15000,
} = {}) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Location services are not supported by this browser.'));
      return;
    }

    let settled = false;
    let best = null;
    let watchId = null;
    let settleTimer = null;
    let hardTimer = null;

    const finish = (ok, value) => {
      if (settled) return;
      settled = true;
      if (watchId !== null) {
        try {
          navigator.geolocation.clearWatch(watchId);
        } catch {}
      }
      if (settleTimer) clearTimeout(settleTimer);
      if (hardTimer) clearTimeout(hardTimer);
      if (ok) resolve(value);
      else reject(value);
    };

    const toReading = (pos) => ({
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
    });

    hardTimer = setTimeout(() => {
      if (best) {
        finish(true, best);
      } else {
        finish(
          false,
          new Error('Location request timed out. Please enable GPS/Location services and try again.')
        );
      }
    }, timeoutMs);

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const reading = toReading(pos);
        if (
          !best ||
          (reading.accuracy !== null &&
            (best.accuracy === null || reading.accuracy < best.accuracy))
        ) {
          best = reading;
        }

        // Stop early once we have a crisp GPS lock
        if (reading.accuracy !== null && reading.accuracy <= desiredAccuracyMeters) {
          finish(true, best);
          return;
        }

        // Otherwise wait briefly for GPS to refine, then settle with best reading
        if (!settleTimer) {
          settleTimer = setTimeout(() => {
            if (best) finish(true, best);
          }, maxWaitMs);
        }
      },
      (err) => {
        if (best) {
          finish(true, best);
          return;
        }
        // On some browsers/indoors, high-accuracy watchPosition immediately fails with code 2.
        // Fall back to a standard getCurrentPosition lookup before giving up.
        if (err?.code === 2 && typeof navigator.geolocation.getCurrentPosition === 'function') {
          navigator.geolocation.getCurrentPosition(
            (pos) => finish(true, toReading(pos)),
            (fallbackErr) => {
              const msg =
                fallbackErr?.code === 1
                  ? 'Location permission was denied. Please allow location access in your browser settings and retry.'
                  : 'Your device could not determine its GPS position. Move near a window or turn on Precise Location.';
              finish(false, new Error(msg));
            },
            {
              enableHighAccuracy: false,
              maximumAge: 15000,
              timeout: 8000,
            }
          );
          return;
        }
        const msg =
          err?.code === 1
            ? 'Location permission was denied. Please allow location access in your browser settings and retry.'
            : err?.code === 2
            ? 'Your device could not determine its GPS position. Move near a window or turn on Precise Location.'
            : err?.message || 'Could not read your device location.';
        finish(false, new Error(msg));
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: timeoutMs,
      }
    );
  });
}

/**
 * Parses coordinates pasted from Google Maps (e.g. "5.6508, -0.1869" or "5.6508 -0.1869").
 */
export function parseLatLngText(raw) {
  const clean = String(raw || '').trim();
  const match = clean.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return { lat, lng };
}
