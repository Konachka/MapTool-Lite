import { useState, type ReactElement } from 'react';
import { clamp } from '@shared/geometry';
import { RESOURCE_RESETS, type Resource } from '@shared/rules/character';
import { COUNT_LIMIT, NumberField, RemoveButton, SelectField, Stepper, TextField } from './fields';
import { longRest, shortRest } from './sheet-actions';
import type { SheetPartProps } from './sheet-context';

const MAX_RESOURCES = 200;

interface ResourceProps extends SheetPartProps {
  readonly resource: Resource;
}

const replaceResource = (
  { update }: SheetPartProps,
  id: string,
  change: (resource: Resource) => Resource,
): void => {
  update(({ resources }) => ({
    resources: resources.map((other) => (other.id === id ? change(other) : other)),
  }));
};

function ResourceRow({
  onEdit,
  ...props
}: ResourceProps & { readonly onEdit: () => void }): ReactElement {
  const { t, readOnly, resource } = props;
  const name = resource.name || t('sheet.resource.new');
  return (
    <div className="sheet-resource">
      <span>
        <strong>{name}</strong>
        <small className="sheet-hint">{t(`sheet.resource.reset.${resource.reset}`)}</small>
      </span>
      <Stepper
        t={t}
        name={name}
        value={resource.current}
        max={resource.max}
        suffix={` / ${resource.max}`}
        readOnly={readOnly}
        onStep={(delta) => {
          replaceResource(props, resource.id, (newest) => ({
            ...newest,
            current: clamp(newest.current + delta, 0, Math.max(newest.current, newest.max)),
          }));
        }}
      />
      {!readOnly && (
        <button
          type="button"
          className="sheet-link"
          aria-label={t('sheet.edit.item', { name })}
          onClick={onEdit}
        >
          {t('sheet.edit')}
        </button>
      )}
    </div>
  );
}

function ResourceEditor({
  onDone,
  ...props
}: ResourceProps & { readonly onDone: () => void }): ReactElement {
  const { t, readOnly, update, resource } = props;
  const patch = (change: Partial<Resource>): void => {
    replaceResource(props, resource.id, (newest) => ({ ...newest, ...change }));
  };
  return (
    <div className="sheet-fields">
      <TextField
        label={t('sheet.weapon.name')}
        value={resource.name}
        readOnly={readOnly}
        onChange={(name) => {
          patch({ name });
        }}
      />
      <SelectField
        label={t('sheet.resource.reset')}
        value={resource.reset}
        options={RESOURCE_RESETS.map((value) => ({
          value,
          label: t(`sheet.resource.reset.${value}`),
        }))}
        readOnly={readOnly}
        onChange={(reset) => {
          patch({ reset });
        }}
      />
      <NumberField
        label={t('sheet.resource.current')}
        value={resource.current}
        min={0}
        max={COUNT_LIMIT}
        readOnly={readOnly}
        onChange={(current) => {
          patch({ current });
        }}
      />
      <NumberField
        label={t('sheet.resource.max')}
        value={resource.max}
        min={0}
        max={COUNT_LIMIT}
        readOnly={readOnly}
        onChange={(max) => {
          patch({ max });
        }}
      />
      <div className="sheet-item-actions">
        <button type="button" className="sheet-button" onClick={onDone}>
          {t('sheet.done')}
        </button>
        <RemoveButton
          t={t}
          name={resource.name}
          onRemove={() => {
            update(({ resources }) => ({
              resources: resources.filter((other) => other.id !== resource.id),
            }));
          }}
        />
      </div>
    </div>
  );
}

export function ResourcesPanel(props: SheetPartProps): ReactElement {
  const { t, sheet, readOnly, update } = props;
  const [editedId, setEditedId] = useState<string>();

  const add = (): void => {
    const resource: Resource = {
      id: crypto.randomUUID(),
      name: t('sheet.resource.new'),
      current: 1,
      max: 1,
      reset: 'long',
    };
    update(({ resources }) => ({ resources: [...resources, resource] }));
    setEditedId(resource.id);
  };

  return (
    <section className="sheet-section">
      <h3>{t('sheet.resources')}</h3>
      {!sheet.resources.length && <p className="sheet-hint">{t('sheet.resources.empty')}</p>}
      <ul className="sheet-items">
        {sheet.resources.map((resource) => (
          <li key={resource.id}>
            {resource.id === editedId && !readOnly ? (
              <ResourceEditor
                {...props}
                resource={resource}
                onDone={() => {
                  setEditedId(undefined);
                }}
              />
            ) : (
              <ResourceRow
                {...props}
                resource={resource}
                onEdit={() => {
                  setEditedId(resource.id);
                }}
              />
            )}
          </li>
        ))}
      </ul>
      {!readOnly && (
        <div className="sheet-actions">
          <button
            type="button"
            className="sheet-button"
            disabled={sheet.resources.length >= MAX_RESOURCES}
            onClick={add}
          >
            {t('sheet.resource.add')}
          </button>
          <button
            type="button"
            className="sheet-button"
            title={t('sheet.rest.short.hint')}
            onClick={() => {
              update(shortRest);
            }}
          >
            {t('sheet.rest.short')}
          </button>
          <button
            type="button"
            className="sheet-button"
            title={t('sheet.rest.long.hint')}
            onClick={() => {
              update(longRest);
            }}
          >
            {t('sheet.rest.long')}
          </button>
        </div>
      )}
    </section>
  );
}
