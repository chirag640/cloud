import { useState } from "react";
import type { FormEvent, ReactElement, ReactNode } from "react";
import { Check, HardDrive, ShieldCheck } from "lucide-react";
import { api } from "../api";
import { readError } from "../fileUtils";

export function SetupScreen({
  onDone,
}: {
  onDone: () => Promise<void>;
}): ReactElement {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [requireApproval, setRequireApproval] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    try {
      const result = await api.post<{ recoveryCodes: string[] }>(
        "/api/v1/auth/setup",
        {
          username,
          password,
          generateRecoveryCodes: true,
          requireNewDeviceApproval: requireApproval,
        },
      );
      setRecoveryCodes(result.recoveryCodes);
      await onDone();
    } catch (err) {
      setError(readError(err));
    }
  };

  return (
    <AuthFrame title="HomeVault">
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        <label>
          Username
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
          />
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={requireApproval}
            onChange={(event) => setRequireApproval(event.target.checked)}
          />
          <span>Approve new device sessions</span>
        </label>
        {error ? <p className="form-error">{error}</p> : null}
        <button className="primary-button" type="submit">
          <Check size={18} />
          <span>Create admin</span>
        </button>
      </form>
      {recoveryCodes.length > 0 ? (
        <div className="recovery-list">
          {recoveryCodes.map((code) => (
            <code key={code}>{code}</code>
          ))}
        </div>
      ) : null}
    </AuthFrame>
  );
}

export function LoginScreen({
  onDone,
}: {
  onDone: () => Promise<void>;
}): ReactElement {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    try {
      await api.post("/api/v1/auth/login", { username, password });
      await onDone();
    } catch (err) {
      setError(readError(err));
    }
  };

  return (
    <AuthFrame title="HomeVault">
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        <label>
          Username
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
          />
        </label>
        {error ? <p className="form-error">{error}</p> : null}
        <button className="primary-button" type="submit">
          <ShieldCheck size={18} />
          <span>Log in</span>
        </button>
      </form>
    </AuthFrame>
  );
}

export function LoadingScreen({ message }: { message: string }): ReactElement {
  return (
    <main className="auth-screen">
      <div className="loading-mark">
        <HardDrive size={28} />
        <span>{message}</span>
      </div>
    </main>
  );
}

function AuthFrame({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}): ReactElement {
  return (
    <main className="auth-screen">
      <section className="auth-panel">
        <div className="brand auth-brand">
          <HardDrive size={28} />
          <h1>{title}</h1>
        </div>
        {children}
      </section>
    </main>
  );
}
