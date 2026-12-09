/** Stop times are seconds relative to the start of the selected New York day. */
export type ReplayStop = [station: number, arrival: number, departure: number];

export interface ReplayTrip {
  id: string;
  routeId: string;
  direction: "N" | "S";
  stops: ReplayStop[];
}

export interface ReplayDay {
  date: string;
  start: number;
  end: number;
  stations: string[];
  trips: ReplayTrip[];
  source: string;
}
