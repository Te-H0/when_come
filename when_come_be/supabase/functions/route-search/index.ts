import { corsHeaders } from "../_shared/cors.ts";
import { AppError, errorResponse } from "../_shared/error.ts";
import { withErrorLogging } from "../_shared/middleware.ts";
import {
  searchPubTransPath,
  searchSubwayPathSchedule,
} from "../_shared/odsayClient.ts";
import type {
  CommonErrorCode,
  RouteSearchErrorCode,
} from "../_shared/errorCodes.ts";

import { logAnomaly } from "../_shared/anomaly.ts";
import {
  findSubwayEndpoints,
  isRecord,
  isSubwayDeparture,
  parseScheduledRoutes,
  REGISTRATION_REFERENCE_DEPARTURE,
  routeIdentity,
} from "../_shared/scheduledSubwayRouting.ts";
import type { OdsayPath } from "../_shared/odsayClient.ts";
import type {
  RouteSearchResult,
  RouteSegment,
  RouteSegmentLine,
} from "../_shared/scheduledSubwayRouting.ts";

// ODsay subwayCode → 서울 지하철 API subwayId 매핑
const SUBWAY_CODE_MAP: Record<number, string> = {
  1: "1001",
  2: "1002",
  3: "1003",
  4: "1004",
  5: "1005",
  6: "1006",
  7: "1007",
  8: "1008",
  9: "1009",
  21: "1065", // 공항철도
  22: "1063", // 경의중앙선
  23: "1067", // 경춘선
  24: "1071", // 에버라인
  25: "1075", // 수인분당선
  26: "1077", // 신분당선
  29: "1092", // 우이신설선
  31: "1081", // 경강선
  32: "1093", // 서해선
};

