import type { FuelLocationCoordinates } from '../components/FuelLocationModal';

export function scanLocation(value: unknown, maxAge = 30 * 60_000): FuelLocationCoordinates {
  const { latitude, longitude, capturedAtIso, accuracyMeters } = (value || {}) as FuelLocationCoordinates;
  const age = Date.now() - Date.parse(capturedAtIso);
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
      !Number.isFinite(longitude) || Math.abs(longitude) > 180 ||
      typeof capturedAtIso !== 'string' || !Number.isFinite(age) || age < -60_000 || age > maxAge) {
    throw new Error('Location unavailable or expired. Scan the tank again.');
  }
  return { latitude, longitude, capturedAtIso, accuracyMeters: Number.isFinite(accuracyMeters) ? accuracyMeters : null };
}

export function requestScanLocation(request: Request) {
  const header = request.headers.get('x-tank-location');
  return header === null ? undefined : scanLocation(JSON.parse(header));
}

// The marker preserves active-tank checks for account scans. It grants no access.
export function accountTankScan(request: Request) {
  const location = requestScanLocation(request);
  return location || request.headers.get('x-tank-scan') === '1' ? { location } : undefined;
}
