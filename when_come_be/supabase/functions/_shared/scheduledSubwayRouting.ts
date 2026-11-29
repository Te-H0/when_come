import type { OdsayPath } from "./odsayClient.ts";

export interface SubwayDeparture {
  day: 1 | 2 | 3;
  time: string;
}
export interface RouteSearchContext extends SubwayDeparture {
  timetableStatus: "used" | "unavailable" | "not_applicable";
  basis?: "registration_reference" | "requested";
}
export interface RouteSegmentLine {
  routeName: string;
  busRouteId: string | null;
  busType: number | null;
  subwayCode: string | null;
}
export interface RouteSegment {
  type: "subway" | "bus";
  sectionMinutes: number;
  startName: string;
  startOdsayId: number | null;
  startArsId: string | null;
  endName: string;
  endOdsayId: number | null;
  endArsId: string | null;
  way: string | null;
  wayCode: 1 | 2 | null;
  lines: RouteSegmentLine[];
  isExpress?: boolean;
}
export interface RouteSearchResult {
  id: string;
  pathType: number | null;
  totalMinutes: number | null;
  totalWalkMeters: number | null;
  totalDistanceMeters: number | null;
  paymentWon: number | null;
  busTransferCount: number | null;
  subwayTransferCount: number | null;
  transferCount: number;
  totalTransferCount: number;
  totalStationCount: number | null;
  segments: RouteSegment[];
  searchContext?: RouteSearchContext;
  schedule?: { departureTime: string; arrivalTime: string };
}
export interface SubwayEndpoints {
  startId: number;
  endId: number;
  startName: string;
  endName: string;
}

const LINE_CODES: Readonly<Record<string, string>> = {
  "1호선": "1001",
  "2호선": "1002",
  "3호선": "1003",
  "4호선": "1004",
  "5호선": "1005",
  "6호선": "1006",
  "7호선": "1007",
  "8호선": "1008",
  "9호선": "1009",
  "공항철도": "1065",
  "경의중앙선": "1063",
  "경춘선": "1067",
  "수인분당선": "1075",
  "신분당선": "1077",
  "우이신설선": "1092",
  "경강선": "1081",
  "서해선": "1093",
  "GTX-A": "1032",
};
const LINE_SUFFIX =
  /\s+((?:수도권\s+)?(?:[1-9]호선|공항철도|경의[.·]?중앙선|경춘선|에버라인|수인[.·]?분당선|신분당선|우이신설선|경강선|서해선|신림선|GTX-A))$/;
function canonicalLineName(name: string): string {
  return name.trim().replace(/^수도권\s+/, "").replace(
    /\s*\((?:급행|일반|직통)\)$/,
    "",
  ).replace(/[.·\s]/g, "");
}
function placeLineName(name: string): string | null {
  const match = name.trim().replace(/\s+/g, " ").match(LINE_SUFFIX);
  return match ? canonicalLineName(match[1]) : null;
}
export function normalizeStationPlaceName(name: string): string {
  return name.trim().replace(/\s+/g, " ").replace(LINE_SUFFIX, "").replace(
    /역$/,
    "",
  );
}
/**
 * Registration discovers reusable commute paths rather than a live departure.
 * Use a representative weekday morning even when the app is opened at night.
 * Keep this policy separate from station identity and explicit legacy requests.
 */
export const REGISTRATION_REFERENCE_DEPARTURE: Readonly<SubwayDeparture> =
  Object.freeze({ day: 1, time: "0800" });
