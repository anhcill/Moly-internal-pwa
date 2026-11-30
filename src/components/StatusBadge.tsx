import { getPaymentStatusMeta } from '../lib/tuition';
import type { PaymentStatusValue } from '../types/api';

export function StatusBadge({
  status,
  isTrial,
}: {
  status: PaymentStatusValue;
  isTrial?: boolean;
}) {
  if (isTrial) {
    return <span className="pill pill--soft">Học thử</span>;
  }
  const meta = getPaymentStatusMeta(status);
  return <span className={`pill pill--${meta.tone}`}>{meta.shortLabel}</span>;
}
