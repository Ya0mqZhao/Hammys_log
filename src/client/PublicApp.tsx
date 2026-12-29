import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type TouchEvent as ReactTouchEvent } from 'react';
import type { Activity, EntryType, WeekResponse } from '../shared/types';
import { getWeek, giveHeadRub } from './api';
import { addDaysKey, formatDayLong, formatSceneDay, weekdayIndex } from './dates';
import { HamsterRoom, activityForEntry } from './HamsterRoom';
import { LogOverlay, WeekOverlay } from './RoomOverlays';
import { PixelMoon, PixelPaw } from './icons';
import './room.css';

type Sky = 'day' | 'dusk' | 'night';

function skyFor(hour: number): Sky {
  if (hour >= 8 && hour < 17) return 'day';
  if (hour >= 17 && hour < 20) return 'dusk';
  return 'night';
}

interface StageLayout {
  shell: CSSProperties;
  fit: CSSProperties;
}

// The room always stays landscape. On a portrait screen the whole stage turns
// a quarter turn, so the room fills the view without a portrait layout.
function measureStage(): StageLayout {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const portrait = vh > vw;
  const longSide = Math.max(vw, vh);
  const shortSide = Math.min(vw, vh);
  const fitWidth = Math.min(longSide, (shortSide * 16) / 9);
  const fitHeight = (fitWidth * 9) / 16;

  const shell: CSSProperties = portrait
    ? {
        position: 'fixed',
        top: 0,
        left: 0,
        width: `${vh}px`,
        height: `${vw}px`,
        transform: 'rotate(90deg) translateY(-100%)',
        transformOrigin: 'top left',
      }
    : {
        position: 'fixed',
        top: 0,
        left: 0,
        width: `${vw}px`,
        height: `${vh}px`,
      };

  return {
    shell,
    fit: {
      width: `${Math.max(1, Math.floor(fitWidth))}px`,
      height: `${Math.max(1, Math.floor(fitHeight))}px`,
    },
  };
}

