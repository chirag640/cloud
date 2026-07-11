export interface ApiEnvelope<T> {
  ok: boolean;
  data: T;
  requestId: string;
}

export interface ApiErrorEnvelope {
  ok: false;
  error: {
    code: string;
    message: string;
    details: Record<string, unknown>;
  };
  requestId: string;
}

export interface User {
  id: string;
  username: string;
  role: string;
  requireNewDeviceApproval: boolean;
}

export interface Session {
  id: string;
  deviceName: string | null;
  approvalStatus: string;
  lastSeenAt: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface FolderItem {
  id: string;
  name: string;
  logicalPath: string;
  size: string;
  parentId: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FileItem {
  id: string;
  originalName: string;
  logicalPath: string;
  mimeType: string;
  extension: string | null;
  size: string;
  sha256: string;
  parentId: string | null;
  deletedAt: string | null;
  thumbnailStatus: string;
  createdAt: string;
  updatedAt: string;
}

export interface Breadcrumb {
  id: string | null;
  name: string;
}

export interface DirectoryContents {
  breadcrumbs?: Breadcrumb[];
  folders: FolderItem[];
  files: FileItem[];
}

export interface UploadResult {
  uploadId: string;
  file: FileItem | null;
  duplicateMatches: Array<{
    id: string;
    originalName: string;
    logicalPath: string;
    size: string;
  }>;
  cancelled: boolean;
}

export interface SystemHealth {
  status: string;
  storage: { ok: boolean; missing: string[] };
  database: { ok: boolean };
  remoteAccess: { backendBindAddress: string; publicExposureAllowed: boolean };
  runtime: {
    startedAt: string;
    uptimeSeconds: number;
    lastClockGapAt: string | null;
    lastClockGapMs: number | null;
  };
}

export interface NetworkInfo {
  hostname: string;
  port: number;
  addresses: Array<{
    interfaceName: string;
    address: string;
    family: "IPv4";
    internal: boolean;
  }>;
}

export interface RemoteAccessStatus {
  checkedAt: string;
  tailscaleInstalled: boolean;
  tailnetConnected: boolean | null;
  serveEnabled: boolean | null;
  privateHttpsUrl: string | null;
  funnelEnabled: false;
  notes: string[];
}

export interface DashboardSummary {
  storage: {
    totalBytes: string | null;
    freeBytes: string | null;
    usedBytes: string;
    activeBytes: string;
    recycleBinBytes: string;
  };
  counts: {
    files: number;
    folders: number;
    photos: number;
    videos: number;
    documents: number;
  };
  recentUploads: Array<{
    id: string;
    originalName: string;
    status: string;
    bytesReceived: string;
    startedAt: string;
    completedAt: string | null;
  }>;
  recentActivity: Array<{
    id: string;
    action: string;
    entityType: string | null;
    entityId: string | null;
    outcome: string;
    createdAt: string;
  }>;
  backup: {
    latest: {
      id: string;
      destinationPath: string;
      backupPath: string;
      status: string;
      startedAt: string;
      completedAt: string | null;
      verifiedAt: string | null;
    } | null;
  };
}

export interface UploadProgress {
  filename: string;
  loaded: number;
  total: number;
  status: "uploading" | "done" | "failed" | "cancelled";
}

export interface UploadTask {
  promise: Promise<{ uploads: UploadResult[] }>;
  abort: () => void;
}

export class ApiClient {
  private csrfToken: string | null = null;

  public async csrf(): Promise<string> {
    const response = await this.get<{ csrfToken: string }>("/api/v1/auth/csrf");
    this.csrfToken = response.csrfToken;
    return response.csrfToken;
  }

  public async get<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: "GET" });
  }

  public async post<T>(path: string, body?: unknown): Promise<T> {
    return body === undefined
      ? this.request<T>(path, { method: "POST" })
      : this.request<T>(path, { method: "POST", body: JSON.stringify(body) });
  }

  public async patch<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>(path, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  }

  public async delete<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: "DELETE" });
  }

  public async upload(
    files: FileList | File[],
    parentId: string | null,
    duplicateAction: "keep" | "cancel",
    onProgress: (progress: UploadProgress) => void,
  ): Promise<UploadTask> {
    await this.ensureCsrf();
    const form = new FormData();
    const fileArray = Array.from(files);
    for (const file of fileArray) {
      form.append("files", file);
    }

    const xhr = new XMLHttpRequest();
    const path = `/api/v1/uploads?duplicateAction=${duplicateAction}${parentId ? `&parentId=${encodeURIComponent(parentId)}` : ""}`;
    const promise = new Promise<{ uploads: UploadResult[] }>(
      (resolve, reject) => {
        xhr.open("POST", path);
        xhr.withCredentials = true;
        xhr.setRequestHeader("x-csrf-token", this.csrfToken ?? "");
        xhr.upload.onprogress = (event: ProgressEvent) => {
          for (const file of fileArray) {
            onProgress({
              filename: file.name,
              loaded: event.loaded,
              total: event.total,
              status: "uploading",
            });
          }
        };
        xhr.onload = () => {
          const parsed = parseJson(xhr.responseText);
          if (
            xhr.status >= 200 &&
            xhr.status < 300 &&
            isEnvelope<{ uploads: UploadResult[] }>(parsed)
          ) {
            resolve(parsed.data);
            return;
          }

          reject(new Error(readErrorMessage(parsed)));
        };
        xhr.onerror = () => reject(new Error("Upload failed."));
        xhr.onabort = () => reject(new Error("Upload cancelled."));
        xhr.send(form);
      },
    );

    return { promise, abort: () => xhr.abort() };
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    await this.ensureCsrfForMethod(init.method ?? "GET");
    const response = await fetch(path, {
      ...init,
      credentials: "include",
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(!isSafeMethod(init.method ?? "GET")
          ? { "x-csrf-token": this.csrfToken ?? "" }
          : {}),
      },
    });
    const json = (await response.json()) as unknown;

    if (!response.ok || !isEnvelope<T>(json)) {
      throw new Error(readErrorMessage(json));
    }

    return json.data;
  }

  private async ensureCsrfForMethod(method: string): Promise<void> {
    if (!isSafeMethod(method)) {
      await this.ensureCsrf();
    }
  }

  private async ensureCsrf(): Promise<void> {
    if (this.csrfToken) {
      return;
    }

    const response = await fetch("/api/v1/auth/csrf", {
      credentials: "include",
    });
    const json = (await response.json()) as unknown;
    if (!isEnvelope<{ csrfToken: string }>(json)) {
      throw new Error("Could not create CSRF token.");
    }
    this.csrfToken = json.data.csrfToken;
  }
}

export const api = new ApiClient();

function isEnvelope<T>(value: unknown): value is ApiEnvelope<T> {
  return (
    typeof value === "object" &&
    value !== null &&
    "ok" in value &&
    "data" in value
  );
}

function readErrorMessage(value: unknown): string {
  if (typeof value === "object" && value !== null && "error" in value) {
    const error = (value as ApiErrorEnvelope).error;
    if (error?.message) {
      return error.message;
    }
  }

  return "Request failed.";
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

function isSafeMethod(method: string): boolean {
  return ["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase());
}
