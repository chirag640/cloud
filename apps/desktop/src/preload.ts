import { contextBridge, ipcRenderer } from "electron";

export interface DesktopBridge {
  isDesktop: boolean;
  platform: string;
  version: string;
  openExternal: (url: string) => Promise<void>;
  openStorageFolder: () => Promise<void>;
  showNotification: (title: string, body: string) => Promise<void>;
  getServerStatus: () => Promise<{ running: boolean; url: string }>;
}

const desktopBridge: DesktopBridge = {
  isDesktop: true,
  platform: process.platform,
  version: "0.1.0",
  openExternal: (url: string) => ipcRenderer.invoke("desktop:open-external", url),
  openStorageFolder: () => ipcRenderer.invoke("desktop:open-storage-folder"),
  showNotification: (title: string, body: string) =>
    ipcRenderer.invoke("desktop:show-notification", { title, body }),
  getServerStatus: () => ipcRenderer.invoke("desktop:get-server-status"),
};

contextBridge.exposeInMainWorld("homevaultDesktop", desktopBridge);
