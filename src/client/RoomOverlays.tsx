import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ENTRY_INFO, type EntryType, type WeekResponse } from '../shared/types';
import { ApiError, api, createEntry, getWeek } from './api';
import { EntryCard } from './EntryCard';
import {
  addDaysKey,
  countLabel,
  dayNumber,
  formatDayLong,
  formatWeekRange,
  weekdayLetter,
} from './dates';
import { PixelCamera, PixelMoon, PixelPaw, PixelStar, TypeIcon } from './icons';
import { formatPhotoBytes, PHOTO_ACCEPT, preparePhoto, type PreparedPhoto } from './photos';

export const OBJECT_TITLES: Record<EntryType, { place: string; title: string; empty: string }> = {
  water: { place: 'Water bottle', title: 'Water log', empty: 'No water logs here yet.' },
  wheel: { place: 'Wheel', title: 'Wheel log', empty: 'No wheel logs here yet.' },
  food: { place: 'Food bowl', title: 'Bowl log', empty: 'No bowl logs here yet.' },
  sleep: { place: 'Bed', title: 'Sleep log', empty: 'No sleep logs here yet.' },
  work: { place: 'Table', title: 'Table log', empty: 'No table logs here yet.' },
  feeling: { place: 'Manqi', title: 'Feelings log', empty: 'No feelings logs here yet.' },
};

function closeOnBackdrop(event: { target: EventTarget; currentTarget: EventTarget }, onClose: () => void) {
  if (event.target === event.currentTarget) onClose();
}

/* ---------- Week overlay ---------- */

interface WeekOverlayProps {
  week: WeekResponse;
  selectedDay: string;
  onChangeWeek: (delta: number) => void;
  onSelectDay: (date: string) => void;
  onBackToToday: () => void;
  onClose: () => void;
}

