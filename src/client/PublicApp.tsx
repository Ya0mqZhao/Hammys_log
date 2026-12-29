import { useCallback, useEffect, useMemo, useRef, useState, type TouchEvent as ReactTouchEvent } from 'react';
import type { Activity, Entry, WeekResponse } from '../shared/types';
import { getWeek, giveHeadRub } from './api';
import {
  addDaysKey,
  countLabel,
  formatDayLong,
  formatSceneDay,
  formatWeekRange,
  dayNumber,
  weekdayIndex,
  weekdayLetter,
} from './dates';
import { EntryCard } from './EntryCard';
import { HamsterRoom } from './HamsterRoom';
import { BrandMark, PixelHeart, PixelMoon, PixelPaw, PixelPencil } from './icons';

type Sky = 'day' | 'dusk' | 'night';

function skyFor(hour: number): Sky {
  if (hour >= 8 && hour < 17) return 'day';
  if (hour >= 17 && hour < 20) return 'dusk';
  return 'night';
}

function sceneCopy(
  activity: Activity,
  latest: Entry | null,
  isToday: boolean,
): { headline: string; note: string } {
  const manqi = isToday ? 'Manqi is' : 'Manqi was';
  switch (activity) {
    case 'water':
      return {
        headline: `${manqi} drinking ${latest?.title || 'some water'}`,
        note: 'A little sip from the water bottle.',
      };
    case 'wheel':
      return {
        headline: `${manqi} running on the wheel`,
        note: latest ? `On the way to: ${latest.title}` : 'A quick run.',
      };
    case 'food':
      return {
        headline: `${manqi} eating ${latest?.title || 'a snack'}`,
        note: latest?.details || (latest?.rating ? `Rated ${latest.rating} out of 5 stars.` : 'Nibble, nibble, nibble.'),
      };
    case 'sleep':
      return {
        headline: `${manqi} tucked in for a nap`,
        note: 'Sleepy time. Shhh.',
      };
    case 'work':
      return {
        headline: `${manqi} working at the table`,
        note: latest ? [latest.title, latest.details].filter(Boolean).join(' · ') : 'Busy, busy.',
      };
    case 'feeling':
      return {
        headline: `${manqi} having a quiet moment`,
        note: latest ? latest.title : 'A small feeling.',
      };
    default:
      return isToday
        ? { headline: 'Manqi is pottering about', note: 'No logs yet today. Come back after Manqi writes one.' }
        : { headline: 'Manqi had a quiet day', note: 'No logs were left on this day.' };
  }
}

