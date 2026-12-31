import { useEffect, useState } from "react";
import type { DesktopAppState, NewProjectTarget } from "../../../contracts/desktop-state";
import type { PiDesktopApi } from "../../../contracts/ipc";
import {
  logUnexpectedActionError,
  type RunStateAction,
} from "../../app/actions/use-desktop-actions";
import { PiLogoMark } from "../../ui/icons";

const CREATE_PROJECT_KEY = "create-project";

interface NewProjectViewProps {
  readonly api: PiDesktopApi;
  readonly runStateAction: RunStateAction;
  readonly snapshot: DesktopAppState;
}

export function NewProjectView({ api, runStateAction, snapshot }: NewProjectViewProps) {
  const [baseFolder, setBaseFolder] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [target, setTarget] = useState<NewProjectTarget | undefined>();
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let current = true;
    api
      .getNewProjectDefaults()
      .then((defaults) => {
        if (current) setBaseFolder((existing) => existing || defaults.baseFolder);
      })
      .catch(logUnexpectedActionError);
    return () => {
      current = false;
    };
  }, [api]);

  useEffect(() => {
    setTarget(undefined);
    if (!baseFolder || !name.trim()) return;
    let current = true;
    api
      .inspectNewProjectTarget(baseFolder, name)
      .then((answer) => {
        if (current) setTarget(answer);
      })
      .catch(logUnexpectedActionError);
    return () => {
      current = false;
    };
  }, [api, baseFolder, name]);

  const changeLocation = () => {
    api
      .pickNewProjectBaseFolder()
      .then((picked) => {
        if (picked) setBaseFolder(picked);
      })
      .catch(logUnexpectedActionError);
  };

  const canCreate =
    Boolean(baseFolder) && Boolean(name.trim()) && target?.blocked === false && !creating;

  const create = () => {
    if (!canCreate) return;
    setCreating(true);
    runStateAction({
      key: CREATE_PROJECT_KEY,
      label: "Creating project...",
      run: () => api.createProject({ baseFolder, name, description }),
    })
      .catch(logUnexpectedActionError)
      .finally(() => setCreating(false));
  };

  return (
    <section className="canvas canvas--new-thread">
      <form
        className="new-thread new-project"
        onSubmit={(event) => {
          event.preventDefault();
          create();
        }}
      >
        <div className="new-thread__hero">
          <div className="new-thread__logo">
            <PiLogoMark />
          </div>
          <div className="new-thread__eyebrow">New project</div>
          <h1 className="new-thread__title">Start something new</h1>
        </div>

        <div className="new-project__fields">
          <label className="settings-field">
            <span>Location</span>
            <span className="new-project__location">
              <input
                className="settings-text-input"
                aria-label="Location"
                value={baseFolder}
                readOnly
              />
              <button className="button button--ghost" type="button" onClick={changeLocation}>
                Change...
              </button>
            </span>
          </label>

          <label className="settings-field">
            <span>Name</span>
            <input
              className="settings-text-input"
              aria-label="Name"
              value={name}
              autoFocus
              onChange={(event) => setName(event.target.value)}
            />
            {name.trim() && target ? (
              <span className="new-project__target" data-testid="new-project-target">
                Creates {target.path}
              </span>
            ) : null}
          </label>
          {target?.blocked ? (
            <div className="new-project__error" role="alert">
              {target.path} already exists and is not empty.
            </div>
          ) : null}

          <label className="settings-field">
            <span>What do you want to build?</span>
            <textarea
              className="settings-text-input new-project__description"
              aria-label="What do you want to build?"
              rows={4}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>

          {snapshot.lastError ? (
            <div className="new-project__error">{snapshot.lastError}</div>
          ) : null}

          <div className="new-project__actions">
            <button className="button button--primary" type="submit" disabled={!canCreate}>
              Create project
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
