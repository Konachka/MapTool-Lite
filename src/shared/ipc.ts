import type {
  CampaignListItem,
  InvitationResult,
  JoinRequest,
  OpenResult,
  RestorePoint,
  SessionStatus,
} from './campaigns';
import type { ClientMessage, ServerMessage } from './game/protocol';
import type { ImportResult } from './maps';
import type { Settings } from './settings';

export const IpcChannel = {
  GetBootstrap: 'app:get-bootstrap',
  SaveSettings: 'settings:save',

  ListCampaigns: 'campaigns:list',
  CreateCampaign: 'campaigns:create',
  OpenCampaign: 'campaigns:open',
  DeleteCampaign: 'campaigns:delete',

  JoinGame: 'session:join',
  LeaveGame: 'session:leave',
  SendToSession: 'session:send',
  SessionMessage: 'session:message',
  SessionStatus: 'session:status',
  InvitePlayers: 'session:invite',
  StopInviting: 'session:stop-inviting',
  ListRestorePoints: 'session:list-restore-points',
  AddRestorePoint: 'session:add-restore-point',
  OpenRestorePoint: 'session:open-restore-point',
  SaveImage: 'session:save-image',

  PickAndImportMap: 'maps:pick-and-import',
  ImportMapFile: 'maps:import-file',
  CancelMapImport: 'maps:cancel-import',
  MapImportProgress: 'maps:import-progress',
} as const;

export interface Bootstrap {
  readonly version: string;
  readonly settings: Settings;
}

/** Everything the interface may ask of the main process; exposed as `window.maptool`. */
export interface MaptoolApi {
  readonly getBootstrap: () => Promise<Bootstrap>;
  readonly saveSettings: (settings: Settings) => Promise<void>;

  readonly listCampaigns: () => Promise<readonly CampaignListItem[]>;
  readonly createCampaign: (name: string) => Promise<string>;
  /** Starts the game; the state arrives through `onSessionMessage`. */
  readonly openCampaign: (id: string) => Promise<OpenResult>;
  readonly deleteCampaign: (id: string) => Promise<void>;

  /** Returns false when the address makes no sense; everything else arrives as a status. */
  readonly joinGame: (request: JoinRequest) => Promise<boolean>;
  readonly leaveGame: () => Promise<void>;
  readonly sendToSession: (message: ClientMessage) => void;
  /** Both return the function that unsubscribes. */
  readonly onSessionMessage: (listener: (message: ServerMessage) => void) => () => void;
  readonly onSessionStatus: (listener: (status: SessionStatus) => void) => () => void;
  readonly invitePlayers: () => Promise<InvitationResult>;
  readonly stopInviting: () => Promise<void>;
  readonly listRestorePoints: () => Promise<readonly RestorePoint[]>;
  readonly addRestorePoint: (name: string) => Promise<void>;
  readonly openRestorePoint: (id: number) => Promise<void>;
  /** Stores a picture where everyone in the game can see it and returns its id. */
  readonly saveImage: (data: ArrayBuffer) => Promise<string>;

  readonly pickAndImportMap: () => Promise<ImportResult>;
  readonly importMapFile: (file: File) => Promise<ImportResult>;
  readonly cancelMapImport: () => Promise<void>;
  /** `listener` receives a fraction from 0 to 1. Returns the function that unsubscribes. */
  readonly onMapImportProgress: (listener: (fraction: number) => void) => () => void;
}
