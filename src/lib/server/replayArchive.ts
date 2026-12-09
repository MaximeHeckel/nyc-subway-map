import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { extract } from "tar-stream";
import { XzReadableStream } from "xz-decompress";
import { parse } from "csv-parse/sync";
import type { ReplayDay, ReplayTrip } from "@/types/replay";
import { dayBounds, previousNewYorkDay, shiftDate } from "../replayTime";
import { routeOrder } from "@/data/routes";

const aliases: Record<string, string> = {
  GS: "ST",
  S: "ST",
  FS: "SF",
  H: "SR",
  SI: "SIR",
  "6X": "6",
  "7X": "7",
  FX: "F",
};
type Row = Record<string, string>;
export interface ArchiveTables {
  trips: Row[];
  stops: Row[];
}

/** Stream the small processed CSV archive, never the multi-gigabyte raw feed. */
export async function readArchive(
  body: ReadableStream<Uint8Array>,
): Promise<ArchiveTables> {
  const tar = extract();
  const tables: ArchiveTables = { trips: [], stops: [] };
  let bytes = 0;
  const limit = new Transform({
    transform(chunk, _encoding, callback) {
      bytes += chunk.length;
      callback(
        bytes > 80 * 1024 * 1024
          ? new Error("Archive exceeds size limit")
          : null,
        chunk,
      );
    },
  });

  tar.on("entry", (header, stream, next) => {
    const kind = header.name.endsWith("_stop_times.csv")
      ? "stops"
      : header.name.endsWith("_trips.csv")
        ? "trips"
        : null;
    const chunks: Buffer[] = [];
    stream.on("data", (chunk) => {
      if (kind) chunks.push(Buffer.from(chunk as Uint8Array));
    });
    stream.on("end", () => {
      try {
        if (kind)
          tables[kind] = parse(Buffer.concat(chunks), {
            columns: true,
            skip_empty_lines: true,
            bom: true,
          });
        next();
      } catch (error) {
        tar.destroy(error as Error);
      }
    });
    stream.on("error", (error) => tar.destroy(error));
  });

  await pipeline(
    Readable.fromWeb(new XzReadableStream(body) as never),
    limit,
    tar,
  );
  if (!tables.trips.length || !tables.stops.length)
    throw new Error("Archive is missing train data");
  return tables;
}

export function buildReplayDay(
  date: string,
  archives: ArchiveTables[],
): ReplayDay {
  const { start, end } = dayBounds(date);
  const stations: string[] = [];
  const stationIds = new Map<string, number>();
  const trips = new Map<string, ReplayTrip>();

  for (const archive of archives) {
    const metadata = new Map(archive.trips.map((row) => [row.trip_uid, row]));
    const grouped = new Map<string, Row[]>();
    for (const row of archive.stops) {
      // Future predictions for stops never observed passing are not a recorded trip.
      if (!row.marked_past) continue;
      const stops = grouped.get(row.trip_uid) ?? [];
      stops.push(row);
      grouped.set(row.trip_uid, stops);
    }

    for (const [id, rows] of grouped) {
      const meta = metadata.get(id);
      if (!meta) continue;
      const routeId = aliases[meta.route_id] ?? meta.route_id;
      if (!routeOrder.includes(routeId)) continue;

      const trip: ReplayTrip = {
        id,
        routeId,
        direction: meta.direction_id === "1" ? "S" : "N",
        stops: [],
      };
      for (const row of rows) {
        const arrival = Number(row.arrival_time || row.departure_time);
        const departure = Number(row.departure_time || row.arrival_time);
        if (
          !Number.isFinite(arrival) ||
          !Number.isFinite(departure) ||
          arrival <= 0 ||
          departure < arrival
        )
          continue;
        const previous = trip.stops.at(-1);
        if (previous && arrival < start + previous[2]) continue;

        const stopId = row.stop_id.replace(/[NS]$/, "");
        let station = stationIds.get(stopId);
        if (station === undefined) {
          station = stations.length;
          stations.push(stopId);
          stationIds.set(stopId, station);
        }
        trip.stops.push([station, arrival - start, departure - start]);
      }
      if (
        trip.stops.length < 2 ||
        trip.stops[0][1] >= end - start ||
        trip.stops.at(-1)![2] < 0
      )
        continue;
      // Adjacent archive days can contain the same overnight trip.
      if (trip.stops.length > (trips.get(id)?.stops.length ?? 0))
        trips.set(id, trip);
    }
  }

  if (!trips.size) throw new Error("No recorded trains for this day");
  return {
    date,
    start,
    end,
    stations,
    trips: [...trips.values()],
    source: "https://subwaydata.nyc",
  };
}

let cached: ReplayDay | undefined;
let pending: { date: string; promise: Promise<ReplayDay> } | undefined;

export async function getPastDay(now = new Date()) {
  const date = previousNewYorkDay(now);
  if (cached?.date === date) return cached;
  if (pending?.date === date) return pending.promise;

  const promise = (async () => {
    const archives: ArchiveTables[] = [];
    // Include the preceding service day's overnight trains, then clip to local midnight.
    for (const day of [shiftDate(date, -1), date]) {
      const response = await fetch(
        `https://subwaydata.nyc/data/subwaydatanyc_${day}_csv.tar.xz`,
        { signal: AbortSignal.timeout(30_000) },
      );
      if (!response.ok || !response.body)
        throw new Error(`Archive for ${day} is not available yet`);
      archives.push(await readArchive(response.body));
    }
    const result = buildReplayDay(date, archives);
    cached = result;
    return result;
  })();
  pending = { date, promise };

  try {
    return await promise;
  } finally {
    if (pending?.promise === promise) pending = undefined;
  }
}
