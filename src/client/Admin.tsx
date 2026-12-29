import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ENTRY_INFO, ENTRY_ORDER, type Entry, type EntryType, type WeekResponse } from '../shared/types';
import { ApiError, api, attachEntryPhoto, createEntry, getWeek, removeEntryPhoto } from './api';
import { formatDayLong } from './dates';
import { EntryCard } from './EntryCard';
import { HamsterMascot } from './HamsterArt';
import { BrandMark, PixelCamera, PixelMail, PixelMoon, PixelPaw, PixelStar, SunBurst, TypeIcon } from './icons';
import { formatPhotoBytes, PHOTO_ACCEPT, preparePhoto, type PreparedPhoto } from './photos';

type AuthState = 'checking' | 'login' | 'ready';
type EmailStatus = 'checking' | 'ready' | 'missing' | 'error';

const SHEET_TITLES: Record<EntryType, string> = {
  water: 'Water log',
  wheel: 'Wheel log',
  food: 'Bowl log',
  sleep: 'Sleep log',
  work: 'Table log',
  feeling: 'Feelings log',
};

function Mascot() {
  return <HamsterMascot frame="happy" />;
}

export function AdminApp() {
  const [auth, setAuth] = useState<AuthState>('checking');
  const [configured, setConfigured] = useState(true);
  const [emailStatus, setEmailStatus] = useState<EmailStatus>('checking');
  const [passcode, setPasscode] = useState('');
  const [loginError, setLoginError] = useState('');
  const [busy, setBusy] = useState(false);

  const [week, setWeek] = useState<WeekResponse | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [sheetType, setSheetType] = useState<EntryType | null>(null);
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [rating, setRating] = useState<number | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [entryPhotoError, setEntryPhotoError] = useState('');
  const [photoActionEntryId, setPhotoActionEntryId] = useState<string | null>(null);
  const photoRef = useRef<PreparedPhoto | null>(null);
  const photoJob = useRef(0);
  const [toast, setToast] = useState('');
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2800);
  }, []);

  const discardPhoto = useCallback(() => {
    if (photoRef.current) {
      URL.revokeObjectURL(photoRef.current.previewUrl);
      photoRef.current = null;
    }
    setPhoto(null);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      if (photoRef.current) URL.revokeObjectURL(photoRef.current.previewUrl);
    };
  }, []);

  const loadToday = useCallback(async () => {
    const data = await getWeek();
    setWeek(data);
    setEntries(data.days.find((day) => day.date === data.today)?.entries || []);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me = await api<{ authenticated: boolean; configured: boolean }>('/api/admin/me');
        if (cancelled) return;
        setConfigured(me.configured);
        if (me.authenticated) {
          setAuth('ready');
          try {
            await loadToday();
          } catch {
            if (!cancelled) showToast('Could not load today’s log. Pull to refresh in a moment.');
          }
        } else {
          setAuth('login');
        }
      } catch {
        if (!cancelled) {
          setAuth('login');
          setLoginError('Could not reach the server. Please try again.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadToday, showToast]);

  useEffect(() => {
    if (auth !== 'ready') {
      setEmailStatus('checking');
      return;
    }
    let cancelled = false;
    setEmailStatus('checking');
    (async () => {
      try {
        const status = await api<{ configured: boolean }>('/api/admin/email-status');
        if (!cancelled) setEmailStatus(status.configured ? 'ready' : 'missing');
      } catch {
        if (!cancelled) setEmailStatus('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [auth]);

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    if (!passcode.trim()) {
      setLoginError('Please enter the passcode.');
      return;
    }
    setBusy(true);
    setLoginError('');
    try {
      await api<{ ok: true }>('/api/admin/login', { method: 'POST', body: { passcode } });
      setPasscode('');
      setAuth('ready');
      showToast('Welcome back, Manqi!');
      try {
        await loadToday();
      } catch {
        showToast('Signed in, but today’s log did not load. Please refresh.');
      }
    } catch (caught) {
      setLoginError(caught instanceof Error ? caught.message : 'Could not sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      await api<{ ok: true }>('/api/admin/logout', { method: 'POST', body: {} });
    } catch {
      // The local screen still locks even if the network call fails.
    }
    setAuth('login');
    setWeek(null);
    setEntries([]);
    photoJob.current += 1;
    setSheetType(null);
    setPhotoBusy(false);
    setPhotoError('');
    discardPhoto();
    setPasscode('');
    setLoginError('');
  };

  const openSheet = (type: EntryType) => {
    photoJob.current += 1;
    setSheetType(type);
    setTitle('');
    setDetails('');
    setRating(null);
    setFormError('');
    setPhotoError('');
    setPhotoBusy(false);
    discardPhoto();
  };

  const closeSheet = () => {
    if (saving) return;
    photoJob.current += 1;
    setSheetType(null);
    setFormError('');
    setPhotoError('');
    setPhotoBusy(false);
    discardPhoto();
  };

  const handleSelectedPhoto = async (file: File | undefined) => {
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

  const removeSelectedPhoto = () => {
    photoJob.current += 1;
    setPhotoBusy(false);
    setPhotoError('');
    discardPhoto();
  };

  const handleEntryPhotoPicked = async (entryId: string, file: File | undefined) => {
    if (!file || photoActionEntryId) return;
    setEntryPhotoError('');
    setPhotoActionEntryId(entryId);
    let prepared: PreparedPhoto | null = null;
    try {
      prepared = await preparePhoto(file);
      const hadPhoto = Boolean(entries.find((entry) => entry.id === entryId)?.photoUrl);
      const result = await attachEntryPhoto(entryId, prepared.blob);
      setEntries((current) => current.map((entry) => (entry.id === entryId ? result.entry : entry)));
      showToast(
        hadPhoto
          ? 'Photo updated. It is on the public page now too.'
          : 'Photo added. It is on the public page now too.',
      );
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        setAuth('login');
        setLoginError('Your session ended. Please enter the passcode again.');
        setSheetType(null);
        discardPhoto();
      } else {
        setEntryPhotoError(caught instanceof Error ? caught.message : 'Could not add that photo. Please try again.');
      }
    } finally {
      if (prepared) URL.revokeObjectURL(prepared.previewUrl);
      setPhotoActionEntryId(null);
    }
  };

  const handleEntryPhotoRemove = async (entryId: string) => {
    if (photoActionEntryId) return;
    if (!window.confirm('Remove this photo from the log?')) return;
    setEntryPhotoError('');
    setPhotoActionEntryId(entryId);
    try {
      const result = await removeEntryPhoto(entryId);
      setEntries((current) => current.map((entry) => (entry.id === entryId ? result.entry : entry)));
      showToast('Photo removed.');
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        setAuth('login');
        setLoginError('Your session ended. Please enter the passcode again.');
        setSheetType(null);
        discardPhoto();
      } else {
        setEntryPhotoError(caught instanceof Error ? caught.message : 'Could not remove that photo. Please try again.');
      }
    } finally {
      setPhotoActionEntryId(null);
    }
  };

  useEffect(() => {
    if (!sheetType) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeSheet();
    };
    window.addEventListener('keydown', onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previous;
    };
    // closeSheet only reads saving; re-registering on that keeps Escape correct.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetType, saving]);

  if (auth === 'checking') {
    return (
      <div className="admin-page">
        <main className="admin-shell admin-center">
          <div className="state-card" role="status">
            <span className="paw-loader" aria-hidden="true">
              <PixelPaw />
            </span>
            <h2>Opening Manqi&apos;s log…</h2>
          </div>
        </main>
      </div>
    );
  }

  if (auth === 'login') {
    return (
      <div className="admin-page">
        <main className="admin-shell admin-login-shell">
          <div className="login-card">
            <div className="login-art" aria-hidden="true">
              <Mascot />
            </div>
            <span className="eyebrow">Private to Manqi</span>
            <h1>Manqi&apos;s little log</h1>
            <p className="login-lead">Enter the passcode to write today&apos;s entries.</p>

            {!configured && (
              <div className="notice notice-warn" role="alert">
                Admin login is not set up yet. Add <code>ADMIN_PASSCODE</code> and <code>SESSION_SECRET</code> in Sites → Secrets, then reload this page.
              </div>
            )}

            <form className="login-form" onSubmit={handleLogin}>
              <label htmlFor="admin-passcode">Passcode</label>
              <input
                id="admin-passcode"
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
                autoFocus
              />
              {loginError && (
                <p className="form-error" role="alert">
                  {loginError}
                </p>
              )}
              <button className="btn btn-primary btn-wide" type="submit" disabled={busy || !configured}>
                {busy ? 'Checking…' : 'Open my log'}
              </button>
            </form>
            <a className="back-link" href="/">
              ← Back to Manqi&apos;s day
            </a>
          </div>
        </main>
      </div>
    );
  }

  const today = week?.today || null;
  const todayLabel = today ? formatDayLong(today) : 'Today';
  const sheetInfo = sheetType ? ENTRY_INFO[sheetType] : null;
  const firstInputRef = (element: HTMLInputElement | null) => {
    if (element) element.focus();
  };

  return (
    <div className="admin-page">
      <main className="admin-shell">
        <header className="admin-header">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <BrandMark />
            </span>
            <div>
              <h1 className="brand-name">Manqi&apos;s log</h1>
              <p className="brand-tag">{todayLabel}</p>
            </div>
          </div>
          <div className="admin-header-actions">
            <a className="admin-link" href="/">
              <span aria-hidden="true">&gt;</span>
              <span>Public page</span>
            </a>
            <button className="admin-link admin-signout" type="button" onClick={() => void handleLogout()}>
              Sign out
            </button>
          </div>
        </header>

        <section className="admin-hero">
          <button
            className="mascot-button"
            type="button"
            onClick={() => openSheet('feeling')}
            aria-label="Tap Manqi to log a feeling"
          >
            <Mascot />
          </button>
          <div className="admin-hero-copy">
            <span className="eyebrow">A tiny check-in</span>
            <h2>How is your day going, Manqi?</h2>
            <p>Tap the hamster to log a feeling. Or pick a card below and tell your day.</p>
            <button className="btn btn-soft" type="button" onClick={() => openSheet('feeling')}>
              Log a feeling
            </button>
          </div>
        </section>

        <div className={`email-status is-${emailStatus}`} role="status" aria-live="polite">
          <span className="email-status-icon" aria-hidden="true">
            <PixelMail size={18} />
          </span>
          <span className="email-status-copy">
            <span className="email-status-label">Head-rub email</span>
            <strong>
              {emailStatus === 'ready'
                ? 'Set up'
                : emailStatus === 'missing'
                  ? 'Not set up'
                  : emailStatus === 'checking'
                    ? 'Checking…'
                    : 'Could not check'}
            </strong>
            {emailStatus === 'ready' && <small>RESEND_API_KEY is set.</small>}
            {emailStatus === 'missing' && <small>RESEND_API_KEY is not set.</small>}
          </span>
        </div>

        <section aria-labelledby="quick-log-title">
          <div className="section-head">
            <div>
              <span className="eyebrow">Quick log</span>
              <h2 id="quick-log-title">What are you up to?</h2>
            </div>
            <span className="time-chip">
              <SunBurst size={15} />
              Pacific time, added for you
            </span>
          </div>

          <div className="type-grid">
            {ENTRY_ORDER.map((type) => {
              const info = ENTRY_INFO[type];
              return (
                <button
                  key={type}
                  className="type-button"
                  type="button"
                  onClick={() => openSheet(type)}
                  style={{ ['--type-color' as string]: info.color, ['--type-soft' as string]: info.soft }}
                >
                  <span className="type-icon" aria-hidden="true">
                    <TypeIcon type={type} size={26} />
                  </span>
                  <span className="type-copy">
                    <strong>{info.action}</strong>
                    <small>{info.hint}</small>
                  </span>
                  <span className="type-plus" aria-hidden="true">+</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="today-card" aria-labelledby="today-title">
          <div className="section-head section-head-tight">
            <div>
              <span className="eyebrow">Already logged today</span>
              <h2 id="today-title">Today&apos;s little trail</h2>
            </div>
            <span className="log-count">{entries.length} {entries.length === 1 ? 'note' : 'notes'}</span>
          </div>
          {entryPhotoError && (
            <p className="form-error list-photo-error" role="alert">
              {entryPhotoError}
            </p>
          )}
          {entries.length > 0 ? (
            <div className="entry-list entry-list-admin">
              {entries.map((entry) => (
                <EntryCard
                  key={entry.id}
                  entry={entry}
                  compact
                  footer={
                    <>
                      <label className={`photo-action${photoActionEntryId ? ' is-disabled' : ''}`}>
                        <input
                          className="photo-input"
                          type="file"
                          accept={PHOTO_ACCEPT}
                          disabled={photoActionEntryId !== null}
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.target.value = '';
                            void handleEntryPhotoPicked(entry.id, file);
                          }}
                        />
                        <span className="photo-action-icon" aria-hidden="true">
                          <PixelCamera size={16} />
                        </span>
                        {photoActionEntryId === entry.id
                          ? entry.photoUrl
                            ? 'Changing photo…'
                            : 'Adding photo…'
                          : entry.photoUrl
                            ? 'Change photo'
                            : 'Add photo'}
                      </label>
                      {entry.photoUrl && (
                        <button
                          className="photo-action photo-action-quiet"
                          type="button"
                          disabled={photoActionEntryId !== null}
                          onClick={() => void handleEntryPhotoRemove(entry.id)}
                        >
                          Remove photo
                        </button>
                      )}
                    </>
                  }
                />
              ))}
            </div>
          ) : (
            <div className="empty-log empty-log-admin">
              <div className="empty-paw" aria-hidden="true">
                <PixelPaw size={34} />
              </div>
              <h3>Nothing here yet today</h3>
              <p>Pick a card above. Your first log will show up here right away.</p>
            </div>
          )}
        </section>

        <footer className="admin-footer">
          <span>Only you can open this page. All times are Pacific.</span>
          <button type="button" className="text-button" onClick={() => void handleLogout()}>
            Sign out
          </button>
        </footer>
      </main>

      {sheetType && sheetInfo && (
        <div
          className="sheet-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeSheet();
          }}
        >
          <section
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sheet-title"
            style={{ ['--sheet-color' as string]: sheetInfo.color, ['--sheet-soft' as string]: sheetInfo.soft }}
          >
            <div className="sheet-handle" aria-hidden="true" />
            <div className="sheet-head">
              <div className="sheet-title-wrap">
                <span className="sheet-icon" aria-hidden="true">
                  <TypeIcon type={sheetType} size={24} />
                </span>
                <div>
                  <span className="eyebrow">New entry</span>
                  <h2 id="sheet-title">{SHEET_TITLES[sheetType]}</h2>
                </div>
              </div>
              <button className="sheet-close" type="button" onClick={closeSheet} aria-label="Close" disabled={saving}>
                ×
              </button>
            </div>

            <form
              className="sheet-form"
              onSubmit={(event) => {
                event.preventDefault();
                void (async () => {
                  if (saving) return;
                  setSaving(true);
                  setFormError('');
                  try {
                    const payload = {
                      type: sheetType,
                      title: sheetType === 'sleep' ? '' : title,
                      details,
                      rating: sheetType === 'food' ? rating : null,
                    };
                    const chosenPhoto = photo;
                    const result = await createEntry(payload, chosenPhoto?.blob ?? null);
                    photoJob.current += 1;
                    discardPhoto();
                    setPhotoBusy(false);
                    setPhotoError('');
                    setSheetType(null);
                    showToast(
                      `Logged at ${result.entry.timeLabel} Pacific${chosenPhoto ? ' with a photo' : ''}. Manqi is updating!`,
                    );
                    try {
                      await loadToday();
                    } catch {
                      showToast('Saved! Refresh the page to see today’s trail.');
                    }
                  } catch (caught) {
                    if (caught instanceof ApiError && caught.status === 401) {
                      photoJob.current += 1;
                      discardPhoto();
                      setPhotoBusy(false);
                      setSheetType(null);
                      setAuth('login');
                      setLoginError('Your session ended. Please enter the passcode again.');
                    } else {
                      setFormError(caught instanceof Error ? caught.message : 'Could not save. Please try again.');
                    }
                  } finally {
                    setSaving(false);
                  }
                })();
              }}
            >
              {sheetType === 'water' && (
                <>
                  <label className="field">
                    <span>What did you drink?</span>
                    <input
                      ref={firstInputRef}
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

              {sheetType === 'wheel' && (
                <>
                  <label className="field">
                    <span>What are you on your way to do?</span>
                    <input
                      ref={firstInputRef}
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

              {sheetType === 'food' && (
                <>
                  <label className="field">
                    <span>Dish name</span>
                    <input
                      ref={firstInputRef}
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
                    <span>Description <em>optional</em></span>
                    <textarea
                      value={details}
                      onChange={(event) => setDetails(event.target.value)}
                      placeholder="A little note about the dish"
                      maxLength={500}
                      rows={3}
                    />
                  </label>
                  <fieldset className="rating-field">
                    <legend>Stars <em>optional</em></legend>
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
                    <p className="rating-hint">{rating ? `${rating} of 5: ${rating === 1 ? 'tastes bad' : rating === 5 ? 'would eat every day' : 'a good bite'}` : '1 = tastes bad · 5 = would eat every day'}</p>
                  </fieldset>
                </>
              )}

              {sheetType === 'sleep' && (
                <div className="sleep-note">
                  <span className="sleep-icon" aria-hidden="true">
                    <PixelMoon size={22} />
                  </span>
                  <p>No words needed. Manqi will curl up in the little bed and take a nap.</p>
                </div>
              )}

              {sheetType === 'work' && (
                <>
                  <label className="field">
                    <span>What did you do?</span>
                    <input
                      ref={firstInputRef}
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
                    <span>When? <em>optional</em></span>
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

              {sheetType === 'feeling' && (
                <>
                  <label className="field">
                    <span>How are you feeling?</span>
                    <input
                      ref={firstInputRef}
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
                    <span>Anything else? <em>optional</em></span>
                    <textarea
                      value={details}
                      onChange={(event) => setDetails(event.target.value)}
                      placeholder="A quiet thought for the day"
                      maxLength={500}
                      rows={3}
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
                        void handleSelectedPhoto(file);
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
                    <button className="photo-remove" type="button" onClick={removeSelectedPhoto} disabled={saving}>
                      Remove
                    </button>
                  )}
                </div>
                {photoError && (
                  <p className="form-error photo-error" role="alert">
                    {photoError}
                  </p>
                )}
                <p className="photo-note">Photos are shrunk on this device before upload so they load fast.</p>
              </div>

              {formError && (
                <p className="form-error" role="alert">
                  {formError}
                </p>
              )}

              <div className="sheet-actions">
                <button className="btn btn-ghost" type="button" onClick={closeSheet} disabled={saving}>
                  Cancel
                </button>
                <button
                  className="btn btn-primary btn-save"
                  type="submit"
                  disabled={saving || photoBusy}
                  autoFocus={sheetType === 'sleep'}
                >
                  {saving ? 'Saving…' : photoBusy ? 'Preparing photo…' : sheetType === 'sleep' ? 'Tuck in' : 'Save log'}
                </button>
              </div>
              <p className="auto-time">The current Pacific time is added when you save.</p>
            </form>
          </section>
        </div>
      )}

      <div className={`toast${toast ? ' is-visible' : ''}`} role="status" aria-live="polite">
        {toast}
      </div>
    </div>
  );
}
