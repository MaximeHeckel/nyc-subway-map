import assert from "node:assert/strict";
import test from "node:test";
import {
  dayBounds,
  previousNewYorkDay,
  formatReplayTime,
} from "../src/lib/replayTime";
import {
  buildReplayDay,
  type ArchiveTables,
} from "../src/lib/server/replayArchive";
import { trainsAtTime } from "../src/features/SubwayMap/model/replay";
import { liveProgress } from "../src/features/SubwayMap/model/livePositions";
import type { ReplayDay } from "../src/types/replay";

const bounds = dayBounds("2026-11-26");
const day: ReplayDay = {
  date: "2026-11-26",
  ...bounds,
  source: "test",
  stations: ["101", "102", "103"],
  trips: [
    {
      id: "one",
      routeId: "1",
      direction: "S",
      stops: [
        [0, 0, 20],
        [1, 120, 140],
        [2, 240, 260],
      ],
    },
  ],
};

test("past day uses New York midnight and 23/25-hour DST days", () => {
  assert.equal(
    previousNewYorkDay(new Date("2026-11-27T02:00:00Z")),
    "2026-11-25",
  );
  assert.equal(bounds.start, Date.parse("2026-11-26T05:00:00Z") / 1000);
  for (const [date, hours] of [
    ["2026-03-08", 23],
    ["2026-11-01", 25],
  ] as const) {
    const range = dayBounds(date);
    assert.equal(range.end - range.start, hours * 3600);
  }
  assert.match(formatReplayTime(bounds.start), /12:00.*AM/);
});

test("scrubbing resolves station dwell and travel identically in either direction", () => {
  const at = (offset: number) => trainsAtTime(day, day.start + offset);
  assert.equal(at(-1).length, 0);
  assert.equal(at(10)[0].status, "STOPPED_AT");
  const halfway = at(70)[0];
  assert.equal(halfway.fromStopId, "101");
  assert.equal(halfway.stopId, "102");
  assert.equal(
    liveProgress({ ...halfway, fromIndex: 0, toIndex: 10 }, day.start + 70),
    5,
  );
  assert.equal(at(130)[0].status, "STOPPED_AT");
  assert.equal(at(230)[0].stopId, "103");
  assert.deepEqual(at(70)[0], halfway);
  assert.equal(at(260).length, 0);
});

test("large observation gaps do not create long imaginary train journeys", () => {
  const sparse: ReplayDay = {
    ...day,
    trips: [
      {
        ...day.trips[0],
        stops: [
          [0, 0, 20],
          [1, 4000, 4020],
        ],
      },
    ],
  };
  assert.equal(trainsAtTime(sparse, day.start + 2000).length, 0);
  assert.equal(trainsAtTime(sparse, day.start + 4001).length, 1);
});

test("archive conversion keeps overnight trains, normalizes IDs, and ignores unobserved stops", () => {
  const stop = (
    id: string,
    arrival: number,
    departure: number,
    observed = true,
  ) => ({
    trip_uid: "overnight",
    stop_id: id,
    arrival_time: String(bounds.start + arrival),
    departure_time: String(bounds.start + departure),
    marked_past: observed ? String(bounds.start + departure + 2) : "",
  });
  const tables: ArchiveTables = {
    trips: [{ trip_uid: "overnight", route_id: "6X", direction_id: "0" }],
    stops: [
      stop("101N", -60, -40),
      stop("102N", 60, 80),
      stop("103N", 120, 140, false),
    ],
  };
  const result = buildReplayDay(day.date, [tables, tables]);
  assert.equal(result.trips.length, 1);
  assert.equal(result.trips[0].routeId, "6");
  assert.equal(result.trips[0].stops.length, 2);
  assert.deepEqual(result.stations, ["101", "102"]);
  assert.equal(trainsAtTime(result, result.start)[0].status, "IN_TRANSIT_TO");
  assert.throws(
    () => buildReplayDay(day.date, [{ trips: [], stops: [] }]),
    /No recorded trains/,
  );
});