function useStageLayout(): StageLayout {
  const [layout, setLayout] = useState<StageLayout>(() => measureStage());

  useEffect(() => {
    const update = () => setLayout(measureStage());
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);

  return layout;
}

export function PublicApp() {
  const [week, setWeek] = useState<WeekResponse | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rubNote, setRubNote] = useState(false);
  const [weekOpen, setWeekOpen] = useState(false);
  const [overlayType, setOverlayType] = useState<EntryType | null>(null);
  const requestId = useRef(0);
  const rubTimer = useRef<number | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const layout = useStageLayout();

  const loadWeek = useCallback(async (start?: string, preferredDay?: string | null, showSpinner = true) => {
    const id = ++requestId.current;
    if (showSpinner) setLoading(true);
    try {
      const data = await getWeek(start);
      if (id !== requestId.current) return;
      setWeek(data);
      setSelectedDay((current) => {
        const wanted = preferredDay ?? current;
        if (wanted && data.days.some((day) => day.date === wanted)) return wanted;
        if (data.weekStart === data.currentWeekStart) return data.today;
        return data.weekStart;
      });
      setError('');
    } catch (caught) {
      if (id !== requestId.current) return;
      if (showSpinner) {
        setError(caught instanceof Error ? caught.message : 'Could not load Manqi’s days. Please try again.');
      }
    } finally {
      if (id === requestId.current && showSpinner) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWeek(undefined, null, true);
  }, [loadWeek]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
      if (rubTimer.current) window.clearTimeout(rubTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!weekOpen && !overlayType) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setWeekOpen(false);
        setOverlayType(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [weekOpen, overlayType]);

  const weekStart = week?.weekStart;
  useEffect(() => {
    if (!weekStart) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') void loadWeek(weekStart, null, false);
    };
    const timer = window.setInterval(refresh, 25000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [weekStart, loadWeek]);

  const changeWeek = (delta: number) => {
    if (!week || !selectedDay) return;
    const targetStart = addDaysKey(week.weekStart, delta * 7);
    if (targetStart > week.currentWeekStart) return;
    let targetDay = addDaysKey(targetStart, weekdayIndex(selectedDay));
    if (targetStart === week.currentWeekStart && targetDay > week.today) targetDay = week.today;
    void loadWeek(targetStart, targetDay, true);
  };

  const selectedLog = useMemo(
    () => week?.days.find((day) => day.date === selectedDay) || null,
    [week, selectedDay],
  );
  const entries = selectedLog?.entries || [];
  const latest = entries.length ? entries[entries.length - 1] : null;
  const isToday = Boolean(week && selectedDay === week.today);
  // On today's room Manqi acts out the newest log overall. A past day replays
  // the last thing logged on that day.
  const latestEntry = isToday ? week?.latestEntry ?? null : latest;
  const activity: Activity = latestEntry ? activityForEntry(latestEntry) : 'idle';

  const dayLabel = week && selectedDay ? formatSceneDay(selectedDay, isToday) : '';
  const dayName = week && selectedDay ? formatDayLong(selectedDay) : '';
  const sky: Sky = week && isToday ? skyFor(week.nowHour) : 'day';

  const handleHeadRub = () => {
    void giveHeadRub().catch(() => undefined);
    setRubNote(true);
    if (rubTimer.current) window.clearTimeout(rubTimer.current);
    rubTimer.current = window.setTimeout(() => setRubNote(false), 2200);
  };

  const handleBackToToday = () => {
    setWeekOpen(false);
    setOverlayType(null);
    if (!week) return;
    void loadWeek(undefined, week.today, true);
  };

  const handleTouchStart = (event: ReactTouchEvent) => {
    if (weekOpen || overlayType) return;
    const touch = event.changedTouches[0];
    touchStart.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (event: ReactTouchEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start || weekOpen || overlayType) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 58 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    changeWeek(dx > 0 ? -1 : 1);
  };

  if (!week) {
    return (
      <div className="room-viewport">
        <div className="room-shell" style={layout.shell}>
          <div className="room-state">
            <div className="room-state-card" role="status">
              {error ? (
                <>
                  <span className="state-emoji" aria-hidden="true">
                    <PixelMoon />
                  </span>
                  <h1>Manqi is hiding for a moment.</h1>
                  <p>{error}</p>
                  <button className="btn btn-primary" type="button" onClick={() => void loadWeek(undefined, null, true)}>
                    Try again
                  </button>
                </>
              ) : (
                <>
                  <span className="paw-loader" aria-hidden="true">
                    <PixelPaw />
                  </span>
                  <h1>Waking up the hamster…</h1>
                  <p>Just a tiny moment.</p>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="room-viewport">
      <div className="room-shell" style={layout.shell}>
        <div
          className="room-fit"
          style={layout.fit}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <HamsterRoom
            key={selectedDay || 'day'}
            activity={activity}
            latestEntry={latestEntry}
            overlayOpen={Boolean(overlayType)}
            dayLabel={dayLabel}
            isToday={isToday}
            sky={sky}
            rubbing={rubNote}
            onHeadRub={handleHeadRub}
            onOpenWeek={() => {
              setOverlayType(null);
              setWeekOpen(true);
            }}
            onSelectObject={(type) => {
              setWeekOpen(false);
              setOverlayType(type);
            }}
          />

          {loading && (
            <span className="scene-loading" role="status" aria-label="Loading this week">
              <span className="paw-loader" aria-hidden="true">
                <PixelPaw />
              </span>
            </span>
          )}

          {weekOpen && (
            <WeekOverlay
              week={week}
              selectedDay={selectedDay || week.today}
              onChangeWeek={changeWeek}
              onSelectDay={(date) => {
                setSelectedDay(date);
                setWeekOpen(false);
              }}
              onBackToToday={handleBackToToday}
              onClose={() => setWeekOpen(false)}
            />
          )}

          {overlayType && (
            <LogOverlay
              type={overlayType}
              week={week}
              selectedDay={selectedDay || week.today}
              isToday={isToday}
              onClose={() => setOverlayType(null)}
              onSaved={async () => {
                await loadWeek(undefined, week.today, false);
              }}
              onBackToToday={handleBackToToday}
            />
          )}
        </div>
      </div>
    </div>
  );
}
