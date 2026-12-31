import type {
  CampaignListItem,
  InvitationResult,
  JoinRequest,
  OpenResult,
  RestorePoint,
  SessionStatus,
  TransferResult,
} from './campaigns';
import type { ClientMessage, ServerMessage } from './game/protocol';
import type { Creature } from './game/state';
import type { ImageResult } from './images';
import type { ImportResult } from './maps';
import type { Settings } from './settings';
import type { UpdateStatus } from './updates';

export const IpcChannel = {
  GetBootstrap: 'app:get-bootstrap',
  SaveSettings: 'settings:save',

  SetFullscreen: 'window:set-fullscreen',
  FullscreenChanged: 'window:fullscreen-changed',
  FlashWindow: 'window:flash',
  OpenDataFolder: 'app:open-data-folder',

  GetUpdateStatus: 'updates:get-status',
  UpdateStatus: 'updates:status',
  CheckForUpdate: 'updates:check',
  DownloadUpdate: 'updates:download',
  InstallUpdate: 'updates:install',

  ListCampaigns: 'campaigns:list',
  CreateCampaign: 'campaigns:create',
  OpenCampaign: 'campaigns:open',
  DeleteCampaign: 'campaigns:delete',
  ExportCampaign: 'campaigns:export',
  ImportCampaign: 'campaigns:import',
  CancelTransfer: 'campaigns:cancel-transfer',
  TransferProgress: 'campaigns:transfer-progress',

  ListCreatures: 'creatures:list',
  SaveCreature: 'creatures:save',
  DeleteCreature: 'creatures:delete',
  SaveCreatureImage: 'creatures:save-image',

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
  SaveHandoutImage: 'session:save-handout-image',

  PickAndImportMap: 'maps:pick-and-import',
  ImportMapFile: 'maps:import-file',
  CancelMapImport: 'maps:cancel-import',
  MapImportProgress: 'maps:import-progress',

  PrintSheet: 'files:print-sheet',
  FetchPortrait: 'files:fetch-portrait',
} as const;

export interface Bootstrap {
  readonly version: string;
  readonly settings: Settings;
}

/** Everything the interface may ask of the main process; exposed as `window.maptool`. */
export interface MaptoolApi {
  readonly getBootstrap: () => Promise<Bootstrap>;
  /** Also applies the size of the interface to the window. */
  readonly saveSettings: (settings: Settings) => Promise<void>;

  readonly setFullscreen: (fullscreen: boolean) => Promise<void>;
  /** However it happened: from the settings, with F11 or by the system. */
  readonly onFullscreenChange: (listener: (fullscreen: boolean) => void) => () => void;
  /** Flashes the button in the taskbar until the window is in front. */
  readonly flashWindow: () => void;
  /** Returns false when the system could not show the folder. */
  readonly openDataFolder: () => Promise<boolean>;

  readonly getUpdateStatus: () => Promise<UpdateStatus>;
  readonly onUpdateStatus: (listener: (status: UpdateStatus) => void) => () => void;
  /** These report through `onUpdateStatus`; the last one closes the application. */
  readonly checkForUpdate: () => Promise<void>;
  readonly downloadUpdate: () => Promise<void>;
  readonly installUpdate: () => Promise<void>;

  readonly listCampaigns: () => Promise<readonly CampaignListItem[]>;
  readonly createCampaign: (name: string) => Promise<string>;
  /** Starts the game; the state arrives through `onSessionMessage`. */
  readonly openCampaign: (id: string) => Promise<OpenResult>;
  readonly deleteCampaign: (id: string) => Promise<void>;
  /** Asks where to write the running game and packs it into one file. */
  readonly exportCampaign: () => Promise<TransferResult>;
  readonly importCampaign: () => Promise<TransferResult>;
  readonly cancelTransfer: () => Promise<void>;
  readonly onTransferProgress: (listener: (fraction: number) => void) => () => void;

  /** The library of this computer, shared by all campaigns. Every change returns what is in it now. */
  readonly listCreatures: () => Promise<readonly Creature[]>;
  readonly saveCreature: (creature: Creature) => Promise<readonly Creature[]>;
  readonly deleteCreature: (id: string) => Promise<readonly Creature[]>;
  /** Unlike `saveImage`, needs no running game. */
  readonly saveCreatureImage: (data: ArrayBuffer) => Promise<string>;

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
  /** The same for a picture to be looked at in full size; only for the Master. */
  readonly saveHandoutImage: (data: ArrayBuffer) => Promise<ImageResult>;

  readonly pickAndImportMap: () => Promise<ImportResult>;
  readonly importMapFile: (file: File) => Promise<ImportResult>;
  readonly cancelMapImport: () => Promise<void>;
  /** `listener` receives a fraction from 0 to 1. Returns the function that unsubscribes. */
  readonly onMapImportProgress: (listener: (fraction: number) => void) => () => void;

  /** Asks where to write a sheet and prints it; false when the user changed their mind. */
  readonly printSheet: (html: string, fileName: string) => Promise<boolean>;
  /** Downloads a portrait from Long Story Short; undefined when it cannot be had. */
  readonly fetchPortrait: (url: string) => Promise<ArrayBuffer | undefined>;
}
