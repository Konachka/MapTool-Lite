import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type DragEvent,
  type ReactElement,
} from 'react';
import type { User } from '@shared/game/apply-command';
import {
  activeBattle,
  activeScene,
  CAMPAIGN_KEY,
  UNKNOWN_PLACE,
  type Character,
  type Creature,
  type GameState,
  type Token,
} from '@shared/game/state';
import { formatDistance } from '@shared/distance';
import { isInArea, sceneAreas } from '@shared/game/areas';
import type { Point } from '@shared/geometry';
import { gridFromOutline } from '@shared/grid';
import type { Settings } from '@shared/settings';
import type { Translate } from '../App';
import { SkinPicker } from '../dice/SkinPicker';
import { CreatureLibrary, type Placement } from '../creatures/CreatureLibrary';
import { CreatureWindow } from '../creatures/CreatureWindow';
import { newCreature } from '../creatures/new-creature';
import type { GameClient } from '../game/game-client';
import { SettingsDialog } from '../settings/SettingsDialog';
import { TokenImageDialog } from '../token-image/TokenImageDialog';
import { nameOfFile, pickFile, PICTURE_TYPES } from '../ui';
import type { MapView } from '../view/map-view';
import { BattleBar } from './BattleBar';
import { BattlePanel } from './BattlePanel';
import { CharactersPanel } from './CharactersPanel';
import { DiceTray, type RollRequest } from './DiceTray';
import { AreaMenu } from './AreaMenu';
import { AreaOptions } from './AreaOptions';
import { DrawOptions, PEN_COLORS } from './DrawOptions';
import { EdgePanel } from './EdgePanel';
import { FogOptions } from './FogOptions';
import { GameMenu } from './GameMenu';
import { GameTabs, type GameTab } from './GameTabs';
import { GridPanel } from './GridPanel';
import { HandoutWindow } from './HandoutWindow';
import { ImagesPanel } from './ImagesPanel';
import { JournalPanel } from './JournalPanel';
import { LoadingNotice } from './LoadingNotice';
import { MapCanvas } from './MapCanvas';
import {
  characterToken,
  copyToken,
  creatureTokens,
  DEFAULT_FRAME_COLOR,
  newToken,
} from './new-token';
import { DoorNotices, FailureNotice, RollNotices } from './Notices';
import { PlayersDialog } from './PlayersDialog';
import { SavesDialog } from './SavesDialog';
import { useLoadedReport } from './use-loaded-report';
import { ScenesPanel, useMapImport } from './ScenesPanel';
import { SheetWindow } from './SheetWindow';
import type { AreaPen, FogBrush, InputContext, Pen, Tool } from './table-input';
import { sceneModel } from './table-model';
import { TokenDialog } from './TokenDialog';
import { TokenMenu } from './TokenMenu';
import { TokensPanel } from './TokensPanel';
import { useAttention } from './use-attention';
import { useDice } from './use-dice';
import { useHandoutImport } from './use-handout-import';
import { useShortcuts } from './use-shortcuts';

interface TableScreenProps {
  readonly t: Translate;
  readonly settings: Settings;
  readonly client: GameClient;
  /** The latest state of the campaign was unreadable and an older one is shown. */
  readonly recovered: boolean;
  readonly saveFailed: boolean;
  readonly onSettingsChange: (patch: Partial<Settings>) => void;
  readonly onExit: () => void;
}

/** Waits for the first state of the game; from then on there always is one. */
export function TableScreen(props: TableScreenProps): ReactElement {
  const { client, t } = props;
  const { game } = useSyncExternalStore(client.subscribe, client.getSnapshot);
  if (!game) return <p className="table-loading">{t('common.loading')}</p>;
  return <Table {...props} state={game.state} user={game.user} />;
}

interface TableProps extends TableScreenProps {
  readonly state: GameState;
  readonly user: User;
}