function toSeoulSubwayId(code: number | undefined): string | null {
  if (code == null) return null;
  return SUBWAY_CODE_MAP[code] ?? null;
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") {
      throw new AppError(
        "POST 요청만 허용됩니다",
        405,
        "COMMON_METHOD_NOT_ALLOWED" satisfies CommonErrorCode,
      );
    }

    const deadline = AbortSignal.timeout(10_000);
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new AppError(
        "요청 본문이 올바른 JSON이 아닙니다",
        400,
        "COMMON_INVALID_JSON" satisfies CommonErrorCode,
      );
    }

    if (!isRecord(body)) {
      throw new AppError(
        "검색 조건이 올바르지 않습니다",
        400,
        "ROUTE_SEARCH_INVALID_INPUT" satisfies RouteSearchErrorCode,
      );
    }
    const { startX, startY, endX, endY } = body;
    if (
      startX === undefined || startY === undefined || endX === undefined ||
      endY === undefined ||
      startX === 0 || startY === 0 || endX === 0 || endY === 0
    ) {
      throw new AppError(
        "startX, startY, endX, endY 가 모두 필요합니다",
        400,
        "ROUTE_SEARCH_COORDS_REQUIRED" satisfies RouteSearchErrorCode,
      );
    }
    if (
      typeof startX !== "number" || typeof startY !== "number" ||
      typeof endX !== "number" || typeof endY !== "number" ||
      ![startX, startY, endX, endY].every(Number.isFinite) ||
      Math.abs(startX) > 180 || Math.abs(endX) > 180 || Math.abs(startY) > 90 ||
      Math.abs(endY) > 90
    ) {
      throw new AppError(
        "좌표가 올바르지 않습니다",
        400,
        "ROUTE_SEARCH_INVALID_INPUT" satisfies RouteSearchErrorCode,
      );
    }
    const { startName, endName, subwayDeparture } = body;
    if (
      (startName !== undefined || endName !== undefined) &&
      (typeof startName !== "string" || typeof endName !== "string" ||
        !startName.trim() || !endName.trim() || startName.length > 200 ||
        endName.length > 200)
    ) {
      throw new AppError(
        "출발·도착 이름이 올바르지 않습니다",
        400,
        "ROUTE_SEARCH_INVALID_INPUT" satisfies RouteSearchErrorCode,
      );
    }
    if (subwayDeparture !== undefined && !isSubwayDeparture(subwayDeparture)) {
      throw new AppError(
        "시간표 검색 조건이 올바르지 않습니다",
        400,
        "ROUTE_SEARCH_INVALID_INPUT" satisfies RouteSearchErrorCode,
      );
    }
    const requestedDeparture = isSubwayDeparture(subwayDeparture);
    const departure = requestedDeparture
      ? subwayDeparture
      : REGISTRATION_REFERENCE_DEPARTURE;
    const basis = requestedDeparture ? "requested" : "registration_reference";
    let paths: OdsayPath[];
    try {
      paths = await searchPubTransPath(startX, startY, endX, endY, deadline);
    } catch {
      throw new AppError(
        "경로탐색 제공자 조회에 실패했습니다",
        502,
        "ROUTE_SEARCH_PROVIDER_ERROR" satisfies RouteSearchErrorCode,
      );
    }

    const results: RouteSearchResult[] = paths.map((path, i) => {
      const busTransferCount = path.info.busTransitCount ?? null;
      const subwayTransferCount = path.info.subwayTransitCount ?? null;
      const boardings = path.subPath.filter((sub) =>
        sub.trafficType === 1 || sub.trafficType === 2
      ).length;
      const totalTransferCount = Math.max(0, boardings - 1);

      return {
        id: String(i),
        pathType: path.pathType ?? null,
        totalMinutes: path.info.totalTime ?? null,
        totalWalkMeters: path.info.totalWalk ?? null,
        totalDistanceMeters: path.info.totalDistance ?? null,
        paymentWon: path.info.payment ?? null,
        busTransferCount,
        subwayTransferCount,
        transferCount: totalTransferCount,
        totalTransferCount,
        totalStationCount: path.info.totalStationCount ?? null,
        segments: path.subPath
          .filter((sub) =>
            sub.trafficType !== 3
          )
          .map((sub): RouteSegment => {
            const isSubway = sub.trafficType === 1;
            return {
              type: isSubway ? "subway" : "bus",
              sectionMinutes: sub.sectionTime,
              startName: sub.startName ?? "",
              startOdsayId: sub.startID ?? null,
              startArsId: sub.startArsID || null,
              endName: sub.endName ?? "",
              endOdsayId: sub.endID ?? null,
              endArsId: sub.endArsID || null,
              way: isSubway ? (sub.way ?? null) : null,
              wayCode: isSubway
                ? (sub.wayCode === 1 || sub.wayCode === 2 ? sub.wayCode : null)
                : null,
              lines: sub.lane?.map((l): RouteSegmentLine => ({
                routeName: l.name ?? l.busNo ?? "",
                busRouteId: l.busLocalBlID ?? null,
                busType: l.type ?? null,
                subwayCode: toSeoulSubwayId(l.subwayCode),
              })) ?? [],
            };
          }),
      };
    });

    const endpoints = findSubwayEndpoints(
      paths,
      typeof startName === "string" ? startName : undefined,
      typeof endName === "string" ? endName : undefined,
    );
    let timetableStatus: "used" | "unavailable" | "not_applicable" =
      "not_applicable";
    let combined = results;
    if (endpoints) {
      timetableStatus = "unavailable";
      try {
        const raw = await searchSubwayPathSchedule(
          endpoints.startId,
          endpoints.endId,
          departure.day,
          departure.time,
          deadline,
        );
        const scheduled = parseScheduledRoutes(raw, endpoints, departure);
        if (scheduled.length) {
          timetableStatus = "used";
          const identities = new Set(scheduled.map(routeIdentity));
          combined = [
            ...scheduled,
            ...results.filter((route) => !identities.has(routeIdentity(route))),
          ];
        } else {
          logAnomaly({
            source: "route-search",
            category: "routing.timetable_unavailable",
            detail: { reason: "no_valid_paths" },
          });
        }
      } catch {
        logAnomaly({
          source: "route-search",
          category: "routing.timetable_unavailable",
          detail: { reason: "provider_failure" },
        });
      }
    }
    combined = combined.map((route) => ({
      ...route,
      searchContext: { ...departure, timetableStatus, basis },
    }));

    return new Response(JSON.stringify(combined), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return errorResponse(e, "route-search");
  }
}

if (import.meta.main) Deno.serve(withErrorLogging(handler, "route-search"));
