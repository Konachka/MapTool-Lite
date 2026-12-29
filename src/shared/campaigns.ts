import type { Refusal } from './game/protocol';

export const CAMPAIGN_PROBLEMS = ['newerVersion', 'damaged', 'busy'] as const;
export type CampaignProblem = (typeof CAMPAIGN_PROBLEMS)[number];

export interface CampaignListItem {
  readonly id: string;
  readonly name: string;
  readonly updatedAt: number;
  /** Map of the scene that was shown last, for the picture in the list. */
  readonly mapId: string | null;
  readonly problem: CampaignProblem | undefined;
}

export type OpenResult =
  /** `recovered`: the latest state was unreadable and a restore point was opened instead. */
  | { readonly status: 'opened'; readonly recovered: boolean }
  | { readonly status: 'failed'; readonly reason: CampaignProblem };

export interface RestorePoint {
  readonly id: number;
  readonly name: string;
  readonly at: number;
  /** Made by the application at the start of a game, not by the user. */
  readonly automatic: boolean;
}

export interface HostAddress {
  readonly address: string;
  readonly kind: 'radmin' | 'local';
}

export type InvitationResult =
  | {
      readonly status: 'open';
      readonly code: string;
      readonly port: number;
      readonly addresses: readonly HostAddress[];
    }
  | { readonly status: 'failed'; readonly reason: 'portBusy' | 'unknown' };

export interface JoinRequest {
  readonly address: string;
  readonly code: string;
  readonly name: string;
}

/** How a player's connection is doing; the Master has none and is always 'connected'. */
export type SessionStatus =
  | { readonly status: 'connecting' }
  | { readonly status: 'waiting' }
  | { readonly status: 'connected' }
  /** The connection dropped after it had worked; the application keeps trying by itself. */
  | { readonly status: 'reconnecting' }
  | { readonly status: 'failed'; readonly reason: Refusal | 'unreachable' };

export const ARCHIVE_EXTENSION = 'mtlite';

export const TRANSFER_FAILURES = [
  'notCampaign',
  'newerVersion',
  'damaged',
  'diskFull',
  'unknown',
] as const;
export type TransferFailure = (typeof TRANSFER_FAILURES)[number];

export type TransferResult =
  | { readonly status: 'done' }
  | { readonly status: 'cancelled' }
  | { readonly status: 'failed'; readonly reason: TransferFailure };
