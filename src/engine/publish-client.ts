// Talking to the public site.
//
// Requests come from the renderer's own `fetch`, the same way the LAN sync already
// does, so there is no new bridge channel to keep in step. The site answers with
// permissive CORS headers on the write endpoints only; what actually authorises a
// publish is the token, which never leaves this machine.

import type { Snapshot } from './publish';

export interface PublishConfig {
  /** The site's origin, e.g. https://results.example */
  endpoint: string;
  /** Shared secret from `wrangler secret put PUBLISH_SECRET`. */
  token: string;
  slug: string;
  /** Proves this app created the page; see `publishOwnerKey`. */
  ownerKey?: string;
}

function baseUrl(endpoint: string): string {
  return endpoint.trim().replace(/\/+$/, '');
}

async function send(url: string, cfg: PublishConfig, body: unknown, tolerate: number[] = []): Promise<{ revision?: number; ignored?: string }> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json', 'x-publish-token': cfg.token,
        ...(cfg.ownerKey ? { 'x-owner-key': cfg.ownerKey } : {}),
      },
      body: JSON.stringify(body),
    });
  } catch {
    // A network-level failure: no route to the host, DNS, offline. Distinct
    // from a refusal, because nothing was decided yet and a retry may work.
    throw new PublishError('network', url);
  }
  // Statuses the caller has decided are fine — e.g. a 404 while revoking, where
  // "the link is already gone" is the state being asked for, not a failure.
  if (tolerate.includes(res.status)) return {};
  if (res.status === 409) throw new PublishError('taken', url);
  if (res.status === 401 || res.status === 403) throw new PublishError('token', url);
  if (res.status === 422) throw new PublishError('rejected', url);
  // 503 is the site's own "I have no publish secret". That is a setup problem,
  // not a bad upload, and saying so saves an organizer from retrying a button
  // that can never work.
  if (res.status === 503) throw new PublishError('unconfigured', url);
  if (!res.ok) throw new PublishError('http', url);
  return await res.json().catch(() => ({})) as { revision?: number; ignored?: string };
}

export type PublishProblem = 'taken' | 'network' | 'token' | 'rejected' | 'http' | 'unconfigured';

export class PublishError extends Error {
  constructor(readonly problem: PublishProblem, readonly url: string) {
    super(problem);
    this.name = 'PublishError';
  }
}

/**
 * Sends the snapshot and returns the revision the site now holds.
 *
 * The site drops a revision it has already passed (this project was restored from
 * a backup, or is open on a second computer). The organizer pressed publish here,
 * so these results are the ones they mean: number them after the site's and resend.
 */
export async function publishSnapshot(cfg: PublishConfig, snapshot: Snapshot): Promise<number> {
  const url = `${baseUrl(cfg.endpoint)}/api/${encodeURIComponent(cfg.slug)}/publish`;
  const answer = await send(url, cfg, snapshot);
  if (!answer.ignored || typeof answer.revision !== 'number') return snapshot.revision;
  const revision = answer.revision + 1;
  await send(url, cfg, { ...snapshot, revision });
  return revision;
}

/**
 * Takes the event off the public internet.
 *
 * A 404 answers "there is nothing to delete", which is the state this call
 * wanted: the link may already have been revoked from another machine, or the
 * site may have lost it. Reporting that as an error would leave the organizer
 * retrying a button that has nothing left to do. A 409 means the page at this
 * address belongs to someone else, so there is nothing of ours to delete either.
 */
export async function revokePublished(cfg: PublishConfig): Promise<void> {
  await send(`${baseUrl(cfg.endpoint)}/api/${encodeURIComponent(cfg.slug)}/revoke`, cfg, { slug: cfg.slug }, [404, 409]);
}

/** Whether the site already holds this event, and at what revision. */
export async function publishedState(cfg: PublishConfig): Promise<{ revision: number; visibility: string } | null> {
  try {
    const res = await fetch(`${baseUrl(cfg.endpoint)}/api/${encodeURIComponent(cfg.slug)}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const body = await res.json() as { revision?: number; visibility?: string };
    return { revision: body.revision ?? 0, visibility: body.visibility ?? '' };
  } catch {
    return null;
  }
}