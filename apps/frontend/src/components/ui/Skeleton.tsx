import type { ReactElement } from "react";

export function Skeleton({
  width,
  height,
  borderRadius,
  className = "",
  style,
}: {
  width?: string | number;
  height?: string | number;
  borderRadius?: string | number;
  className?: string;
  style?: React.CSSProperties;
}): ReactElement {
  return (
    <div
      className={`skeleton-pulse ${className}`}
      style={{
        width: width ?? "100%",
        height: height ?? "1rem",
        borderRadius: borderRadius ?? "var(--radius-sm)",
        ...style,
      }}
      aria-hidden="true"
    />
  );
}

export function FileSkeletonRows({ count = 5 }: { count?: number }): ReactElement {
  return (
    <div className="skeleton-file-list" aria-label="Loading files…">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="skeleton-file-row">
          <Skeleton width="18px" height="18px" borderRadius="4px" />
          <Skeleton width="32px" height="32px" borderRadius="var(--radius-sm)" />
          <div className="skeleton-file-text">
            <Skeleton width={`${45 + ((i * 17) % 35)}%`} height="15px" />
            <Skeleton width="60px" height="11px" />
          </div>
          <div className="skeleton-file-actions">
            <Skeleton width="28px" height="28px" borderRadius="var(--radius-sm)" />
            <Skeleton width="28px" height="28px" borderRadius="var(--radius-sm)" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function GallerySkeletonGrid({ count = 12 }: { count?: number }): ReactElement {
  return (
    <div className="skeleton-gallery-grid" aria-label="Loading photos…">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="skeleton-gallery-card">
          <Skeleton width="100%" height="100%" borderRadius="var(--radius-md)" />
        </div>
      ))}
    </div>
  );
}

export function DashboardSkeleton(): ReactElement {
  return (
    <div className="dashboard-skeleton-wrap" aria-label="Loading dashboard…">
      {/* Storage Hero Skeleton */}
      <div className="skeleton-card skeleton-storage-hero">
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "1rem" }}>
          <Skeleton width="180px" height="22px" />
          <Skeleton width="90px" height="22px" />
        </div>
        <Skeleton width="100%" height="14px" borderRadius="999px" style={{ marginBottom: "1.25rem" }} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: "12px" }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} height="48px" borderRadius="var(--radius-sm)" />
          ))}
        </div>
      </div>

      {/* Quick Action Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "16px", margin: "1.5rem 0" }}>
        <Skeleton height="72px" borderRadius="var(--radius-md)" />
        <Skeleton height="72px" borderRadius="var(--radius-md)" />
        <Skeleton height="72px" borderRadius="var(--radius-md)" />
      </div>

      {/* Recents Skeleton */}
      <div className="skeleton-card">
        <Skeleton width="140px" height="20px" style={{ marginBottom: "1rem" }} />
        <FileSkeletonRows count={4} />
      </div>
    </div>
  );
}

export function StorageSkeleton(): ReactElement {
  return (
    <div className="storage-skeleton-wrap" aria-label="Loading storage insights…">
      <div className="skeleton-card">
        <Skeleton width="220px" height="24px" style={{ marginBottom: "1rem" }} />
        <Skeleton width="100%" height="20px" borderRadius="999px" style={{ marginBottom: "1.5rem" }} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "12px" }}>
          <Skeleton height="56px" borderRadius="var(--radius-sm)" />
          <Skeleton height="56px" borderRadius="var(--radius-sm)" />
          <Skeleton height="56px" borderRadius="var(--radius-sm)" />
        </div>
      </div>
      <div className="skeleton-card" style={{ marginTop: "1.5rem" }}>
        <Skeleton width="160px" height="20px" style={{ marginBottom: "1rem" }} />
        <FileSkeletonRows count={5} />
      </div>
    </div>
  );
}
