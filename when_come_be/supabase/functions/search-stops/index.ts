import { corsHeaders } from "../_shared/cors.ts"
import { AppError, errorResponse } from "../_shared/error.ts"
import { withErrorLogging } from "../_shared/middleware.ts"
import { searchStation, odsaySubwayTypeToSubwayCode, type OdsayStation } from "../_shared/odsayClient.ts"
import type {
  StopErrorCode,
  CommonErrorCode,
} from "../_shared/errorCodes.ts"

// ─── 서울 버스 API: getStationByUid 응답 타입 ───────────────────────────────
interface SeoulBusStationByUidItem {
  stNm: string   // 정류장명
  arsId: string  // ARS 번호
}

interface SeoulBusStationByUidResponse {
  msgBody?: { itemList?: SeoulBusStationByUidItem[] }
}

function isSeoulBusStationByUidResponse(val: unknown): val is SeoulBusStationByUidResponse {
  return typeof val === "object" && val !== null && "msgBody" in val
}

function seoulBusApiKey(): string {
  const key = Deno.env.get("SEOUL_BUS_API_KEY")
  if (!key) throw new AppError("SEOUL_BUS_API_KEY not configured", 500)
  return key
}

// ─── ARS 번호로 서울버스 API 정류장 조회 ────────────────────────────────────
async function fetchStationNameByArsId(arsId: string): Promise<string | null> {
  const url = `http://ws.bus.go.kr/api/rest/stationinfo/getStationByUid` +
    `?serviceKey=${seoulBusApiKey()}&arsId=${arsId}&resultType=json`

  const res = await fetch(url)
  if (!res.ok) return null  // 서울버스 API 실패 → fallback

  const raw: unknown = await res.json()
  if (!isSeoulBusStationByUidResponse(raw)) return null

  const item = raw.msgBody?.itemList?.find(item => item.arsId === arsId)
  return item?.stNm ?? null
}

// ─── ARS 번호 검색: 서울버스 → ODsay 이름 검색 → arsId 매칭 ──────────────────
async function searchByArsId(arsId: string): Promise<OdsayStation[]> {
  const stNm = await fetchStationNameByArsId(arsId).catch(() => null)

  // 서울버스 API 실패 또는 결과 없음 → 이름 검색 fallback
  const query = stNm ?? arsId
  const stations = await searchStation(query)

  // Same-name stops may serve opposite directions. Only an exact ARS is safe.
  return stations.filter((station) => station.arsID === arsId)
}

// ─── 핸들러 ─────────────────────────────────────────────────────────────────
export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })

  try {
    if (req.method !== "GET") throw new AppError("GET 요청만 허용됩니다", 405, "COMMON_METHOD_NOT_ALLOWED" satisfies CommonErrorCode)

    const { searchParams } = new URL(req.url)
    const q = searchParams.get("q")?.trim()
    if (!q) throw new AppError("q 파라미터가 필요합니다", 400, "STOP_QUERY_REQUIRED" satisfies StopErrorCode)

    // Printed Seoul stop numbers use NN-NNN. Preserve leading zeroes.
    const query = /^\d{2}-\d{3}$/.test(q) ? q.replace("-", "") : q
    const isArsId = /^\d{4,6}$/.test(query)
    const stations = isArsId ? await searchByArsId(query) : await searchStation(q, { includeSubway: true })

    const data = stations
      .map((s) => {
        // stationClass=2(지하철) 응답은 stationClass 필드가 있음.
        // stationClass 미포함 구 포맷 fallback: type===2 (stationClass 미지정 단일 호출)
        const isSubway = (s.stationClass !== undefined) ? s.stationClass === 2 : s.type === 2

        const base = {
          id: String(s.stationID),
          name: s.stationName,
          type: isSubway ? "subway" : "bus",
          lat: s.y,
          lng: s.x,
          arsId: s.arsID || null,
        }

        if (!isSubway) return base

        // 지하철 row에만 호선 정보 추가
        return {
          ...base,
          laneName: s.laneName ?? null,
          subwayCode: s.type != null ? odsaySubwayTypeToSubwayCode(s.type) : null,
        }
      })
      // 지하철(subway)을 버스보다 앞에 배치 — ARS 번호 검색 경로에서는 항상 bus만 있으므로 무해
      .sort((a, b) => {
        if (a.type === b.type) return 0
        return a.type === "subway" ? -1 : 1
      })

    return new Response(JSON.stringify(data), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  } catch (e) {
    return errorResponse(e, "search-stops")
  }
}

if (import.meta.main) Deno.serve(withErrorLogging(handler, "search-stops"))
