export interface DesktopBridge {
  isDesktop: boolean;
  platform: string;
  version: string;
  openExternal: (url: string) => Promise<void>;
  openStorageFolder: () => Promise<void>;
  showNotification: (title: string, body: string) => Promise<void>;
  getServerStatus: () => Promise<{ running: boolean; url: string }>;
}

declare global {
  interface Window {
    homevaultDesktop?: DesktopBridge;
  }
}

export const isDesktopApp =
  typeof window !== "undefined" && Boolean(window.homevaultDesktop?.isDesktop);

export const desktopBridge: DesktopBridge | null =
  typeof window !== "undefined" && window.homevaultDesktop
    ? window.homevaultDesktop
    : null;

export async function openDesktopStorageFolder(): Promise<void> {
  if (desktopBridge?.openStorageFolder) {
    await desktopBridge.openStorageFolder();
  }
}

export async function openExternalUrl(url: string): Promise<void> {
  if (desktopBridge?.openExternal) {
    await desktopBridge.openExternal(url);
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

export async function notifyDesktop(
  title: string,
  body: string,
): Promise<void> {
  if (desktopBridge?.showNotification) {
    await desktopBridge.showNotification(title, body);
  } else if (
    typeof window !== "undefined" &&
    "Notification" in window &&
    Notification.permission === "granted"
  ) {
    new Notification(title, { body });
  }
}
