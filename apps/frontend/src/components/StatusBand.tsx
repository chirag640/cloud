import type { ReactElement } from "react";

export function StatusBand({
  title,
  value,
}: {
  title: string;
  value: string;
}): ReactElement {
  return (
    <div className="surface status-band">
      <span>{title}</span>
      <strong>{value}</strong>
    </div>
  );
}