export function isSubwayDeparture(value: unknown): value is SubwayDeparture {
  return isRecord(value) &&
    (value.day === 1 || value.day === 2 || value.day === 3) &&
    typeof value.time === "string" &&
    /^(?:[01]\d|2[0-3])[0-5]\d$/.test(value.time);
}
export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function isId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
function isNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}
function isName(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
function isTime(value: unknown): value is string {
  return typeof value === "string" &&
    /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(value);
}

export function findSubwayEndpoints(
  paths: OdsayPath[],
  startName?: string,
  endName?: string,
): SubwayEndpoints | null {
  if (!startName || !endName) return null;
  for (const path of paths) {
    if (
      path.pathType !== 1 ||
      path.subPath.some((sub) => sub.trafficType !== 1 && sub.trafficType !== 3)
    ) continue;
    const legs = path.subPath.filter((sub) => sub.trafficType === 1);
    const first = legs[0], last = legs[legs.length - 1];
    if (
      !first || !last || !isId(first.startID) || !isId(last.endID) ||
      !first.startName || !last.endName
    ) continue;
    if (
      normalizeStationPlaceName(startName) !==
        normalizeStationPlaceName(first.startName) ||
      normalizeStationPlaceName(endName) !==
        normalizeStationPlaceName(last.endName)
    ) continue;
    const startLine = placeLineName(startName),
      endLine = placeLineName(endName);
    if (
      startLine &&
      !first.lane?.some((line) =>
        line.name && canonicalLineName(line.name) === startLine
      )
    ) continue;
    if (
      endLine &&
      !last.lane?.some((line) =>
        line.name && canonicalLineName(line.name) === endLine
      )
    ) continue;
    return {
      startId: first.startID,
      endId: last.endID,
      startName: first.startName,
      endName: last.endName,
    };
  }
  return null;
}
function parseSegment(value: unknown): RouteSegment | null {
  if (
    !isRecord(value) || value.movingType !== 1 || !isId(value.startID) ||
    !isId(value.endID) ||
    !isName(value.startName) || !isName(value.endName) ||
    !isName(value.laneName) ||
    !isNonNegative(value.sectionTime) ||
    (value.wayCode !== 1 && value.wayCode !== 2) ||
    !isName(value.wayName) ||
    (value.isExpressLane !== "Y" && value.isExpressLane !== "N")
  ) return null;
  // laneID is not the general API subwayCode namespace. Never map it numerically.
  const subwayCode = LINE_CODES[canonicalLineName(value.laneName)];
  if (!subwayCode) return null;
  // Raw circle codes may disagree with Seoul arrival up/down; require an explicit direction.
  if (subwayCode === "1002" && !/(?:내선|외선)/.test(value.wayName)) {
    return null;
  }
  return {
    type: "subway",
    sectionMinutes: value.sectionTime,
    startName: value.startName,
    startOdsayId: value.startID,
    startArsId: null,
    endName: value.endName,
    endOdsayId: value.endID,
    endArsId: null,
    way: value.wayName,
    wayCode: value.wayCode,
    isExpress: value.isExpressLane === "Y",
    lines: [{
      routeName: value.laneName,
      subwayCode,
      busRouteId: null,
      busType: null,
    }],
  };
}
export function routeIdentity(route: RouteSearchResult): string {
  return JSON.stringify(
    route.segments.map(
      (seg) => [
        seg.type,
        seg.startOdsayId,
        seg.endOdsayId,
        seg.lines.map((line) => line.subwayCode ?? line.routeName),
        seg.wayCode,
        seg.isExpress ?? false,
      ],
    ),
  );
}
function arrivalOffset(time: string, reference: string): number {
  const seconds = (text: string): number =>
    text.split(":").reduce((sum, value) => sum * 60 + Number(value), 0);
  const offset = seconds(time) -
    (Number(reference.slice(0, 2)) * 3600 + Number(reference.slice(2)) * 60);
  return (offset + 86400) % 86400;
}
export function parseScheduledRoutes(
  result: unknown,
  endpoints: SubwayEndpoints,
  departure: SubwayDeparture,
): RouteSearchResult[] {
  if (
    !isRecord(result) || result.notificationCode !== 0 ||
    !Array.isArray(result.path)
  ) return [];
  const unique = new Map<string, RouteSearchResult>();
  for (const [index, path] of result.path.entries()) {
    if (
      !isRecord(path) || (path.pathType !== 1 && path.pathType !== 2) ||
      !isRecord(path.info) || !Array.isArray(path.subPath)
    ) continue;
    const info = path.info;
    if (
      !isNonNegative(info.totalTime) || !isTime(info.departureTime) ||
      !isTime(info.arrivalTime) ||
      !isNonNegative(info.transferCount) ||
      !Number.isInteger(info.transferCount)
    ) continue;
    const segments: RouteSegment[] = [];
    let valid = true;
    for (const sub of path.subPath) {
      if (
        !isRecord(sub) ||
        (sub.movingType !== 1 && sub.movingType !== 2 && sub.movingType !== 3)
      ) {
        valid = false;
        break;
      }
      if (sub.movingType !== 1) continue;
      const segment = parseSegment(sub);
      if (!segment) {
        valid = false;
        break;
      }
      if (
        segments.length &&
        normalizeStationPlaceName(segments[segments.length - 1].endName) !==
          normalizeStationPlaceName(segment.startName)
      ) {
        valid = false;
        break;
      }
      segments.push(segment);
    }
    const first = segments[0], last = segments[segments.length - 1];
    if (
      !valid || !first || !last || first.startOdsayId !== endpoints.startId ||
      last.endOdsayId !== endpoints.endId ||
      normalizeStationPlaceName(first.startName) !==
        normalizeStationPlaceName(endpoints.startName) ||
      normalizeStationPlaceName(last.endName) !==
        normalizeStationPlaceName(endpoints.endName) ||
      info.transferCount !== segments.length - 1
    ) continue;
    const route: RouteSearchResult = {
      id: `schedule-${index}`,
      pathType: 1,
      totalMinutes: info.totalTime,
      totalWalkMeters: null,
      totalDistanceMeters: null,
      paymentWon: isNonNegative(info.cardFare) ? info.cardFare : null,
      busTransferCount: 0,
      subwayTransferCount: segments.length,
      transferCount: info.transferCount,
      totalTransferCount: info.transferCount,
      totalStationCount: isNonNegative(info.stationCount)
        ? info.stationCount
        : null,
      segments,
      schedule: {
        departureTime: info.departureTime,
        arrivalTime: info.arrivalTime,
      },
    };
    const identity = routeIdentity(route), previous = unique.get(identity);
    if (
      !previous?.schedule ||
      arrivalOffset(info.arrivalTime, departure.time) <
        arrivalOffset(previous.schedule.arrivalTime, departure.time)
    ) unique.set(identity, route);
  }
  return [...unique.values()];
}
