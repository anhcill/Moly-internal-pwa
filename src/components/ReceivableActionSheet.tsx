import { checkBeforeRetry, needsCheck } from '../lib/cashRetry';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { ApiClientError, bffApi } from '../lib/apiClient';
import {
  formatMoneyInput,
  formatVnd,
  generateCashIdempotencyKey,
  getTodayDateInputValue,
  parseMoneyInput,
  validateCashAction,
  type ReceivableFinancialState,
} from '../lib/tuition';
import type { CscaStudentDirectoryDto, StudentReceivableDto } from '../types/api';

export type ReceivableActionMode = 'receipt' | 'refund' | 'dueDate' | 'cancel' | 'remove';

interface Props {
  mode: ReceivableActionMode;
  student: CscaStudentDirectoryDto;
  finance: ReceivableFinancialState;
  online: boolean;
  onClose: () => void;
  onSwitchMode: (next: ReceivableActionMode) => void;
  onReceivableUpdated: (updated: StudentReceivableDto, message: string) => void;
  onStudentRemoved: () => void;
}

function toDateInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function ReceivableActionSheet({
  mode,
  student,
  finance,
  online,
  onClose,
  onSwitchMode,
  onReceivableUpdated,
  onStudentRemoved,
}: Props) {
  const [pendingCheck, setPendingCheck] = useState(false);
  const cache = useQueryClient();
  const today = useMemo(() => getTodayDateInputValue(), []);

  // Stable idempotency key per sheet open so timeout retries NEVER double-post money
  const [idempotencyKey] = useState(() =>
    mode === 'receipt' || mode === 'refund'
      ? generateCashIdempotencyKey(mode === 'receipt' ? 'rcpt' : 'rfnd', finance.receivableId)
      : '',
  );

  const [amount, setAmount] = useState<number>(() =>
    mode === 'receipt'
      ? finance.outstandingAmount
      : mode === 'refund'
        ? finance.netPaidAmount
        : 0,
  );
  const [txDate, setTxDate] = useState<string>(today);
  const [description, setDescription] = useState<string>('');
  const [dueDate, setDueDate] = useState<string>(() => toDateInput(finance.dueDate));
  const [confirmStep, setConfirmStep] = useState<boolean>(mode === 'cancel' || mode === 'remove');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const maxAmount = mode === 'receipt' ? finance.outstandingAmount : finance.netPaidAmount;

  const titleMap: Record<ReceivableActionMode, string> = {
    receipt: 'Thu thêm học phí',
    refund: 'Hoàn tiền học phí',
    dueDate: 'Hẹn ngày trả nợ',
    cancel: 'Hủy công nợ',
    remove: 'Xóa học viên khỏi lớp',
  };

  const handleProceedConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'receipt' || mode === 'refund') {
      const validationErr = validateCashAction({
        mode,
        amount,
        maxAmount,
        dateInput: txDate,
        todayInput: today,
      });
      if (validationErr) {
        setError(validationErr);
        return;
      }
      setConfirmStep(true);
      return;
    }

    // dueDate saves directly
    void handleExecute();
  };

  const handleExecute = async () => {
    if (submitting) return;
    if (!online) {
      setError('Đang ngoại tuyến — không gửi thao tác tài chính khi mất mạng.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      if (pendingCheck) {
        const result = await checkBeforeRetry(mode, idempotencyKey);
        if (result === 'recorded') {
          await cache.invalidateQueries();
          onClose();
          return;
        }
        setPendingCheck(false);
        setError('Chưa tìm thấy phiếu. Kiểm tra lại rồi xác nhận để gửi cùng mã.');
        return;
      }
      if (mode === 'receipt') {
        const updated = await bffApi.recordReceipt(finance.receivableId, {
          amount,
          receivedAt: txDate ? `${txDate}T00:00:00Z` : null,
          description: description.trim() || `Thu học phí ${student.studentName} (${student.classCode})`,
          idempotencyKey,
        });
        onReceivableUpdated(updated, `Đã ghi nhận phiếu thu ${formatVnd(amount)}.`);
        return;
      }

      if (mode === 'refund') {
        const updated = await bffApi.recordRefund(finance.receivableId, {
          amount,
          refundedAt: txDate ? `${txDate}T00:00:00Z` : null,
          description: description.trim() || `Hoàn học phí ${student.studentName} (${student.classCode})`,
          idempotencyKey,
        });
        onReceivableUpdated(updated, `Đã ghi nhận phiếu hoàn ${formatVnd(amount)}.`);
        return;
      }

      if (mode === 'dueDate') {
        const updated = await bffApi.updateReceivable(finance.receivableId, {
          dueDate: dueDate ? `${dueDate}T00:00:00Z` : null,
          cancelled: false,
        });
        onReceivableUpdated(
          updated,
          dueDate ? `Đã cập nhật hẹn trả nợ: ${dueDate}.` : 'Đã xóa ngày hẹn trả nợ.',
        );
        return;
      }

      if (mode === 'cancel') {
        const updated = await bffApi.updateReceivable(finance.receivableId, {
          dueDate: finance.dueDate,
          cancelled: true,
        });
        onReceivableUpdated(updated, 'Đã hủy công nợ và đồng bộ thu hồi quyền LMS.');
        return;
      }

      if (mode === 'remove') {
        await bffApi.removeStudent(student.classId, student.id);
        onStudentRemoved();
      }
    } catch (err) {
      if ((mode === 'receipt' || mode === 'refund') && (pendingCheck || needsCheck(err))) {
        setPendingCheck(true);
        setError('Chưa rõ kết quả. Kiểm tra phiếu trước khi gửi lại. Mã ' + idempotencyKey);
        return;
      }

      if (err instanceof ApiClientError) {
        setError(err.message);

      } else {
        setError('Thao tác không thành công. Vui lòng thử lại.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={titleMap[mode]}>
      <div className="sheet">
        <div className="sheet__handle" aria-hidden="true" />
        <div className="header-row">
          <div>
            <h2 className="page-title" style={{ fontSize: 19 }}>
              {titleMap[mode]}
            </h2>
            <p className="page-subtitle">
              {student.studentName} · {student.classCode}
            </p>
          </div>
          <button type="button" className="text-link-btn" onClick={onClose} disabled={submitting}>
            Đóng
          </button>
        </div>

        {error && (
          <div className="alert alert--danger" role="alert">
            <span>{error}</span>
          </div>
        )}

        {/* CANCEL BLOCKED WHEN NET PAID > 0 */}
        {mode === 'cancel' && finance.netPaidAmount > 0 ? (
          <>
            <div className="alert alert--warning">
              <strong>Không thể hủy công nợ khi còn tiền đã thu.</strong>
              <span>
                Học viên đang có số thu ròng là <strong>{formatVnd(finance.netPaidAmount)}</strong>.
                Theo nghiệp vụ InternalManagement, cần hoàn hết toàn bộ tiền đã thu rồi mới hủy công
                nợ.
              </span>
            </div>
            <div className="sheet-actions">
              <button type="button" className="btn btn--neutral" onClick={onClose}>
                Đóng
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => onSwitchMode('refund')}
              >
                Chuyển sang Hoàn tiền
              </button>
            </div>
          </>
        ) : mode === 'cancel' ? (
          <>
            <div className="kv-card">
              <div className="kv-row">
                <span className="kv-row__label">Học viên</span>
                <span className="kv-row__value">
                  {student.studentName} ({student.studentCode || '—'})
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Lớp</span>
                <span className="kv-row__value">{student.classCode}</span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Thu ròng hiện tại</span>
                <span className="kv-row__value">{formatVnd(finance.netPaidAmount)}</span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Công nợ sẽ hủy</span>
                <span className="kv-row__value">{formatVnd(finance.outstandingAmount)}</span>
              </div>
            </div>
            <div className="alert alert--warning">
              Hủy công nợ sẽ đổi trạng thái sang <strong>Đã hủy (Cancelled)</strong>, giữ lại lịch sử
              đối soát và tự động yêu cầu thu hồi quyền truy cập LMS.
            </div>
            <div className="sheet-actions">
              <button
                type="button"
                className="btn btn--neutral"
                onClick={onClose}
                disabled={submitting}
              >
                Quay lại
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={handleExecute}
                disabled={submitting || !online}
              >
                {submitting ? 'Đang hủy...' : 'Xác nhận hủy công nợ'}
              </button>
            </div>
          </>
        ) : mode === 'remove' ? (
          <>
            <div className="kv-card">
              <div className="kv-row">
                <span className="kv-row__label">Học viên</span>
                <span className="kv-row__value">
                  {student.studentName} ({student.studentCode || '—'})
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Lớp bị xóa khỏi</span>
                <span className="kv-row__value">
                  {student.classCode} · {student.className}
                </span>
              </div>
            </div>
            {finance.hasPersistedReceivable ? (
              <div className="alert alert--danger">
                Học viên này đã phát sinh sổ công nợ trong Tài chính nên API sẽ từ chối xóa khỏi lớp
                để bảo toàn lịch sử tiền. Hãy dùng chức năng <strong>Hoàn tiền / Hủy công nợ</strong>.
              </div>
            ) : (
              <div className="alert alert--warning">
                Xóa khỏi lớp khác với Hủy công nợ: thao tác này gỡ hẳn bản ghi ghi danh khỏi lớp
                (chỉ thành công nếu chưa có sổ công nợ và quyền LMS đã thu hồi).
              </div>
            )}
            <div className="sheet-actions">
              <button
                type="button"
                className="btn btn--neutral"
                onClick={onClose}
                disabled={submitting}
              >
                Quay lại
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={handleExecute}
                disabled={submitting || !online || finance.hasPersistedReceivable}
              >
                {submitting ? 'Đang xóa...' : 'Xác nhận xóa khỏi lớp'}
              </button>
            </div>
          </>
        ) : mode === 'dueDate' ? (
          <form onSubmit={handleProceedConfirm} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label className="field">
              <span className="field__label">Ngày hẹn trả nợ</span>
              <input
                className="field__input"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </label>
            <div className="sheet-actions">
              <button
                type="button"
                className="btn btn--neutral"
                disabled={submitting}
                onClick={() => setDueDate('')}
              >
                Xóa ngày hẹn
              </button>
              <button
                type="submit"
                className="btn btn--primary"
                disabled={submitting || !online}
              >
                {submitting ? 'Đang lưu...' : 'Lưu ngày hẹn'}
              </button>
            </div>
          </form>
        ) : confirmStep ? (
          /* STEP 2 CONFIRMATION FOR RECEIPT / REFUND */
          <>
            <div className="kv-card">
              <div className="kv-row">
                <span className="kv-row__label">Loại giao dịch</span>
                <span className="kv-row__value">
                  {mode === 'receipt' ? 'Phiếu thu bổ sung' : 'Phiếu hoàn học phí'}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Học viên</span>
                <span className="kv-row__value">
                  {student.studentName} · {student.classCode}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Số tiền</span>
                <span
                  className="kv-row__value"
                  style={{
                    color: mode === 'receipt' ? 'var(--moly-success)' : 'var(--moly-danger)',
                    fontSize: 16,
                  }}
                >
                  {formatVnd(amount)}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">
                  {mode === 'receipt' ? 'Ngày thực thu' : 'Ngày hoàn tiền'}
                </span>
                <span className="kv-row__value">{txDate}</span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Diễn giải</span>
                <span className="kv-row__value">
                  {description.trim() ||
                    (mode === 'receipt'
                      ? `Thu học phí ${student.studentName}`
                      : `Hoàn học phí ${student.studentName}`)}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Mã chống trùng</span>
                <span className="kv-row__value" style={{ fontSize: 11.5, fontFamily: 'monospace' }}>
                  {idempotencyKey}
                </span>
              </div>
            </div>

            <div className="sheet-actions">
              <button
                type="button"
                className="btn btn--neutral"
                disabled={submitting || pendingCheck}
                onClick={() => setConfirmStep(false)}
              >
                Sửa lại
              </button>
              <button
                type="button"
                className={`btn ${mode === 'receipt' ? 'btn--primary' : 'btn--danger'}`}
                disabled={submitting || !online}
                onClick={handleExecute}
              >
                {submitting
                  ? 'Đang ghi sổ...'
                  : pendingCheck ? 'Kiểm tra phiếu' : mode === 'receipt'
                    ? 'Xác nhận thu tiền'
                    : 'Xác nhận hoàn tiền'}
              </button>
            </div>
          </>
        ) : (
          /* STEP 1 INPUT FOR RECEIPT / REFUND */
          <form onSubmit={handleProceedConfirm} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="kv-card">
              <div className="kv-row">
                <span className="kv-row__label">
                  {mode === 'receipt' ? 'Công nợ còn lại tối đa' : 'Thu ròng có thể hoàn tối đa'}
                </span>
                <span className="kv-row__value">{formatVnd(maxAmount)}</span>
              </div>
            </div>

            <div className="row-2">
              <button
                type="button"
                className="chip chip--tile"
                onClick={() => setAmount(Math.round(maxAmount / 2))}
              >
                {mode === 'receipt' ? 'Thu 50% còn nợ' : 'Hoàn 50%'}
              </button>
              <button
                type="button"
                className="chip chip--tile chip--preset-active"
                onClick={() => setAmount(maxAmount)}
              >
                {mode === 'receipt' ? 'Thu đủ còn nợ' : 'Hoàn toàn bộ'}
              </button>
            </div>

            <label className="field">
              <span className="field__label">
                {mode === 'receipt' ? 'Số tiền thu (VNĐ) *' : 'Số tiền hoàn (VNĐ) *'}
              </span>
              <input
                className="field__input"
                inputMode="numeric"
                value={formatMoneyInput(amount)}
                onChange={(e) => setAmount(parseMoneyInput(e.target.value))}
                required
              />
            </label>

            <label className="field">
              <span className="field__label">
                {mode === 'receipt' ? 'Ngày thực thu *' : 'Ngày hoàn tiền *'}
              </span>
              <input
                className="field__input"
                type="date"
                max={today}
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                required
              />
            </label>

            <label className="field">
              <span className="field__label">Diễn giải / Lý do</span>
              <input
                className="field__input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  mode === 'receipt' ? 'Nhập ghi chú đợt thu' : 'Nhập lý do hoàn học phí'
                }
              />
            </label>

            <button type="submit" className="btn btn--primary btn--full" disabled={!online}>
              Tiếp tục xác nhận
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
