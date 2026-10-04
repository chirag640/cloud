import type { ReactElement } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  details?: string;
}

export function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
  details,
}: ErrorStateProps): ReactElement {
  return (
    <div className="error-state-card" role="alert">
      <div className="error-state-icon">
        <AlertCircle size={28} />
      </div>
      <h3 className="error-state-title">{title}</h3>
      <p className="error-state-desc">{message}</p>
      {details ? (
        <details className="error-state-details">
          <summary>Technical Details</summary>
          <pre>{details}</pre>
        </details>
      ) : null}
      {onRetry ? (
        <button
          className="secondary-button error-retry-btn"
          onClick={onRetry}
          type="button"
        >
          <RefreshCw size={16} />
          <span>Try Again</span>
        </button>
      ) : null}
    </div>
  );
}
