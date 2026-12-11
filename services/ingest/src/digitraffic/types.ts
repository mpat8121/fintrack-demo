/**
 * Raw Digitraffic API shapes (only the fields we use).
 * Swagger: https://rata.digitraffic.fi/swagger/
 *
 * Kept separate from the domain model on purpose: the vendor format can change
 * without leaking into the rest of the system. Same principle as decoding a
 * device's wire protocol at the edge of Telemattica's platform.
 */

/** GET /train-locations/latest: ~100–200 trains, one latest sample each. */
export interface RawTrainLocation {
  trainNumber: number;
  departureDate: string;            // YYYY-MM-DD
  timestamp: string;                // ISO, device time
  location: { type: 'Point'; coordinates: [number, number] }; // [lng, lat]
  speed: number;                    // km/h
  accuracy?: number;
  isGpsLocation?: boolean;
}

/** GET /live-trains?version=N: trains changed since version N. */
export interface RawTrain {
  trainNumber: number;
  departureDate: string;
  version: number;                  // monotonically increasing change counter
  trainType: string;                // e.g. "IC", "PYO"
  trainCategory: string;            // e.g. "Long-distance", "Commuter"
  operatorShortCode: string;
  runningCurrently: boolean;
  cancelled: boolean;
  timeTableRows: RawTimeTableRow[];
}

export interface RawTimeTableRow {
  stationShortCode: string;
  type: 'ARRIVAL' | 'DEPARTURE';
  scheduledTime: string;
  actualTime?: string;              // present once the train has passed
  liveEstimateTime?: string;
  differenceInMinutes?: number;     // actual (or estimate) minus scheduled
  commercialStop?: boolean;
  cancelled: boolean;
}

/** GET /metadata/stations: used to suppress "stopped" alerts at platforms. */
export interface RawStation {
  stationShortCode: string;
  stationName: string;
  passengerTraffic: boolean;
  longitude: number;
  latitude: number;
}
