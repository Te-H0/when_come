import { assertEquals } from "@std/assert";
import { handler } from "../route-search/index.ts";
import {
  normalizeStationPlaceName,
} from "../_shared/scheduledSubwayRouting.ts";
import {
  jsonResponse,
  makeRequest,
  TEST_ENV,
  withEnv,
  withMockFetch,
} from "./helpers.ts";
const BASE = "https://test.supabase.co/functions/v1/route-search";
const ENV = { ODSAY_API_KEY: TEST_ENV.ODSAY_API_KEY };
const REQUEST = {
  startX: 126.859157,
  startY: 37.494546,
  endX: 127.047405,
  endY: 37.547206,
  startName: "개봉역 1호선",
  endName: "뚝섬역 2호선",
  subwayDeparture: { day: 1, time: "0800" },
};
function generalPath() {
  return {
    pathType: 1,
    info: { totalTime: 46, busTransitCount: 0, subwayTransitCount: 2 },
    subPath: [
      {
        trafficType: 1,
        sectionTime: 25,
        startName: "개봉",
        startID: 143,
        endName: "시청",
        endID: 132,
        wayCode: 1,
        lane: [{ name: "수도권 1호선", subwayCode: 1 }],
      },
      {
        trafficType: 1,
        sectionTime: 16,
        startName: "시청",
        startID: 201,
        endName: "뚝섬",
        endID: 210,
        wayCode: 2,
        lane: [{ name: "수도권 2호선", subwayCode: 2 }],
      },
    ],
  };
}
function scheduledPath() {
  return {
    pathType: 1,
    info: {
      totalTime: 46,
      subwayTravelDistance: 22500,
      transferCount: 1,
      stationCount: 21,
      cardFare: 1850,
      departureTime: "08:02:00",
      arrivalTime: "08:48:30",
    },
    subPath: [
      {
        movingType: 1,
        sectionTime: 6,
        laneID: 1,
        laneName: "1호선",
        isExpressLane: "Y",
        startName: "개봉",
        startID: 143,
        endName: "신도림",
        endID: 140,
        wayCode: 1,
        wayName: "용산",
      },
      { movingType: 2, sectionTime: 2 },
      {
        movingType: 1,
        sectionTime: 38,
        laneID: 2,
        laneName: "2호선",
        isExpressLane: "N",
        startName: "신도림",
        startID: 234,
        endName: "뚝섬",
        endID: 210,
        wayCode: 2,
        wayName: "내선순환",
      },
    ],
  };
}
Deno.test("scheduled routes — station suffix normalization excludes restaurants", () => {
  assertEquals(normalizeStationPlaceName("개봉역 1호선"), "개봉");
  assertEquals(normalizeStationPlaceName("뚝섬역 수도권 2호선"), "뚝섬");
  assertEquals(normalizeStationPlaceName("개봉역 맛집"), "개봉역 맛집");
  assertEquals(normalizeStationPlaceName("개봉역앞"), "개봉역앞");
});
function freezeClock(iso: string): () => void {
  const realDate = Date;
  const timestamp = realDate.parse(iso);
  class FrozenDate extends realDate {
    constructor(value?: string | number) {
      super(value ?? timestamp);
    }
    static override now(): number {
      return timestamp;
    }
  }
  Object.defineProperty(globalThis, "Date", {
    value: FrozenDate,
    configurable: true,
    writable: true,
  });
  return () =>
    Object.defineProperty(globalThis, "Date", {
      value: realDate,
      configurable: true,
      writable: true,
    });
}
for (const now of ["2026-11-28T15:30:00Z", "2026-11-29T14:55:00Z"]) {
  Deno.test(`scheduled routes — registration reference remains weekday morning at ${now}`, async () => {
    const restoreClock = freezeClock(now);
    try {
      let calls = 0;
      await withEnv(ENV, () =>
        withMockFetch(async (url) => {
          calls++;
          if (calls === 1) {
            return jsonResponse({ result: { path: [generalPath()] } });
          }
          const parsed = new URL(url);
          assertEquals(parsed.searchParams.get("DAY"), "1");
          assertEquals(parsed.searchParams.get("TIME"), "0800");
          return jsonResponse({
            result: { notificationCode: 0, path: [scheduledPath()] },
          });
        }, async () => {
          const rows = await (await handler(
            makeRequest("POST", BASE, {
              body: { ...REQUEST, subwayDeparture: undefined },
            }),
          )).json();
          assertEquals(calls, 2);
          assertEquals(rows[0].segments[1].startName, "신도림");
          assertEquals(rows[0].searchContext, {
            day: 1,
            time: "0800",
            timetableStatus: "used",
            basis: "registration_reference",
          });
        }));
    } finally {
      restoreClock();
    }
  });
}
Deno.test("scheduled routes — exactly two calls, prepends deduped timetable with original IDs and direction", async () => {
  const called: string[] = [];
  await withEnv(ENV, () =>
    withMockFetch(async (url) => {
      called.push(url);
      if (url.includes("searchPubTransPathT")) {
        return jsonResponse({ result: { path: [generalPath()] } });
      }
      const parsed = new URL(url);
      assertEquals(parsed.pathname.endsWith("/subwayPathSchedule"), true);
      assertEquals(parsed.searchParams.get("SID"), "143");
      assertEquals(parsed.searchParams.get("EID"), "210");
      assertEquals(parsed.searchParams.get("DAY"), "1");
      assertEquals(parsed.searchParams.get("TIME"), "0800");
      assertEquals(parsed.searchParams.has("MID"), false);
      return jsonResponse({
        result: {
          notificationCode: 0,
          path: [scheduledPath(), { ...scheduledPath(), pathType: 2 }],
        },
      });
    }, async () => {
      const res = await handler(makeRequest("POST", BASE, { body: REQUEST }));
      assertEquals(res.status, 200);
      const rows = await res.json();
      assertEquals(called.length, 2);
      assertEquals(rows.length, 2);
      assertEquals(rows[0].id.startsWith("schedule-"), true);
      assertEquals(
        rows[0].segments.map((s: { startName: string }) => s.startName),
        ["개봉", "신도림"],
      );
      assertEquals(rows[0].segments[1].startOdsayId, 234);
      assertEquals(rows[0].segments[0].lines[0].subwayCode, "1001");
      assertEquals(rows[0].segments[0].isExpress, true);
      assertEquals(rows[0].segments[1].wayCode, 2);
      assertEquals(rows[0].transferCount, 1);
      assertEquals(rows[0].totalTransferCount, 1);
      assertEquals(rows[1].totalTransferCount, 1);
      assertEquals(rows[0].schedule, {
        departureTime: "08:02:00",
        arrivalTime: "08:48:30",
      });
      assertEquals(rows[0].searchContext, {
        day: 1,
        time: "0800",
        timetableStatus: "used",
        basis: "requested",
      });
      assertEquals(rows[1].schedule, undefined);
    }));
});
for (const name of ["개봉역 맛집", "개봉역앞", undefined]) {
  Deno.test(`scheduled routes — ${String(name)} does not trigger extra provider call`, async () => {
    let calls = 0;
    await withEnv(ENV, () =>
      withMockFetch(async () => {
        calls++;
        return jsonResponse({ result: { path: [generalPath()] } });
      }, async () => {
        const rows = await (await handler(
          makeRequest("POST", BASE, {
            body: {
              ...REQUEST,
              startName: name,
              endName: name === undefined ? undefined : REQUEST.endName,
            },
          }),
        )).json();
        assertEquals(calls, 1);
        assertEquals(rows[0].searchContext.timetableStatus, "not_applicable");
      }));
  });
}
for (
  const failure of [
    "http",
    "quota",
    "empty",
    "firsttrain",
    "malformed",
    "unknownline",
    "wrongendpoint",
    "missingdirection",
    "ambiguouscircle",
  ]
) {
  Deno.test(`scheduled routes — ${failure} preserves general result with unavailable status`, async () => {
    let calls = 0;
    await withEnv(ENV, () =>
      withMockFetch(async () => {
        calls++;
        if (calls === 1) {
          return jsonResponse({ result: { path: [generalPath()] } });
        }
        if (failure === "http") return new Response("", { status: 500 });
        if (failure === "quota") {
          return jsonResponse({
            error: [{ code: 429, message: "quota exceeded" }],
          });
        }
        if (failure === "empty") {
          return jsonResponse({ result: { notificationCode: 0, path: [] } });
        }
        if (failure === "firsttrain") {
          return jsonResponse({
            result: { notificationCode: 2, path: [scheduledPath()] },
          });
        }
        if (failure === "malformed") {
          return jsonResponse({
            result: { notificationCode: 0, path: [{ subPath: [] }] },
          });
        }
        const path = scheduledPath();
        if (failure === "unknownline") path.subPath[0].laneName = "알수없는선";
        if (failure === "wrongendpoint") path.subPath[0].startID = 999;
        if (failure === "missingdirection") path.subPath[0].wayCode = 0;
        if (failure === "ambiguouscircle") path.subPath[2].wayName = "성수";
        return jsonResponse({ result: { notificationCode: 0, path: [path] } });
      }, async () => {
        const res = await handler(makeRequest("POST", BASE, { body: REQUEST }));
        const rows = await res.json();
        assertEquals(res.status, 200);
        assertEquals(rows.length, 1);
        assertEquals(rows[0].id, "0");
        assertEquals(rows[0].searchContext.timetableStatus, "unavailable");
        assertEquals(rows[0].schedule, undefined);
      }));
  });
}
for (
  const value of [null, { day: 0, time: "0800" }, { day: 1, time: "2460" }, {
    day: 1,
    time: "8:00",
  }]
) {
  Deno.test(`scheduled routes — invalid departure ${JSON.stringify(value)} rejected before API`, async () => {
    let calls = 0;
    await withEnv(ENV, () =>
      withMockFetch(async () => {
        calls++;
        return jsonResponse({});
      }, async () => {
        const res = await handler(
          makeRequest("POST", BASE, {
            body: { ...REQUEST, subwayDeparture: value },
          }),
        );
        assertEquals(res.status, 400);
        assertEquals(
          (await res.json()).error.code,
          "ROUTE_SEARCH_INVALID_INPUT",
        );
        assertEquals(calls, 0);
      }));
  });
}
Deno.test("scheduled routes — a selected line mismatch cannot silently select another station ID", async () => {
  let calls = 0;
  await withEnv(ENV, () =>
    withMockFetch(async () => {
      calls++;
      return jsonResponse({ result: { path: [generalPath()] } });
    }, async () => {
      const res = await handler(
        makeRequest("POST", BASE, {
          body: { ...REQUEST, startName: "개봉역 2호선" },
        }),
      );
      assertEquals(calls, 1);
      assertEquals(
        (await res.json())[0].searchContext.timetableStatus,
        "not_applicable",
      );
    }));
});
Deno.test("scheduled routes — matching general geometry is replaced by timetable data", async () => {
  const general = generalPath();
  general.subPath[0].endName = "신도림";
  general.subPath[0].endID = 140;
  general.subPath[1].startName = "신도림";
  general.subPath[1].startID = 234;
  const path = scheduledPath();
  path.subPath[0].isExpressLane = "N";
  let calls = 0;
  await withEnv(
    ENV,
    () =>
      withMockFetch(async () =>
        jsonResponse({
          result: ++calls === 1
            ? { path: [general] }
            : { notificationCode: 0, path: [path] },
        }), async () => {
        const rows =
          await (await handler(makeRequest("POST", BASE, { body: REQUEST })))
            .json();
        assertEquals(rows.length, 1);
        assertEquals(rows[0].id, "schedule-0");
      }),
  );
});
Deno.test("scheduled routes — duplicate timetable geometry keeps earlier arrival with midnight wrap", async () => {
  const later = scheduledPath(), earlier = scheduledPath();
  later.info.departureTime = "23:50:00";
  later.info.arrivalTime = "00:30:00";
  earlier.info.departureTime = "23:40:00";
  earlier.info.arrivalTime = "00:20:00";
  let calls = 0;
  await withEnv(
    ENV,
    () =>
      withMockFetch(async () =>
        jsonResponse({
          result: ++calls === 1
            ? { path: [generalPath()] }
            : { notificationCode: 0, path: [later, earlier] },
        }), async () => {
        const rows = await (await handler(
          makeRequest("POST", BASE, {
            body: { ...REQUEST, subwayDeparture: { day: 1, time: "2330" } },
          }),
        )).json();
        assertEquals(rows[0].schedule.arrivalTime, "00:20:00");
        assertEquals(
          rows.filter((row: { schedule?: unknown }) => row.schedule).length,
          1,
        );
      }),
  );
});
for (
  const body of [
    null,
    [],
    { ...REQUEST, startX: "126.8" },
    { ...REQUEST, endY: 100 },
    { ...REQUEST, startName: 143 },
    { ...REQUEST, endName: undefined },
  ]
) {
  Deno.test(`scheduled routes — invalid request shape ${JSON.stringify(body)} costs zero provider calls`, async () => {
    let calls = 0;
    await withEnv(ENV, () =>
      withMockFetch(async () => {
        calls++;
        return jsonResponse({});
      }, async () => {
        const res = await handler(makeRequest("POST", BASE, { body }));
        assertEquals(res.status, 400);
        assertEquals(calls, 0);
      }));
  });
}
Deno.test("scheduled routes — general provider failure returns sanitized 502 with one call", async () => {
  let calls = 0;
  await withEnv(ENV, () =>
    withMockFetch(async () => {
      calls++;
      throw new Error("secret provider URL apiKey=do-not-expose");
    }, async () => {
      const res = await handler(makeRequest("POST", BASE, { body: REQUEST }));
      const body = await res.json();
      assertEquals(res.status, 502);
      assertEquals(body.error.code, "ROUTE_SEARCH_PROVIDER_ERROR");
      assertEquals(JSON.stringify(body).includes("do-not-expose"), false);
      assertEquals(calls, 1);
    }));
});
Deno.test("scheduled routes — general and schedule calls share one abort deadline without retries", async () => {
  const signals: Array<AbortSignal | null | undefined> = [];
  await withEnv(ENV, () =>
    withMockFetch(async (_url, options) => {
      signals.push(options?.signal);
      return jsonResponse({
        result: signals.length === 1
          ? { path: [generalPath()] }
          : { notificationCode: 0, path: [scheduledPath()] },
      });
    }, async () => {
      const res = await handler(makeRequest("POST", BASE, { body: REQUEST }));
      assertEquals(res.status, 200);
      assertEquals(signals.length, 2);
      assertEquals(signals[0] instanceof AbortSignal, true);
      assertEquals(signals[0], signals[1]);
    }));
});
Deno.test("scheduled routes — explicit legacy departure is honored rather than registration reference", async () => {
  let calls = 0;
  await withEnv(ENV, () =>
    withMockFetch(async (url) => {
      calls++;
      if (calls === 1) {
        return jsonResponse({ result: { path: [generalPath()] } });
      }
      const parsed = new URL(url);
      assertEquals(parsed.searchParams.get("DAY"), "2");
      assertEquals(parsed.searchParams.get("TIME"), "1330");
      const path = scheduledPath();
      path.info.departureTime = "13:31:00";
      path.info.arrivalTime = "14:17:30";
      return jsonResponse({ result: { notificationCode: 0, path: [path] } });
    }, async () => {
      const rows = await (await handler(
        makeRequest("POST", BASE, {
          body: { ...REQUEST, subwayDeparture: { day: 2, time: "1330" } },
        }),
      )).json();
      assertEquals(calls, 2);
      assertEquals(rows[0].searchContext, {
        day: 2,
        time: "1330",
        timetableStatus: "used",
        basis: "requested",
      });
    }));
});
