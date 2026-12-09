import { ipcMain } from "electron";
import { getActiveLagProbe } from "./lag-probe-active";
import { wrapIpcRegistrar } from "./lag-probe-core";

/** Times every IPC handler registered afterwards as `ipc:<channel>`; registers no channel itself. */
export function installLagProbeIpc(): void {
  const probe = getActiveLagProbe();
  if (probe) wrapIpcRegistrar(ipcMain, probe);
}
