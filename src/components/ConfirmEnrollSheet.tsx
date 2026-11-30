import { formatVnd, getPaymentStatusMeta } from '../lib/tuition';
import type { CscaClassDto, PaymentStatusValue } from '../types/api';

export interface ConfirmEnrollSummary {
  isEditing: boolean;
  studentCodeDisplay: string;
  studentName: string;
  age?: number | null;
  hometown?: string | null;
  phoneNumber?: string | null;
  email?: string | null;
  selectedClass: CscaClassDto;
  baseFee: number;
  discountAmount: number;
  discountNote?: string | null;
  payableAmount: number;
  paidAmount: number;
  debtAmount: number;
  paymentStatus: PaymentStatusValue;
  debtDueDate?: string | null;
  notes?: string | null;
}

interface Props {
  summary: ConfirmEnrollSummary;
  isSubmitting: boolean;
  errorMessage?: string | null;
  isTimeoutError?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  onInspectList?: () => void;
}

export function ConfirmEnrollSheet({
  summary,
  isSubmitting,
  errorMessage,
  isTimeoutError,
  onCancel,
  onConfirm,
  onInspectList,
}: Props) {
  const statusMeta = getPaymentStatusMeta(summary.paymentStatus);
  const contactParts = [summary.phoneNumber, summary.hometown, summary.email].filter(Boolean);

  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-sheet-title">
      <div className="sheet">
        <div className="sheet__handle" aria-hidden="true" />
        <div>
          <h2 id="confirm-sheet-title" className="page-title" style={{ fontSize: 20 }}>
            {summary.isEditing ? 'Xác nhận cập nhật' : 'Xác nhận ghi danh'}
          </h2>
          <p className="page-subtitle">Kiểm tra nhanh hồ sơ và số tiền trước khi gửi API.</p>
        </div>

        <div className="kv-card">
          <div className="kv-row">
            <span className="kv-row__label">Học viên</span>
            <span className="kv-row__value">
              {summary.studentName}
              {summary.age ? ` · ${summary.age} tuổi` : ''}
            </span>
          </div>
          <div className="kv-row">
            <span className="kv-row__label">Mã học viên</span>
            <span className="kv-row__value">{summary.studentCodeDisplay}</span>
          </div>
          {contactParts.length > 0 && (
            <div className="kv-row">
              <span className="kv-row__label">Liên hệ</span>
              <span className="kv-row__value">{contactParts.join(' · ')}</span>
            </div>
          )}
          <div className="kv-row">
            <span className="kv-row__label">Lớp học</span>
            <span className="kv-row__value">
              {summary.selectedClass.code}
              {summary.selectedClass.batch ? ` (${summary.selectedClass.batch})` : ''}
            </span>
          </div>
          <div className="kv-row">
            <span className="kv-row__label">Học phí gốc</span>
            <span className="kv-row__value">
              {summary.selectedClass.isTrial ? '0 ₫ (Học thử)' : formatVnd(summary.baseFee)}
            </span>
          </div>
          {summary.discountAmount > 0 && (
            <div className="kv-row">
              <span className="kv-row__label">Giảm giá</span>
              <span className="kv-row__value">
                -{formatVnd(summary.discountAmount)}
                {summary.discountNote ? ` (${summary.discountNote})` : ''}
              </span>
            </div>
          )}
          <div className="kv-row">
            <span className="kv-row__label">Phải thu</span>
            <span className="kv-row__value">{formatVnd(summary.payableAmount)}</span>
          </div>
          <div className="kv-row">
            <span className="kv-row__label">Đã đóng</span>
            <span className="kv-row__value" style={{ color: 'var(--moly-success)' }}>
              {formatVnd(summary.paidAmount)}
            </span>
          </div>
          <div className="kv-row">
            <span className="kv-row__label">
              Còn nợ{summary.debtDueDate ? ` (Hẹn ${summary.debtDueDate})` : ''}
            </span>
            <span
              className="kv-row__value"
              style={{ color: summary.debtAmount > 0 ? 'var(--moly-warning)' : 'var(--moly-success)' }}
            >
              {formatVnd(summary.debtAmount)}
            </span>
          </div>
          <div className="kv-row">
            <span className="kv-row__label">Trạng thái</span>
            <span className="kv-row__value">{statusMeta.label}</span>
          </div>
          {summary.notes && (
            <div className="kv-row">
              <span className="kv-row__label">Ghi chú</span>
              <span className="kv-row__value">{summary.notes}</span>
            </div>
          )}
        </div>

        <div className="alert alert--info">
          {summary.isEditing
            ? 'Nếu học viên đã có sổ công nợ, API chỉ cho sửa hồ sơ/giảm giá — thu thêm hoặc hoàn tiền thực hiện qua phiếu tài chính.'
            : 'Khoản thu ban đầu ghi trực tiếp trên ghi danh CSCA & tự đồng bộ công nợ/LMS. Nút sẽ khóa trong lúc gửi để tránh trùng.'}
        </div>

        {errorMessage && (
          <div className="alert alert--danger" role="alert">
            <span>{errorMessage}</span>
            {isTimeoutError && onInspectList && (
              <button type="button" className="btn btn--neutral btn--sm" onClick={onInspectList}>
                Kiểm tra danh sách trước khi gửi lại
              </button>
            )}
          </div>
        )}

        <div className="sheet-actions">
          <button
            type="button"
            className="btn btn--neutral"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Sửa lại
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={onConfirm}
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Đang lưu...' : 'Xác nhận lưu'}
          </button>
        </div>
      </div>
    </div>
  );
}