type Dialog = 'menu' | 'players' | 'saves' | 'creatures' | 'settings';
/** What the picture chosen in the dialog is for. */
type ImageTarget = { readonly kind: 'new' } | { readonly kind: 'token'; readonly token: Token };

/** The look the picture dialog starts with. */
const lookOf = (target: ImageTarget): Pick<Token, 'shape' | 'frameColor'> =>
  target.kind === 'token' ? target.token : { shape: 'circle', frameColor: DEFAULT_FRAME_COLOR };

const MASTER_TABS = ['scenes', 'tokens', 'characters', 'battle', 'images', 'journal'] as const;
const PLAYER_TABS = ['characters', 'battle', 'tokens', 'journal'] as const;
const MASTER_TOOLS = ['select', 'ruler', 'pointer', 'draw', 'area', 'fog'] as const;
const PLAYER_TOOLS = ['select', 'ruler', 'pointer', 'draw', 'area'] as const;

function Table({
  t,
  settings,
  client,
  recovered,
  saveFailed,
  state,
  user,
  onSettingsChange,
  onExit,
}: TableProps): ReactElement {
  const { language } = settings;
  const isMaster = user.role === 'master';
  const { status } = useSyncExternalStore(client.subscribe, client.getSnapshot);
  const [view, setView] = useState<MapView>();
  const [tool, setTool] = useState<Tool>('select');
  const [tab, setTab] = useState<GameTab>(isMaster ? 'scenes' : 'characters');
  const [dialog, setDialog] = useState<Dialog>();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [menu, setMenu] = useState<{ readonly tokenId: string; readonly at: Point }>();
  const [editedId, setEditedId] = useState<string>();
  const [sheetId, setSheetId] = useState<string>();
  const [creatureId, setCreatureId] = useState<string>();
  const [fogBrush, setFogBrush] = useState<FogBrush>({
    operation: 'reveal',
    kind: 'brush',
    cells: 3,
  });
  const [pen, setPen] = useState<Pen>({ color: PEN_COLORS.red, erases: false });
  const [areaPen, setAreaPen] = useState<AreaPen>({
    shape: 'circle',
    length: 20,
    width: 5,
    color: state.players[user.id]?.color ?? PEN_COLORS.red,
  });
  const [areaMenu, setAreaMenu] = useState<{ readonly areaId: string; readonly at: Point }>();
  const [outlineCells, setOutlineCells] = useState(1);
  const [feet, setFeet] = useState<number>();
  const [picture, setPicture] = useState<{ readonly file: File; readonly target: ImageTarget }>();
  const [imageFailed, setImageFailed] = useState(false);
  const [creatureLost, setCreatureLost] = useState(false);
  const mapImport = useMapImport(client);
  const handoutImport = useHandoutImport(client);
  const [viewedId, setViewedId] = useState<string>();
  /** Which showing of a picture this player has closed. */
  const [closedShowing, setClosedShowing] = useState<string>();
  const [diceHost, settledRolls] = useDice(client, state, view, settings.diceAnimation);
  useAttention(state, user, settings.attention);

  const scene = activeScene(state);
  const model = useMemo(() => sceneModel(state, user), [state, user]);
  // Tokens can vanish or leave with another scene while they are selected.
  const selection = useMemo(
    () => new Set([...selected].filter((id) => state.tokens[id]?.sceneId === scene?.id)),
    [selected, state.tokens, scene?.id],
  );
  const menuArea = areaMenu && state.areas[areaMenu.areaId];
  const menuToken = menu && state.tokens[menu.tokenId];
  const editedToken = editedId === undefined ? undefined : state.tokens[editedId];
  const openCharacter = sheetId === undefined ? undefined : state.characters[sheetId];
  const openCreature = creatureId === undefined ? undefined : state.creatures[creatureId];
  const viewedHandout = viewedId === undefined ? undefined : state.handouts[viewedId];
  const shownHandout = Object.values(state.handouts).find(({ shownTo }) =>
    shownTo.includes(user.id),
  );
  const showing = shownHandout && `${shownHandout.id}:${String(shownHandout.shownAt)}`;
  const battle = activeBattle(state);
  const isCurtainClosed = state.campaign[CAMPAIGN_KEY]?.curtain === true;
  const setCurtain = (closed: boolean): void => {
    client.run({ type: 'campaign.curtain', closed });
  };
  const [loadedId, setLoadedId] = useState<string>();
  useLoadedReport(client, state, user, loadedId);
  const isMapLoading = !isMaster && scene !== undefined && loadedId !== scene.id;
  const isOutlining = tool === 'cell' && Boolean(scene);

  const openToken = (token: Token): void => {
    if (token.characterId && state.characters[token.characterId]) setSheetId(token.characterId);
    else if (token.creatureId && state.creatures[token.creatureId]) setCreatureId(token.creatureId);
    else if (isMaster || token.ownerId === user.id) setEditedId(token.id);
  };
  const applyOutline = (from: Point, to: Point): void => {
    const grid = scene && gridFromOutline(scene.grid, from, to, outlineCells);
    if (!grid) return;
    client.run({ type: 'scene.update', id: scene.id, patch: { grid: { ...grid, visible: true } } });
    setTool('select');
  };
  const input: InputContext = {
    state,
    user,
    tool: isOutlining || tool !== 'cell' ? tool : 'select',
    fogBrush,
    pen,
    areaPen,
    selection,
    zoomSpeed: settings.zoomSpeed,
    describe: ({ id }) =>
      (model?.tokens.find(({ token }) => token.id === id)?.conditions ?? [])
        .map((condition) => t(`sheet.condition.${condition}`))
        .join(', '),
    onSelect: setSelected,
    onOutline: applyOutline,
    onMeasure: setFeet,
    onTokenMenu: (token, at) => {
      setMenu({ tokenId: token.id, at });
    },
    onAreaMenu: (area, at) => {
      setAreaMenu({ areaId: area.id, at });
    },
    onTokenOpen: openToken,
  };

  const addTokens = (tokens: readonly ReturnType<typeof newToken>[]): void => {
    if (!tokens.length) return;
    client.run({ type: 'token.create', tokens: [...tokens] });
    setSelected(new Set(tokens.map(({ id }) => id)));
  };
  const duplicate = (ids: readonly string[]): void => {
    if (!scene || !isMaster) return;
    const tokens = ids.map((id) => state.tokens[id]).filter((token) => token !== undefined);
    addTokens(tokens.map((token) => copyToken(scene, token)));
  };
  const center = (): Point => view?.camera.center ?? { x: 0, y: 0 };
  const placeCharacter = (character: Character): void => {
    if (scene) addTokens([characterToken(scene, center(), character)]);
  };
  const placeCreature = (creature: Creature, { count, hidden, fight }: Placement): void => {
    if (!scene) return;
    const tokens = creatureTokens(state, scene, center(), creature, { count, hidden });
    client.run({ type: 'token.create', creature, tokens: [...tokens] });
    if (fight) client.run({ type: 'battle.join', tokenIds: tokens.map(({ id }) => id) });
    setSelected(new Set(tokens.map(({ id }) => id)));
    setDialog(undefined);
  };
  const keepCreature = async ({
    name,
    imageId,
    shape,
    frameColor,
    size,
    hitPoints,
    notes,
  }: Token): Promise<void> => {
    const creature = {
      ...newCreature(name),
      ...{ imageId, shape, frameColor, size, notes },
      ...(hitPoints?.max ? { hitPoints: hitPoints.max } : {}),
    };
    setCreatureLost(false);
    try {
      await window.maptool.saveCreature(creature);
      setDialog('creatures');
    } catch (error) {
      console.error('The creature did not get into the library', error);
      setCreatureLost(true);
    }
  };
  const choosePicture = (target: ImageTarget): void => {
    pickFile(PICTURE_TYPES, (file) => {
      setPicture({ file, target });
    });
  };
  const applyPicture = async (
    { file, target }: NonNullable<typeof picture>,
    result: { readonly image: Blob; readonly shape: Token['shape']; readonly frameColor: string },
  ): Promise<void> => {
    setPicture(undefined);
    setImageFailed(false);
    const { shape, frameColor } = result;
    try {
      const imageId = await window.maptool.saveImage(await result.image.arrayBuffer());
      if (target.kind === 'token') {
        const patch = { imageId, shape, frameColor };
        client.run({ type: 'token.update', ids: [target.token.id], patch });
      } else if (scene) {
        addTokens([
          newToken(scene, center(), { name: nameOfFile(file), imageId, shape, frameColor }),
        ]);
      }
    } catch (error) {
      console.error('The token picture was not stored', error);
      setImageFailed(true);
    }
  };

  const { diceSkin: skin } = settings;
  const roll = useCallback(
    (request: RollRequest): void => {
      client.run({ type: 'dice.roll', id: crypto.randomUUID(), skin, ...request });
    },
    [client, skin],
  );
  const find = (token: Token): void => {
    if (token.sceneId !== scene?.id) return;
    setSelected(new Set([token.id]));
    view?.centerOn(token);
  };
  const ownToken = Object.values(state.tokens).find(({ ownerId }) => ownerId === user.id);

  useEffect(() => {
    view?.setEconomy(settings.economy);
  }, [view, settings.economy]);

  useEffect(() => {
    view?.setTokenOptions({ names: settings.tokenNames, conditions: settings.tokenConditions });
  }, [view, settings.tokenNames, settings.tokenConditions]);

  const actingId = battle?.turnId;
  const acting = actingId ? state.tokens[actingId] : undefined;
  const latestActing = useRef(acting);
  useEffect(() => {
    latestActing.current = acting;
  }, [acting]);
  useEffect(() => {
    const token = latestActing.current;
    // Once per turn: afterwards everybody may look wherever they like.
    if (settings.followTurn && token && token.sceneId !== UNKNOWN_PLACE) view?.centerOn(token);
  }, [view, settings.followTurn, actingId, battle?.round]);

  /** What Esc does: first lets go of whatever is in the way, then opens the menu of the game. */
  const goBack = (): void => {
    if (menu) setMenu(undefined);
    else if (areaMenu) setAreaMenu(undefined);
    else if (openCharacter) setSheetId(undefined);
    else if (openCreature) setCreatureId(undefined);
    else if (tool !== 'select') setTool('select');
    else setDialog('menu');
  };
  useShortcuts({ client, state, user, scene, selection, onDuplicate: duplicate, onEscape: goBack });

  const dropFile = (event: DragEvent): void => {
    event.preventDefault();
    const file = event.dataTransfer.files.item(0);
    if (file && isMaster) void mapImport.start(() => window.maptool.importMapFile(file));
  };

  const tabs: readonly GameTab[] = isMaster ? MASTER_TABS : PLAYER_TABS;
  const tools: readonly Tool[] = isMaster ? MASTER_TOOLS : PLAYER_TOOLS;
  const waitsForMap = isMaster && !scene;
  return (
    <div
      className="table"
      data-battle={Boolean(battle)}
      onDragOver={(event) => {
        event.preventDefault();
      }}
      onDrop={dropFile}
    >
      <div className="stage">
        <MapCanvas
          client={client}
          model={model}
          input={input}
          onLoad={setLoadedId}
          onReady={setView}
        />
        {isMapLoading && (
          <div className="map-loading" role="status">
            <span className="spinner" aria-hidden="true" />
            <p>{t('loading.player')}</p>
          </div>
        )}
        {isCurtainClosed && !isMaster && <div className="curtain" />}
        <div ref={diceHost} className="dice-stage" />
        {isOutlining && <p className="stage-hint">{t('grid.outline.onMap')}</p>}
        {scene && feet !== undefined && (
          <p className="stage-hint">{formatDistance(feet, settings.distanceUnit, t)}</p>
        )}
        {tool === 'fog' && scene && (
          <FogOptions
            t={t}
            client={client}
            scene={scene}
            brush={fogBrush}
            onBrushChange={setFogBrush}
          />
        )}
        {tool === 'draw' && scene && (
          <DrawOptions
            t={t}
            client={client}
            scene={scene}
            pen={pen}
            isMaster={isMaster}
            onPenChange={setPen}
          />
        )}
        {tool === 'area' && scene && (
          <AreaOptions
            t={t}
            client={client}
            areas={sceneAreas(state, scene.id)}
            user={user}
            pen={areaPen}
            onPenChange={setAreaPen}
          />
        )}
        {battle && (
          <BattleBar
            t={t}
            client={client}
            state={state}
            user={user}
            battle={battle}
            skin={skin}
            onFind={find}
          />
        )}
        {!scene && (isMaster || !isCurtainClosed) && (
          <div className="stage-empty">
            <p>{t(isMaster ? 'table.empty.title' : 'table.waiting.title')}</p>
            <p className="hint">{t(isMaster ? 'table.empty.hint' : 'table.waiting.hint')}</p>
          </div>
        )}
      </div>

      <div className="notices">
        {status.status !== 'connected' && (
          <div className="notice-card" role="alert">
            {t(
              status.status === 'failed'
                ? `connection.${status.reason}`
                : `connection.${status.status}`,
            )}
          </div>
        )}
        {recovered && <div className="notice-card">{t('campaigns.recovered')}</div>}
        {isMaster && isCurtainClosed && (
          <div className="notice-card" role="status">
            <span>{t('curtain.closed')}</span>
            <button
              type="button"
              className="primary"
              onClick={() => {
                setCurtain(false);
              }}
            >
              {t('curtain.open')}
            </button>
          </div>
        )}
        {isMaster && <DoorNotices t={t} client={client} state={state} />}
        {isMaster && <LoadingNotice t={t} state={state} />}
        <FailureNotice t={t} client={client} />
        {imageFailed && (
          <div className="notice-card" role="alert">
            {t('image.failed')}
          </div>
        )}
        {creatureLost && (
          <div className="notice-card" role="alert">
            {t('creatures.saveFailed')}
          </div>
        )}
      </div>
      <RollNotices t={t} language={language} settled={settledRolls} />

      <EdgePanel side="left" label={t('panel.tools')}>
        <nav className="toolbar">
          {tools.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={tool === option}
              title={t(`toolHint.${option}` as 'toolHint.select')}
              onClick={() => {
                setTool(option);
              }}
            >
              {t(`tool.${option}` as 'tool.select')}
            </button>
          ))}
          <hr />
          <button
            type="button"
            disabled={!scene}
            onClick={() => {
              view?.fit();
            }}
          >
            {t('tool.fit')}
          </button>
          {ownToken && (
            <button
              type="button"
              onClick={() => {
                find(ownToken);
              }}
            >
              {t('tool.myToken')}
            </button>
          )}
          <button
            type="button"
            title="Ctrl+Z"
            onClick={() => {
              client.undo();
            }}
          >
            {t('tool.undo')}
          </button>
          <button
            type="button"
            title="Ctrl+Y"
            onClick={() => {
              client.redo();
            }}
          >
            {t('tool.redo')}
          </button>
          {isMaster && (
            <>
              <hr />
              <button
                type="button"
                aria-pressed={isCurtainClosed}
                title={t('curtain.hint')}
                onClick={() => {
                  setCurtain(!isCurtainClosed);
                }}
              >
                {t('curtain.close')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDialog('players');
                }}
              >
                {t('players.title')}
              </button>
            </>
          )}
        </nav>
      </EdgePanel>

      <GameTabs
        t={t}
        tabs={tabs}
        tab={tab}
        onTabChange={setTab}
        pinnedTab={waitsForMap || mapImport.state.status !== 'idle' ? 'scenes' : undefined}
        dropTab={isMaster ? 'images' : undefined}
        onDropFiles={(files) => void handoutImport.add(files)}
      >
        <div className="panel">
          {tab === 'scenes' && isMaster && (
            <>
              <ScenesPanel t={t} client={client} state={state} mapImport={mapImport} />
              {scene && (
                <GridPanel
                  key={scene.id}
                  t={t}
                  grid={scene.grid}
                  outlining={isOutlining}
                  outlineCells={outlineCells}
                  onOutlineCellsChange={setOutlineCells}
                  onToggleOutlining={() => {
                    setTool(isOutlining ? 'select' : 'cell');
                  }}
                  onChange={(grid) => {
                    client.run({ type: 'scene.update', id: scene.id, patch: { grid } });
                  }}
                />
              )}
            </>
          )}
          {tab === 'tokens' && (
            <TokensPanel
              t={t}
              state={state}
              scene={scene}
              selection={selection}
              isMaster={isMaster}
              onOpenLibrary={() => {
                setDialog('creatures');
              }}
              onAddWithImage={() => {
                choosePicture({ kind: 'new' });
              }}
              onAddPlain={() => {
                if (scene) addTokens([newToken(scene, center(), { name: t('tokens.newName') })]);
              }}
              onReuse={({ name, imageId, shape, frameColor, size, hitPoints }) => {
                if (!scene) return;
                const full = hitPoints && { ...hitPoints, current: hitPoints.max, temporary: 0 };
                const look = { name, imageId, shape, frameColor, size, hitPoints: full };
                addTokens([newToken(scene, center(), look)]);
              }}
              onFind={find}
            />
          )}
          {tab === 'characters' && (
            <CharactersPanel
              t={t}
              client={client}
              state={state}
              user={user}
              scene={scene}
              onOpen={setSheetId}
              onPlace={placeCharacter}
            />
          )}
          {tab === 'battle' && (
            <BattlePanel
              t={t}
              client={client}
              state={state}
              user={user}
              scene={scene}
              selection={selection}
              skin={skin}
            />
          )}
          {tab === 'images' && isMaster && (
            <ImagesPanel
              t={t}
              client={client}
              state={state}
              handoutImport={handoutImport}
              onOpen={setViewedId}
            />
          )}
          {tab === 'journal' && <JournalPanel t={t} language={language} rolls={state.rolls} />}
        </div>
      </GameTabs>

      <EdgePanel side="bottom" label={t('dice.title')}>
        <DiceTray t={t} language={language} isMaster={isMaster} onRoll={roll} />
      </EdgePanel>

      {openCharacter && (
        <SheetWindow
          t={t}
          language={language}
          character={openCharacter}
          onChange={(patch) => {
            client.run({ type: 'character.update', id: openCharacter.id, patch });
          }}
          onRoll={roll}
          onPortrait={(portraitId) => {
            client.run({ type: 'character.portrait', id: openCharacter.id, portraitId });
          }}
          onClose={() => {
            setSheetId(undefined);
          }}
        />
      )}
      {openCreature && isMaster && (
        <CreatureWindow
          t={t}
          language={language}
          creature={openCreature}
          onRoll={roll}
          onClose={() => {
            setCreatureId(undefined);
          }}
        />
      )}
      {areaMenu && menuArea && scene && (
        <AreaMenu
          t={t}
          unit={settings.distanceUnit}
          area={menuArea}
          at={areaMenu.at}
          onSelectInside={
            isMaster
              ? () => {
                  const inside = Object.values(state.tokens).filter(
                    (token) => token.sceneId === scene.id && isInArea(menuArea, scene.grid, token),
                  );
                  setSelected(new Set(inside.map(({ id }) => id)));
                  setTool('select');
                }
              : undefined
          }
          onRemove={() => {
            client.run({ type: 'area.remove', ids: [menuArea.id] });
          }}
          onClose={() => {
            setAreaMenu(undefined);
          }}
        />
      )}
      {menu && menuToken && (
        <TokenMenu
          t={t}
          client={client}
          state={state}
          user={user}
          token={menuToken}
          ids={[...selection]}
          at={menu.at}
          onClose={() => {
            setMenu(undefined);
          }}
          onOpenSheet={() => {
            openToken(menuToken);
          }}
          onProperties={() => {
            setEditedId(menuToken.id);
          }}
          onDuplicate={() => {
            duplicate([...selection]);
          }}
          onOpenCreature={() => {
            openToken(menuToken);
          }}
          onKeepCreature={() => {
            void keepCreature(menuToken);
          }}
        />
      )}
      {editedToken && (
        <TokenDialog
          key={editedToken.id}
          t={t}
          state={state}
          token={editedToken}
          isMaster={isMaster}
          onChange={(patch) => {
            client.run({ type: 'token.update', ids: [editedToken.id], patch });
          }}
          onPickImage={() => {
            choosePicture({ kind: 'token', token: editedToken });
          }}
          onClose={() => {
            setEditedId(undefined);
          }}
        />
      )}
      {dialog === 'creatures' && (
        <CreatureLibrary
          t={t}
          language={language}
          table={{
            hasMap: Boolean(scene),
            onPlace: placeCreature,
            onSaved: (creature) => {
              // The campaign has a copy of its own for the tokens that stand on its maps.
              if (state.creatures[creature.id]) client.run({ type: 'creature.save', creature });
            },
          }}
          onClose={() => {
            setDialog(undefined);
          }}
        />
      )}
      {picture && (
        <TokenImageDialog
          t={t}
          file={picture.file}
          initialShape={lookOf(picture.target).shape}
          initialFrameColor={lookOf(picture.target).frameColor}
          onCancel={() => {
            setPicture(undefined);
          }}
          onConfirm={(result) => void applyPicture(picture, result)}
        />
      )}
      {dialog === 'menu' && (
        <GameMenu
          t={t}
          isMaster={isMaster}
          onClose={() => {
            setDialog(undefined);
          }}
          onOpen={setDialog}
          onExit={onExit}
        />
      )}
      {dialog === 'players' && (
        <PlayersDialog
          t={t}
          client={client}
          state={state}
          onClose={() => {
            setDialog(undefined);
          }}
        />
      )}
      {dialog === 'settings' && (
        <SettingsDialog
          t={t}
          settings={settings}
          saveFailed={saveFailed}
          skinPicker={
            <SkinPicker
              t={t}
              value={settings.diceSkin}
              playerColor={state.players[user.id]?.color ?? DEFAULT_FRAME_COLOR}
              onChange={(diceSkin) => {
                onSettingsChange({ diceSkin });
              }}
            />
          }
          onChange={onSettingsChange}
          onClose={() => {
            setDialog(undefined);
          }}
        />
      )}
      {dialog === 'saves' && (
        <SavesDialog
          t={t}
          language={language}
          onClose={() => {
            setDialog(undefined);
          }}
        />
      )}
      {viewedHandout && (
        <HandoutWindow
          t={t}
          handout={viewedHandout}
          onClose={() => {
            setViewedId(undefined);
          }}
        />
      )}
      {/* The last one here: of several open windows the last takes the keys, and this one can come
          while another is open. */}
      {shownHandout && showing !== closedShowing && (
        <HandoutWindow
          key={showing}
          t={t}
          handout={shownHandout}
          onClose={() => {
            setClosedShowing(showing);
          }}
        />
      )}
    </div>
  );
}
