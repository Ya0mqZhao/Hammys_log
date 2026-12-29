import type { Entry, WeekResponse } from '../shared/types';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

interface ApiOptions {
  method?: string;
  body?: unknown;
}

export interface EntryFields {
  type: string;
  title: string;
  details: string;
  rating: number | null;
}

async function send<T>(url: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { credentials: 'same-origin', ...init });
  } catch {
    throw new ApiError('Could not reach the server. Please check your connection and try again.', 0);
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && typeof (payload as { error?: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : 'Something went wrong. Please try again.';
    throw new ApiError(message, response.status);
  }

  return payload as T;
}

export function api<T>(url: string, options: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  return send<T>(url, {
    method: options.method || 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

function entryForm(input: EntryFields, photo?: Blob | null): FormData {
  const form = new FormData();
  form.set('type', input.type);
  form.set('title', input.title);
  form.set('details', input.details);
  if (input.rating !== null) form.set('rating', String(input.rating));
  if (photo) form.set('photo', photo, 'manqi-photo.jpg');
  return form;
}

export function getWeek(start?: string): Promise<WeekResponse> {
  const query = start ? `?start=${encodeURIComponent(start)}` : '';
  return api<WeekResponse>(`/api/week${query}`);
}

export async function createEntry(input: EntryFields, photo?: Blob | null): Promise<{ entry: Entry }> {
  const result = await send<{ entry: Entry }>('/api/entries', { method: 'POST', body: entryForm(input, photo) });
  // The admin page has no room. Open the room right away, so Manqi walks to
  // the new log and acts it out there.
  if (window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/')) {
    window.location.assign('/');
  }
  return result;
}

export function attachEntryPhoto(id: string, photo: Blob): Promise<{ entry: Entry }> {
  const form = new FormData();
  form.set('photo', photo, 'manqi-photo.jpg');
  return send<{ entry: Entry }>(`/api/entries/${encodeURIComponent(id)}/photo`, { method: 'POST', body: form });
}

export function removeEntryPhoto(id: string): Promise<{ entry: Entry }> {
  return send<{ entry: Entry }>(`/api/entries/${encodeURIComponent(id)}/photo`, { method: 'DELETE' });
}

export function giveHeadRub(): Promise<{ ok: true }> {
  return api<{ ok: true }>('/api/head-rubs', { method: 'POST', body: {} });
}
