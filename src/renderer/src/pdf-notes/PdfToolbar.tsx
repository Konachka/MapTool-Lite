import type { ReactElement, ReactNode } from 'react';
import type { MessageKey } from '@shared/locale';
import type { Translate } from '../App';
import type { Tool } from './editor-types';
import type { NoteStyle } from './notes';

const TOOLS: readonly { readonly tool: Tool; readonly label: MessageKey; readonly icon: string }[] =
  [
    { tool: 'select', label: 'pdf.tool.select', icon: 'M4 2l8.5 7H8l-1.5 5z' },
    { tool: 'text', label: 'pdf.tool.text', icon: 'M3 5V3h10v2M8 3v10M6 13h4' },
    {
      tool: 'pencil',
      label: 'pdf.tool.pencil',
      icon: 'M2.5 13.5l.8-3.3 8-8 2.5 2.5-8 8zM9.8 3.7l2.5 2.5',
    },
    {
      tool: 'eraser',
      label: 'pdf.tool.eraser',
      icon: 'M6 13.5L2.5 10 9.5 3 13.5 7 7 13.5zM5.5 7l4 4M6 13.5h7.5',
    },
  ];

const TEXT_SIZES = [8, 10, 12, 14, 18, 24, 36] as const;

interface IconButtonProps {
  readonly label: string;
  readonly onClick: () => void;
  readonly pressed?: boolean;
  readonly disabled?: boolean;
  readonly children: ReactNode;
}

function IconButton({
  label,
  onClick,
  pressed,
  disabled = false,
  children,
}: IconButtonProps): ReactElement {
  return (
    <button
      type="button"
      className="pdf-notes-button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

const Icon = ({ path }: { readonly path: string }): ReactElement => (
  <svg viewBox="0 0 16 16" aria-hidden="true">
    <path d={path} />
  </svg>
);

interface PdfToolbarProps {
  readonly t: Translate;
  readonly fileName: string;
  readonly locked: boolean;
  readonly tool: Tool;
  readonly style: NoteStyle;
  readonly canUndo: boolean;
  readonly canSave: boolean;
  readonly saving: boolean;
  readonly zoomPercent: number;
  readonly fitsWidth: boolean;
  readonly onTool: (tool: Tool) => void;
  readonly onStyle: (style: Partial<NoteStyle>) => void;
  readonly onUndo: () => void;
  readonly onZoom: (direction: 1 | -1) => void;
  readonly onFitWidth: () => void;
  readonly onSave: () => void;
}

export function PdfToolbar({
  t,
  fileName,
  locked,
  tool,
  style,
  canUndo,
  canSave,
  saving,
  zoomPercent,
  fitsWidth,
  onTool,
  onStyle,
  onUndo,
  onZoom,
  onFitWidth,
  onSave,
}: PdfToolbarProps): ReactElement {
  return (
    <div className="pdf-notes-toolbar" role="toolbar" aria-label={t('pdf.tools')}>
      <h2 title={fileName}>{fileName}</h2>
      {!locked && (
        <>
          <div className="pdf-notes-group">
            {TOOLS.map(({ tool: value, label, icon }) => (
              <IconButton
                key={value}
                label={t(label)}
                pressed={tool === value}
                onClick={() => {
                  onTool(value);
                }}
              >
                <Icon path={icon} />
              </IconButton>
            ))}
          </div>
          <div className="pdf-notes-group">
            <input
              type="color"
              aria-label={t('pdf.color')}
              title={t('pdf.color')}
              value={style.color}
              onChange={(event) => {
                onStyle({ color: event.target.value });
              }}
            />
            <select
              aria-label={t('pdf.size')}
              title={t('pdf.size')}
              value={style.size}
              onChange={(event) => {
                onStyle({ size: Number(event.target.value) });
              }}
            >
              {TEXT_SIZES.map((size) => (
                <option key={size}>{size}</option>
              ))}
            </select>
            <IconButton label={t('pdf.undo')} disabled={!canUndo} onClick={onUndo}>
              <Icon path="M6 3L2.5 6.5 6 10M3 6.5h6.5a3.5 3.5 0 010 7H6" />
            </IconButton>
          </div>
        </>
      )}
      <div className="pdf-notes-group">
        <IconButton
          label={t('pdf.zoomOut')}
          onClick={() => {
            onZoom(-1);
          }}
        >
          <Icon path="M3 8h10" />
        </IconButton>
        <output>{t('pdf.zoom', { percent: String(zoomPercent) })}</output>
        <IconButton
          label={t('pdf.zoomIn')}
          onClick={() => {
            onZoom(1);
          }}
        >
          <Icon path="M3 8h10M8 3v10" />
        </IconButton>
        <IconButton label={t('pdf.fitWidth')} pressed={fitsWidth} onClick={onFitWidth}>
          <Icon path="M2 3v10M14 3v10M4.5 8h7M6.5 6l-2 2 2 2M9.5 6l2 2-2 2" />
        </IconButton>
      </div>
      {!locked && (
        <button
          type="button"
          className="pdf-notes-button pdf-notes-save"
          disabled={!canSave || saving}
          onClick={onSave}
        >
          {t(saving ? 'pdf.saving' : 'pdf.save')}
        </button>
      )}
    </div>
  );
}
