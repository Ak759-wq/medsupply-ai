import type { Dataset, Route } from "@/lib/data/types";
import { haversineKm, round } from "./util";

/** Rural road distances are ~1.35× straight-line distance in Karnataka districts (assumption). */
export const ROAD_FACTOR = 1.35;
/** Average district-vehicle speed including village roads (assumption). */
export const AVG_SPEED_KMPH = 35;
/** Loading, paperwork and handover time per transfer (assumption). */
export const HANDLING_HOURS = 0.5;

/**
 * Build a lookup of road routes between every pair of facilities. Uses explicit
 * `dataset.routes` where given, otherwise estimates from coordinates.
 */
export function buildRoutes(dataset: Dataset): Map<string, Route> {
  const map = new Map<string, Route>();
  for (const r of dataset.routes ?? []) {
    map.set(`${r.from}>${r.to}`, r);
    if (!map.has(`${r.to}>${r.from}`)) map.set(`${r.to}>${r.from}`, { ...r, from: r.to, to: r.from });
  }
  for (const a of dataset.facilities) {
    for (const b of dataset.facilities) {
      if (a.id === b.id || map.has(`${a.id}>${b.id}`)) continue;
      const distanceKm = round(haversineKm(a.lat, a.lng, b.lat, b.lng) * ROAD_FACTOR, 1);
      map.set(`${a.id}>${b.id}`, {
        from: a.id,
        to: b.id,
        distanceKm,
        transitHours: round(distanceKm / AVG_SPEED_KMPH + HANDLING_HOURS, 1),
      });
    }
  }
  return map;
}

/** Route between two facilities, or undefined for the same facility. */
export function getRoute(routes: Map<string, Route>, from: string, to: string): Route | undefined {
  return routes.get(`${from}>${to}`);
}
