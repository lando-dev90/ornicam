// Kortrijk, rounded. Anywhere in the region is close enough.
const LATITUDE = 50.8;
const LONGITUDE = 3.3;

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const J2000 = Date.UTC(2000, 0, 1, 12);

const sin = (degrees: number) => Math.sin(degrees * RAD);
const cos = (degrees: number) => Math.cos(degrees * RAD);

/** Sunrise and sunset on a day such as "2026-12-22", within a minute or two. */
export function sunTimes(day: string): { sunrise: Date; sunset: Date } {
  const noon = Date.parse(`${day}T12:00:00Z`);
  const days = Math.round((noon - J2000) / DAY_MS) - LONGITUDE / 360;
  const anomaly = 357.5291 + 0.98560028 * days;
  const longitude =
    anomaly +
    1.9148 * sin(anomaly) +
    0.02 * sin(2 * anomaly) +
    0.0003 * sin(3 * anomaly) +
    282.9372;
  const transit = days + 0.0053 * sin(anomaly) - 0.0069 * sin(2 * longitude);
  const sinDeclination = sin(longitude) * sin(23.4397);
  const cosDeclination = Math.sqrt(1 - sinDeclination ** 2);
  // The sun is up once its top edge shows, with the bending of light in the air.
  const cosHourAngle =
    (sin(-0.833) - sin(LATITUDE) * sinDeclination) / (cos(LATITUDE) * cosDeclination);
  const halfDay = Math.acos(cosHourAngle) / RAD / 360;
  return {
    sunrise: new Date(J2000 + (transit - halfDay) * DAY_MS),
    sunset: new Date(J2000 + (transit + halfDay) * DAY_MS),
  };
}
