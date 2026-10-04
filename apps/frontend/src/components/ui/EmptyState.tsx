import type { ReactElement, ReactNode } from "react";

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?:
    | {
        label: string;
        onClick: () => void;
        icon?: ReactNode;
      }
    | undefined;
  secondaryAction?:
    | {
        label: string;
        onClick: () => void;
      }
    | undefined;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  secondaryAction,
}: EmptyStateProps): ReactElement {
  return (
    <div className="empty-state-card" role="region" aria-label={title}>
      <div className="empty-state-icon-wrapper" aria-hidden="true">
        {icon}
      </div>
      <h3 className="empty-state-title">{title}</h3>
      <p className="empty-state-desc">{description}</p>
      {action || secondaryAction ? (
        <div className="empty-state-actions">
          {action ? (
            <button
              className="primary-button empty-action-btn"
              onClick={action.onClick}
              type="button"
            >
              {action.icon ? (
                <span className="btn-icon" aria-hidden="true">
                  {action.icon}
                </span>
              ) : null}
              <span>{action.label}</span>
            </button>
          ) : null}
          {secondaryAction ? (
            <button
              className="secondary-button"
              onClick={secondaryAction.onClick}
              type="button"
            >
              <span>{secondaryAction.label}</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