export function WeekOverlay({ week, selectedDay, onChangeWeek, onSelectDay, onBackToToday, onClose }: WeekOverlayProps) {
  const canGoNext = week.weekStart < week.currentWeekStart;

  return (
    <div className="room-overlay" onPointerDown={(event) => closeOnBackdrop(event, onClose)}>
      <section className="room-modal room-modal-week" role="dialog" aria-modal="true" aria-labelledby="week-overlay-title">
        <div className="sheet-head">
          <div className="sheet-title-wrap">
            <span className="sheet-icon" aria-hidden="true">
              <PixelPaw size={22} />
            </span>
            <div>
              <span className="eyebrow">A week with Manqi</span>
              <h2 id="week-overlay-title">Pick a day</h2>
            </div>
          </div>
          <button className="sheet-close" type="button" onClick={onClose} aria-label="Close week view">
            ×
          </button>
        </div>

        <div className="week-head">
          <button
            className="week-arrow"
            type="button"
            onClick={() => onChangeWeek(-1)}
            aria-label="Go to the previous week"
          >
            <span aria-hidden="true">&lt;</span>
          </button>
          <div className="week-title">
            <span className="eyebrow">The week of</span>
            <strong>{formatWeekRange(week.weekStart, week.weekEnd)}</strong>
          </div>
          <button
            className="week-arrow"
            type="button"
            onClick={() => onChangeWeek(1)}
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
                onClick={() => onSelectDay(day.date)}
              >
                <span className="day-letter" aria-hidden="true">{weekdayLetter(day.date)}</span>
                <span className="day-number">{dayNumber(day.date)}</span>
                <span className="day-foot" aria-hidden="true">
                  {count > 0 ? (
                    <span className="day-count">{countLabel(count)}</span>
                  ) : today ? (
                    <span className="today-dot" />
                  ) : (
                    <span className="day-blank" />
                  )}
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
          <div className="overlay-week-actions">
            {week.weekStart !== week.currentWeekStart && (
              <button className="text-button" type="button" onClick={onBackToToday}>
                Back to today
              </button>
            )}
            <a className="room-modal-link" href="/admin">
              Manqi&apos;s private log
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}

/* ---------- Object log overlay ---------- */

type AuthState = 'checking' | 'signin' | 'ready';
type OverlayTab = 'add' | 'history';

interface LogOverlayProps {
  type: EntryType;
  week: WeekResponse;
  selectedDay: string;
  isToday: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onBackToToday: () => void;
}

export function LogOverlay({ type, week, selectedDay, isToday, onClose, onSaved, onBackToToday }: LogOverlayProps) {
  const info = ENTRY_INFO[type];
  const labels = OBJECT_TITLES[type];
  const dayName = formatDayLong(selectedDay);

  const [tab, setTab] = useState<OverlayTab>(isToday ? 'add' : 'history');
  const tabTouched = useRef(false);

  const [auth, setAuth] = useState<AuthState>('checking');
  const [configured, setConfigured] = useState(true);
  const [passcode, setPasscode] = useState('');
  const [loginError, setLoginError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [rating, setRating] = useState<number | null>(null);
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const photoRef = useRef<PreparedPhoto | null>(null);
  const photoJob = useRef(0);

  const [historyWeek, setHistoryWeek] = useState<WeekResponse>(week);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const historyRequest = useRef(0);

  const discardPhoto = () => {
    if (photoRef.current) {
      URL.revokeObjectURL(photoRef.current.previewUrl);
      photoRef.current = null;
    }
    setPhoto(null);
  };

  const loadHistory = useCallback(async (start?: string) => {
    const id = ++historyRequest.current;
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const data = await getWeek(start);
      if (id !== historyRequest.current) return;
      setHistoryWeek(data);
    } catch (caught) {
      if (id === historyRequest.current) {
        setHistoryError(caught instanceof Error ? caught.message : 'Could not load past logs. Please try again.');
      }
    } finally {
      if (id === historyRequest.current) setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me = await api<{ authenticated: boolean; configured: boolean }>('/api/admin/me');
        if (cancelled) return;
        setConfigured(me.configured);
        setAuth(me.authenticated ? 'ready' : 'signin');
        if (!me.authenticated && isToday && !tabTouched.current) setTab('history');
      } catch {
        if (cancelled) return;
        setAuth('signin');
        if (isToday && !tabTouched.current) setTab('history');
      }
    })();
    return () => {
      cancelled = true;
      photoJob.current += 1;
      historyRequest.current += 1;
      if (photoRef.current) URL.revokeObjectURL(photoRef.current.previewUrl);
    };
  }, [isToday]);

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    if (!passcode.trim()) {
      setLoginError('Please enter the passcode.');
      return;
    }
    setSigningIn(true);
    setLoginError('');
    try {
      await api<{ ok: true }>('/api/admin/login', { method: 'POST', body: { passcode } });
      setPasscode('');
      setAuth('ready');
      setSuccess('');
    } catch (caught) {
      setLoginError(caught instanceof Error ? caught.message : 'Could not sign in. Please try again.');
    } finally {
      setSigningIn(false);
    }
  };

  const handlePhotoPicked = async (file: File | undefined) => {
    if (!file) return;
    const job = ++photoJob.current;
    setPhotoError('');
    setPhotoBusy(true);
    try {
      const prepared = await preparePhoto(file);
      if (job !== photoJob.current) {
        URL.revokeObjectURL(prepared.previewUrl);
        return;
      }
      if (photoRef.current) URL.revokeObjectURL(photoRef.current.previewUrl);
      photoRef.current = prepared;
      setPhoto(prepared);
    } catch (caught) {
      if (job === photoJob.current) {
        setPhotoError(caught instanceof Error ? caught.message : 'Could not prepare that photo. Pick another one.');
      }
    } finally {
      if (job === photoJob.current) setPhotoBusy(false);
    }
  };

  const removePhoto = () => {
    photoJob.current += 1;
    setPhotoBusy(false);
    setPhotoError('');
    discardPhoto();
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setFormError('');
    setSuccess('');
    try {
      const chosenPhoto = photo;
      const result = await createEntry(
        {
          type,
          title: type === 'sleep' ? '' : title,
          details,
          rating: type === 'food' ? rating : null,
        },
        chosenPhoto?.blob ?? null,
      );
      photoJob.current += 1;
      discardPhoto();
      setPhotoBusy(false);
      setPhotoError('');
      setTitle('');
      setDetails('');
      setRating(null);
      setSuccess(`Logged at ${result.entry.timeLabel} Pacific${chosenPhoto ? ' with a photo' : ''}. Manqi is updating!`);
      try {
        await onSaved();
        void loadHistory(historyWeek.weekStart);
      } catch {
        setSuccess('Saved! Refresh in a moment to see it on the room.');
      }
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        photoJob.current += 1;
        discardPhoto();
        setPhotoBusy(false);
        setAuth('signin');
        setLoginError('Your session ended. Please enter the passcode again.');
      } else {
        setFormError(caught instanceof Error ? caught.message : 'Could not save. Please try again.');
      }
    } finally {
      setSaving(false);
    }
  };

  const changeHistoryWeek = (delta: number) => {
    const targetStart = addDaysKey(historyWeek.weekStart, delta * 7);
    if (targetStart > historyWeek.currentWeekStart) return;
    void loadHistory(targetStart);
  };

  const historyGroups = [...historyWeek.days]
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .map((day) => ({
      date: day.date,
      entries: [...day.entries].filter((entry) => entry.type === type).reverse(),
    }))
    .filter((group) => group.entries.length > 0);
  const historyCount = historyGroups.reduce((sum, group) => sum + group.entries.length, 0);
  const canGoNewer = historyWeek.weekStart < historyWeek.currentWeekStart;
  const placeLower = labels.place.toLowerCase();

  const addSection = !isToday ? (
    <div className="overlay-section">
      <span className="eyebrow">Write a new log</span>
      <p className="overlay-note">You are looking at {dayName}. New logs always save to today.</p>
      <button className="btn btn-soft" type="button" onClick={onBackToToday}>
        Back to today
      </button>
    </div>
  ) : auth === 'checking' ? (
    <div className="overlay-section">
      <span className="paw-loader" aria-hidden="true">
        <PixelPaw />
      </span>
    </div>
  ) : auth === 'signin' ? (
    <form className="overlay-section login-form" onSubmit={handleLogin}>
      <span className="eyebrow">Add to this log</span>
      <p className="overlay-note">Only Manqi can add logs. Enter the passcode.</p>
      {!configured && (
        <div className="notice notice-warn" role="alert">
          Admin login is not set up yet. Add <code>ADMIN_PASSCODE</code> and <code>SESSION_SECRET</code> in Sites →
          Secrets, then reload this page.
        </div>
      )}
      <label htmlFor="overlay-passcode">Passcode</label>
      <input
        id="overlay-passcode"
        name="passcode"
        type="password"
        inputMode="text"
        autoComplete="current-password"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={passcode}
        onChange={(event) => setPasscode(event.target.value)}
        placeholder="Your private passcode"
        maxLength={200}
      />
      {loginError && (
        <p className="form-error" role="alert">
          {loginError}
        </p>
      )}
      <button className="btn btn-primary btn-wide" type="submit" disabled={signingIn || !configured}>
        {signingIn ? 'Checking…' : 'Sign in to log'}
      </button>
    </form>
  ) : (
    <form className="overlay-section overlay-form" onSubmit={handleSave}>
      <span className="eyebrow">New entry · {info.label}</span>

      {type === 'water' && (
        <>
          <label className="field">
            <span>What did you drink?</span>
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. warm oat milk"
              maxLength={80}
              autoComplete="off"
              required
            />
          </label>
          <p className="field-note">Manqi will go sip from the water bottle.</p>
        </>
      )}

      {type === 'wheel' && (
        <>
          <label className="field">
            <span>What are you on your way to do?</span>
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. a tiny meeting"
              maxLength={120}
              autoComplete="off"
              required
            />
          </label>
          <p className="field-note">Manqi will hop on the wheel for this one.</p>
        </>
      )}

      {type === 'food' && (
        <>
          <label className="field">
            <span>Dish name</span>
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. sesame noodles"
              maxLength={100}
              autoComplete="off"
              required
            />
          </label>
          <label className="field">
            <span>
              Description <em>optional</em>
            </span>
            <textarea
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              placeholder="A little note about the dish"
              maxLength={500}
              rows={2}
            />
          </label>
          <fieldset className="rating-field">
            <legend>
              Stars <em>optional</em>
            </legend>
            <div className="rating-row">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  className={`star-button${rating !== null && star <= rating ? ' is-on' : ''}`}
                  onClick={() => setRating(rating === star ? null : star)}
                  aria-label={`${star} star${star === 1 ? '' : 's'}${rating === star ? ', tap to clear' : ''}`}
                  aria-pressed={rating !== null && star <= rating}
                >
                  <PixelStar />
                </button>
              ))}
            </div>
            <p className="rating-hint">
              {rating
                ? `${rating} of 5: ${rating === 1 ? 'tastes bad' : rating === 5 ? 'would eat every day' : 'a good bite'}`
                : '1 = tastes bad · 5 = would eat every day'}
            </p>
          </fieldset>
        </>
      )}

      {type === 'sleep' && (
        <div className="sleep-note">
          <span className="sleep-icon" aria-hidden="true">
            <PixelMoon size={22} />
          </span>
          <p>No words needed. Manqi will curl up in the little bed and take a nap.</p>
        </div>
      )}

      {type === 'work' && (
        <>
          <label className="field">
            <span>What did you do?</span>
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. wrote a tiny report"
              maxLength={140}
              autoComplete="off"
              required
            />
          </label>
          <label className="field">
            <span>
              When? <em>optional</em>
            </span>
            <input
              type="text"
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              placeholder="e.g. 2–4 pm"
              maxLength={80}
              autoComplete="off"
            />
          </label>
        </>
      )}

      {type === 'feeling' && (
        <>
          <label className="field">
            <span>How are you feeling?</span>
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. a little proud, a little sleepy"
              maxLength={120}
              autoComplete="off"
              required
            />
          </label>
          <label className="field">
            <span>
              Anything else? <em>optional</em>
            </span>
            <textarea
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              placeholder="A quiet thought for the day"
              maxLength={500}
              rows={2}
            />
          </label>
        </>
      )}

      <div className="photo-field">
        <span className="photo-label">
          Photo <em>optional</em>
        </span>
        {photo && (
          <div className="photo-preview">
            <img src={photo.previewUrl} alt="Photo ready to save" />
            <div className="photo-preview-meta">
              <strong>{photo.wasHeic ? 'HEIC photo ready' : 'Photo ready'}</strong>
              <small>
                {photo.width} × {photo.height} · {formatPhotoBytes(photo.bytes)}
              </small>
            </div>
          </div>
        )}
        <div className="photo-pick-row">
          <label className={`photo-pick${photoBusy || saving ? ' is-disabled' : ''}`}>
            <input
              className="photo-input"
              type="file"
              accept={PHOTO_ACCEPT}
              disabled={saving || photoBusy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                void handlePhotoPicked(file);
              }}
            />
            <span className="photo-pick-icon" aria-hidden="true">
              <PixelCamera size={20} />
            </span>
            <span className="photo-pick-copy">
              <strong>
                {photoBusy ? 'Getting your photo ready…' : photo ? 'Choose a different photo' : 'Add a photo'}
              </strong>
              <small>JPEG, PNG, WebP or HEIC · up to 10 MB</small>
            </span>
          </label>
          {photo && (
            <button className="photo-remove" type="button" onClick={removePhoto} disabled={saving}>
              Remove
            </button>
          )}
        </div>
        {photoError && (
          <p className="form-error photo-error" role="alert">
            {photoError}
          </p>
        )}
      </div>

      {formError && (
        <p className="form-error" role="alert">
          {formError}
        </p>
      )}
      {success && (
        <p className="overlay-success" role="status">
          {success}
        </p>
      )}

      <div className="sheet-actions">
        <button className="btn btn-ghost" type="button" onClick={onClose} disabled={saving}>
          Close
        </button>
        <button
          className="btn btn-primary btn-save"
          type="submit"
          disabled={saving || photoBusy}
        >
          {saving ? 'Saving…' : photoBusy ? 'Preparing photo…' : type === 'sleep' ? 'Tuck in' : 'Save log'}
        </button>
      </div>
      <p className="auto-time">The current Pacific time is added when you save.</p>
    </form>
  );

  const historySection = (
    <div
      className="overlay-section overlay-history"
      id="overlay-panel-history"
      role="tabpanel"
      aria-labelledby="overlay-tab-history"
    >
      <div className="week-head">
        <button
          className="week-arrow"
          type="button"
          onClick={() => changeHistoryWeek(-1)}
          aria-label="Go to the previous week"
        >
          <span aria-hidden="true">&lt;</span>
        </button>
        <div className="week-title">
          <span className="eyebrow">
            {historyWeek.weekStart === historyWeek.currentWeekStart ? 'This week' : 'Looking back'}
          </span>
          <strong>{formatWeekRange(historyWeek.weekStart, historyWeek.weekEnd)}</strong>
        </div>
        <button
          className="week-arrow"
          type="button"
          onClick={() => changeHistoryWeek(1)}
          disabled={!canGoNewer}
          aria-label="Go to the next week"
        >
          <span aria-hidden="true">&gt;</span>
        </button>
      </div>

      <div className="history-meta">
        <span className="overlay-note">
          {historyLoading
            ? 'Looking back…'
            : historyCount === 0
              ? `No ${placeLower} logs this week.`
              : `${historyCount} ${placeLower} log${historyCount === 1 ? '' : 's'} this week`}
        </span>
        {historyWeek.weekStart !== historyWeek.currentWeekStart && (
          <button className="text-button" type="button" onClick={() => void loadHistory()}>
            This week
          </button>
        )}
      </div>

      {historyError && (
        <p className="form-error" role="alert">
          {historyError}
        </p>
      )}

      {historyGroups.length > 0 && (
        <div className="entry-list overlay-entries history-list">
          {historyGroups.map((group) => (
            <div className="history-day" key={group.date}>
              <h3 className="history-day-title">
                {formatDayLong(group.date)}
                {group.date === historyWeek.today ? ' · Today' : ''}
              </h3>
              {group.entries.map((entry) => (
                <EntryCard key={entry.id} entry={entry} compact />
              ))}
            </div>
          ))}
        </div>
      )}

      {!historyLoading && !historyError && historyGroups.length === 0 && (
        <div className="overlay-empty">
          <PixelPaw size={20} />
          <span>No {placeLower} logs this week. Step back to an earlier week with the arrow.</span>
        </div>
      )}
    </div>
  );

  return (
    <div className="room-overlay" onPointerDown={(event) => closeOnBackdrop(event, onClose)}>
      <section
        className="room-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="log-overlay-title"
        style={{ ['--sheet-color' as string]: info.color, ['--sheet-soft' as string]: info.soft }}
      >
        <div className="sheet-head">
          <div className="sheet-title-wrap">
            <span className="sheet-icon" aria-hidden="true">
              <TypeIcon type={type} size={24} />
            </span>
            <div>
              <span className="eyebrow">{labels.place}</span>
              <h2 id="log-overlay-title">{labels.title}</h2>
            </div>
          </div>
          <button className="sheet-close" type="button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <p className="overlay-day">{dayName}</p>

        <div className="overlay-tabs" role="tablist" aria-label={`${labels.place} actions`}>
          <button
            id="overlay-tab-add"
            type="button"
            role="tab"
            aria-selected={tab === 'add'}
            aria-controls="overlay-panel-add"
            className={`overlay-tab${tab === 'add' ? ' is-active' : ''}`}
            onClick={() => {
              tabTouched.current = true;
              setTab('add');
            }}
          >
            Log it
          </button>
          <button
            id="overlay-tab-history"
            type="button"
            role="tab"
            aria-selected={tab === 'history'}
            aria-controls="overlay-panel-history"
            className={`overlay-tab${tab === 'history' ? ' is-active' : ''}`}
            onClick={() => {
              tabTouched.current = true;
              setTab('history');
              if (historyWeek.weekStart === week.weekStart && !historyLoading) {
                // Keep showing the room's week, refreshed in the background.
                void loadHistory(historyWeek.weekStart);
              }
            }}
          >
            View log
            {historyCount > 0 && (
              <span className="overlay-tab-count">{historyCount > 9 ? '9+' : historyCount}</span>
            )}
          </button>
        </div>

        {tab === 'add' ? (
          <div id="overlay-panel-add" role="tabpanel" aria-labelledby="overlay-tab-add">
            {addSection}
          </div>
        ) : (
          historySection
        )}
      </section>
    </div>
  );
}
