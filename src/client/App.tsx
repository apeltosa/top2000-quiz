import { useCallback, useEffect, useRef, useState } from "react";
import type { CurrentSongResponse } from "../shared/types.ts";
import { fetchCurrentSong } from "./api.ts";
import { BroadcastState } from "./components/BroadcastState.tsx";
import { SongCard } from "./components/SongCard.tsx";
import { getLocalTimeZoneName } from "./utils/time.ts";

const POLL_INTERVAL_MS = 15_000;

function readQueryAt(): string | null {
  try {
    return new URLSearchParams(window.location.search).get("at");
  } catch {
    return null;
  }
}

export function App() {
  const [data, setData] = useState<CurrentSongResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clockOffsetSec, setClockOffsetSec] = useState(0);
  const [nowUtcSec, setNowUtcSec] = useState(() =>
    Math.floor(Date.now() / 1000),
  );
  const atParamRef = useRef<string | null>(readQueryAt());
  const refreshingEventRef = useRef<number | null>(null);

  const loadCurrent = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetchCurrentSong({
        at: atParamRef.current,
        signal,
      });
      const localNowSec = Math.floor(Date.now() / 1000);
      setClockOffsetSec(response.serverTimeUtc - localNowSec);
      setNowUtcSec(response.serverTimeUtc);
      setData(response);
      setError(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setError(err instanceof Error ? err.message : "Unable to sync quiz state");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadCurrent(controller.signal);

    const pollId = window.setInterval(() => {
      void loadCurrent();
    }, POLL_INTERVAL_MS);

    return () => {
      controller.abort();
      window.clearInterval(pollId);
    };
  }, [loadCurrent]);

  useEffect(() => {
    const tickId = window.setInterval(() => {
      const current = Math.floor(Date.now() / 1000) + clockOffsetSec;
      setNowUtcSec(current);
    }, 1000);

    return () => {
      window.clearInterval(tickId);
    };
  }, [clockOffsetSec]);

  useEffect(() => {
    if (!data || data.nextEventUtc === null || atParamRef.current !== null) {
      return;
    }

    if (
      nowUtcSec >= data.nextEventUtc &&
      refreshingEventRef.current !== data.nextEventUtc
    ) {
      refreshingEventRef.current = data.nextEventUtc;
      void loadCurrent();
    }
  }, [data, nowUtcSec, loadCurrent]);

  const localTz = getLocalTimeZoneName();

  return (
    <main className="app-shell">
      <header className="app-header">
        <p className="app-kicker">NPO Radio 2 · 2026</p>
        <h1 className="app-title">Top 2000 Quiz</h1>
      </header>

      {error && (
        <div className="status-banner status-error" role="alert">
          {error}
        </div>
      )}

      {!data && !error && (
        <section className="card state-card" aria-busy="true">
          <p className="state-copy">Tuning in to the Top 2000 schedule…</p>
        </section>
      )}

      {data && data.status === "playing" && data.song && (
        <SongCard
          song={data.song}
          upcomingSong={data.upcomingSong}
          nowUtcSec={nowUtcSec}
        />
      )}

      {data && data.status !== "playing" && (
        <BroadcastState
          status={data.status}
          nowUtcSec={nowUtcSec}
          nextEventUtc={data.nextEventUtc}
          upcomingSong={data.upcomingSong}
        />
      )}

      <footer className="app-footer">
        Synced with server schedule · Local time zone: {localTz}
      </footer>
    </main>
  );
}