export function PublicApp() {
  const [week, setWeek] = useState<WeekResponse | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rubNote, setRubNote] = useState(false);
  const requestId = useRef(0);
  const rubTimer = useRef<number | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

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
    return () => {
      if (rubTimer.current) window.clearTimeout(rubTimer.current);
    };
  }, []);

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
  const activity: Activity = latest ? latest.type : 'idle';

  const isToday = Boolean(week && selectedDay === week.today);
  const dayLabel = week && selectedDay ? formatSceneDay(selectedDay, isToday) : '';
  const dayName = week && selectedDay ? formatDayLong(selectedDay) : '';
  const sky: Sky = week && isToday ? skyFor(week.nowHour) : 'day';
  const copy = sceneCopy(activity, latest, isToday);
  const canGoNext = Boolean(week && week.weekStart < week.currentWeekStart);

  const handleHeadRub = () => {
    void giveHeadRub().catch(() => undefined);
    setRubNote(true);
    if (rubTimer.current) window.clearTimeout(rubTimer.current);
    rubTimer.current = window.setTimeout(() => setRubNote(false), 2200);
  };

  const handleTouchStart = (event: ReactTouchEvent) => {
    const touch = event.changedTouches[0];
    touchStart.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (event: ReactTouchEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 58 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    changeWeek(dx > 0 ? -1 : 1);
  };

  if (!week) {
    return (
      <div className="page">
        <main className="public-shell">
          <header className="site-header">
            <div className="brand">
              <span className="brand-mark" aria-hidden="true">
                <BrandMark />
              </span>
              <div>
                <h1 className="brand-name">Manqi&apos;s Day</h1>
                <p className="brand-tag">a little hamster diary</p>
              </div>
            </div>
          </header>
          <div className="state-card" role="status">
            {error ? (
              <>
                <span className="state-emoji" aria-hidden="true">
                  <PixelMoon />
                </span>
                <h2>Manqi is hiding for a moment.</h2>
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
                <h2>Waking up the hamster…</h2>
                <p>Just a tiny moment.</p>
              </>
            )}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="page">
      <main className="public-shell">
        <header className="site-header">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <BrandMark />
            </span>
            <div>
              <h1 className="brand-name">Manqi&apos;s Day</h1>
              <p className="brand-tag">a little hamster diary</p>
            </div>
          </div>
          <a className="admin-link" href="/admin" aria-label="Open Manqi&apos;s private log">
            <PixelPencil size={16} />
            <span>Manqi&apos;s log</span>
          </a>
        </header>

        <section className="week-card" aria-label="Choose a week and day">
          <div className="week-head">
            <button
              className="week-arrow"
              type="button"
              onClick={() => changeWeek(-1)}
              aria-label="Go to the previous week"
            >
              <span aria-hidden="true">&lt;</span>
            </button>
            <div className="week-title">
              <span className="eyebrow">A week with Manqi</span>
              <strong>{formatWeekRange(week.weekStart, week.weekEnd)}</strong>
            </div>
            <button
              className="week-arrow"
              type="button"
              onClick={() => changeWeek(1)}
              disabled={!canGoNext}
              aria-label="Go to the next week"
            >
              <span aria-hidden="true">&gt;</span>
            </button>
          </div>

          <div className="week-days" role="group" aria-label="Days of this week">
            {week.days.map((day) => {
              const future = day.date > week.today;
              const selected = day.date === selectedDay;
              const today = day.date === week.today;
              const count = day.entries.length;
              return (
                <button
                  key={day.date}
                  type="button"
                  className={`day-button${selected ? ' is-selected' : ''}${today ? ' is-today' : ''}${count ? ' has-logs' : ''}`}
                  disabled={future}
                  aria-pressed={selected}
                  aria-label={`${formatDayLong(day.date)}${today ? ', today' : ''}${count ? `, ${count} log${count === 1 ? '' : 's'}` : ', no logs'}`}
                  onClick={() => setSelectedDay(day.date)}
                >
                  <span className="day-letter" aria-hidden="true">{weekdayLetter(day.date)}</span>
                  <span className="day-number">{dayNumber(day.date)}</span>
                  <span className="day-foot" aria-hidden="true">
                    {count > 0 ? <span className="day-count">{countLabel(count)}</span> : today ? <span className="today-dot" /> : <span className="day-blank" />}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="week-foot">
            <span className="week-hint">
              {week.weekStart === week.currentWeekStart ? 'This week · ' : 'Looking back · '}
              Times are Pacific
            </span>
            {week.weekStart !== week.currentWeekStart && (
              <button className="text-button" type="button" onClick={() => void loadWeek(undefined, week.today, true)}>
                Back to today
              </button>
            )}
          </div>
        </section>

        <div className="public-grid">
          <section
            className="scene-card"
            aria-label={`Manqi's room on ${dayName}`}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <div className="scene-topline">
              <div>
                <span className="eyebrow">{isToday ? 'Right now' : 'A look back'}</span>
                <h2>{dayName}</h2>
              </div>
              {isToday && (
                <span className="live-chip">
                  <span className="live-dot" aria-hidden="true" />
                  Live
                </span>
              )}
            </div>

            <HamsterRoom
              key={selectedDay || 'day'}
              activity={activity}
              latestEntry={latest}
              dayLabel={dayLabel}
              isToday={isToday}
              sky={sky}
              rubbing={rubNote}
              onHeadRub={handleHeadRub}
            />

            <div className="activity-bar" aria-live="polite">
              <div className="activity-copy">
                <span className="eyebrow">Manqi&apos;s moment</span>
                <h3>{copy.headline}</h3>
                <p>{copy.note}</p>
              </div>
              <div className={`rub-callout${rubNote ? ' is-rubbing' : ''}`}>
                <span className="rub-hand" aria-hidden="true">
                  <PixelHeart size={18} />
                </span>
                <span>{rubNote ? 'Manqi loved that!' : 'Tap Manqi for a head rub'}</span>
              </div>
            </div>

            {loading && (
              <span className="scene-loading" role="status" aria-label="Loading this week">
                <span className="paw-loader" aria-hidden="true">
                  <PixelPaw />
                </span>
              </span>
            )}
          </section>

          <section className="log-card" aria-label={`Manqi's logs for ${dayName}`}>
            <div className="log-head">
              <div>
                <span className="eyebrow">{isToday ? 'Today’s little log' : 'That day’s little log'}</span>
                <h2>{dayName}</h2>
              </div>
              <span className="log-count">{entries.length} {entries.length === 1 ? 'note' : 'notes'}</span>
            </div>

            {entries.length > 0 ? (
              <div className="entry-list">
                {entries.map((entry) => (
                  <EntryCard key={entry.id} entry={entry} />
                ))}
              </div>
            ) : (
              <div className="empty-log">
                <div className="empty-paw" aria-hidden="true">
                  <PixelPaw size={34} />
                </div>
                <h3>{isToday ? 'No logs yet today' : 'No logs on this day'}</h3>
                <p>
                  {isToday
                    ? 'Manqi is just pottering about for now. Tap him for a head rub while you wait.'
                    : 'This day was quiet in the cage. Try another day or another week.'}
                </p>
              </div>
            )}

            <div className="swipe-hint" aria-hidden="true">
              <span aria-hidden="true">&lt;</span>
              <span>Swipe the room to change weeks</span>
              <span aria-hidden="true">&gt;</span>
            </div>
          </section>
        </div>

        <footer className="site-footer">
          <span>Manqi is a hamster in Tukwila, Washington.</span>
          <span className="footer-dot" aria-hidden="true">·</span>
          <span>All times are Pacific.</span>
          <a href="/admin">Manqi&apos;s private log</a>
        </footer>
      </main>
    </div>
  );
}
