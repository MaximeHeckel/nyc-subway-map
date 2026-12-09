import type { LiveTrain } from "@/types/transit";
import type { ReplayDay } from "@/types/replay";

/** Random access works equally when scrubbing forwards or backwards. */
export function trainsAtTime(day: ReplayDay, timestamp: number): LiveTrain[] {
  const time = timestamp - day.start;
  const trains: LiveTrain[] = [];

  for (const trip of day.trips) {
    const stops = trip.stops;
    if (time < stops[0][1] || time >= stops.at(-1)![2]) continue;

    let low = 0;
    let high = stops.length - 1;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (stops[middle][2] <= time) low = middle + 1;
      else high = middle;
    }

    const stop = stops[low];
    const previous = stops[low - 1];
    const stopped = time >= stop[1];
    // Missing observations must not become very long invented journeys.
    if (!stopped && (!previous || stop[1] - previous[2] > 1800)) continue;

    trains.push({
      id: trip.id,
      routeId: trip.routeId,
      direction: trip.direction,
      stopId: day.stations[stop[0]],
      fromStopId: previous ? day.stations[previous[0]] : null,
      nextStopId: stops[low + 1] ? day.stations[stops[low + 1][0]] : null,
      status: stopped ? "STOPPED_AT" : "IN_TRANSIT_TO",
      departedAt: previous ? day.start + previous[2] : null,
      arrivalAt: day.start + stop[1],
      updatedAt: timestamp,
      expiresAt: day.start + stop[2],
      estimated: true,
    });
  }

  return trains;
}
