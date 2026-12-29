import { useState, type ReactNode } from 'react';
import { ENTRY_INFO, type Entry } from '../shared/types';
import { PixelStar, TypeIcon } from './icons';

function Stars({ rating }: { rating: number }) {
  return (
    <span className="entry-stars" role="img" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <span key={star} className={star <= rating ? 'star-on' : 'star-off'} aria-hidden="true">
          <PixelStar />
        </span>
      ))}
    </span>
  );
}

function entryMain(entry: Entry): string {
  if (entry.type === 'sleep') return 'Tucked in for a nap';
  if (entry.type === 'water') return `Drank ${entry.title}`;
  if (entry.type === 'wheel') return `On the way to ${entry.title}`;
  if (entry.type === 'work' || entry.type === 'feeling') return entry.title;
  return entry.title;
}

function entryDetail(entry: Entry): string {
  if (entry.type === 'work' && entry.details) return `When: ${entry.details}`;
  if (entry.type === 'food' || entry.type === 'feeling') return entry.details;
  return '';
}

interface EntryCardProps {
  entry: Entry;
  compact?: boolean;
  footer?: ReactNode;
}

export function EntryCard({ entry, compact = false, footer }: EntryCardProps) {
  const info = ENTRY_INFO[entry.type];
  const detail = entryDetail(entry);
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);
  const photoBroken = Boolean(entry.photoUrl && failedPhotoUrl === entry.photoUrl);
  const title = entryMain(entry);

  return (
    <article
      className={`entry-card${compact ? ' entry-card-compact' : ''}`}
      style={{ ['--entry-color' as string]: info.color, ['--entry-soft' as string]: info.soft }}
    >
      <div className="entry-main">
        <span className="entry-icon" aria-hidden="true">
          <TypeIcon type={entry.type} size={compact ? 19 : 22} />
        </span>
        <div className="entry-copy">
          <div className="entry-meta">
            <span className="entry-kind">{info.label}</span>
            <time dateTime={entry.occurredAt}>{entry.timeLabel}</time>
          </div>
          <h3 className="entry-title">{title}</h3>
          {detail && <p className="entry-detail">{detail}</p>}
          {entry.type === 'food' && entry.rating !== null && <Stars rating={entry.rating} />}
        </div>
      </div>

      {entry.photoUrl &&
        (photoBroken ? (
          <div className="entry-photo-fallback">
            <span>This photo may only open in Safari on iPhone or iPad.</span>
            <a href={entry.photoUrl} target="_blank" rel="noopener noreferrer">
              Open photo &gt;
            </a>
          </div>
        ) : (
          <a
            className="entry-photo"
            href={entry.photoUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open the photo with this ${info.label} log in a new tab`}
          >
            <img
              src={entry.photoUrl}
              alt={`Photo for: ${title}`}
              loading="lazy"
              decoding="async"
              onError={() => setFailedPhotoUrl(entry.photoUrl)}
            />
            <span className="photo-open-hint" aria-hidden="true">
              Tap to view &gt;
            </span>
          </a>
        ))}

      {footer && <div className="entry-actions">{footer}</div>}
    </article>
  );
}
