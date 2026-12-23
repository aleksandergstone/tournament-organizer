// One definition of "what goes out, and where".
//
// Two things trigger a publish: a person pressing a button on the Online preview
// screen, and the app noticing that results changed while sharing is on. Both must
// build the same snapshot and address the same endpoint, or the public page and the
// organizer's screen would disagree about what was sent. So the decision lives here
// and the two callers only choose *when*.

import { buildSnapshot, type BuildInput, type PublishVisibility, type Snapshot } from './publish';
import { BUILT_IN_PUBLISH_TOKEN, PUBLISH_ENDPOINT, publishSlug } from './publish-slug';
import { PublishError, publishSnapshot } from './publish-client';
import { jpegLogo, logoForPublish } from './publish-logo';
import type { Domain } from './model';
import { isFleetRegatta } from './sailing-modes';
import type { AppSettings } from './types';

export interface PublishTarget {
  endpoint: string;
  token: string;
  slug: string;
  ownerKey: string;
  visibility: PublishVisibility;
}

/** What a publish needs, decided from settings exactly once. */
export function resolveTarget(
  settings: AppSettings,
  tournamentName: string,
  extra?: Partial<Pick<PublishTarget, 'slug' | 'visibility' | 'ownerKey'>>,
): PublishTarget {
  return {
    endpoint: PUBLISH_ENDPOINT,
    // A token the organizer supplied wins; otherwise the one this build carries.
    token: (settings.publishToken ?? '').trim() || BUILT_IN_PUBLISH_TOKEN,
    // Once a link exists it is pinned, so a rename cannot move an address that was
    // already handed out. Before that it comes from the event's own name.
    // Deleting a link leaves an empty slug behind, which is no link at all.
    slug: extra?.slug || settings.publishSlug
      || publishSlug(tournamentName, settings.publishSlugTaken ?? []),
    ownerKey: extra?.ownerKey ?? settings.publishOwnerKey ?? '',
    visibility: extra?.visibility ?? ((settings.publishVisibility ?? 'unlisted') as PublishVisibility),
  };
}

/** The snapshot for the current project — the only thing that ever leaves the device. */
export function snapshotFor(
  source: Domain,
  settings: AppSettings,
  target: PublishTarget,
  logo?: { url: string | null; jpeg: string | null } | null,
): Snapshot {
  const info = source.tournament.publicInfo;
  const input: BuildInput = {
    tournament: source.tournament,
    participants: source.participants,
    matches: source.matches,
    groups: source.groups,
    resources: source.resources,
    regatta: isFleetRegatta(source.tournament.format) ? source : undefined,
    office: source,
    slug: target.slug,
    visibility: target.visibility,
    revision: (settings.publishRevision ?? 0) + 1,
    description: info?.shortDescription ?? '',
    organizer: info?.organiser ?? null,
    logoUrl: logo?.url ?? null,
    logoJpeg: logo?.jpeg ?? null,
  };
  return buildSnapshot(input);
}

export type PublishOutcome =
  | { ok: true; revision: number }
  | { ok: false; problem: PublishError['problem'] };

/** Sends a snapshot and reports what happened, without throwing at the caller. */
export async function sendSnapshot(target: PublishTarget, snapshot: Snapshot): Promise<PublishOutcome> {
  try {
    return { ok: true, revision: await publishSnapshot(target, snapshot) };
  } catch (e) {
    return { ok: false, problem: e instanceof PublishError ? e.problem : 'http' };
  }
}

/** The logo as it should travel, or null. Safe to call on every publish. */
export async function publishLogo(tournament: { branding?: { logoDataUrl?: string; logoPlacement?: string } }): Promise<{ url: string | null; jpeg: string | null }> {
  const src = tournament.branding?.logoPlacement === 'none' ? null : tournament.branding?.logoDataUrl;
  const [url, jpeg] = await Promise.all([logoForPublish(src), jpegLogo(src)]);
  return { url, jpeg };
}
