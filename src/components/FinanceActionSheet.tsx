import { checkBeforeRetry, needsCheck } from '../lib/cashRetry';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { ApiClientError, bffApi } from '../lib/apiClient';
import { buildVietQrImageUrl } from '../lib/cscaCatalog';
import {
  formatMoneyInput,
  formatVnd,
  getTodayDateInputValue,
  parseMoneyInput,
} from '../lib/tuition';
import type {
  BusinessUnitDto,
  CashAccountDto,
  FinanceCategoryDto,
  TeacherAdvanceDto,
  TeacherCostWorkspaceDto,
} from '../types/api';

export type FinanceActionMode =
  | 'transaction'
  | 'payTeacher'
  | 'advanceTeacher'
  | 'returnAdvance'
  | 'planned';

interface Props {
  mode: FinanceActionMode;
  online: boolean;
  categories: FinanceCategoryDto[];
  cashAccounts: CashAccountDto[];
  businessUnits: BusinessUnitDto[];
  teacher?: TeacherCostWorkspaceDto | null;
  advance?: TeacherAdvanceDto | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

function makeKey(prefix: string, seed: string): string {
  const short = seed.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10) || 'fin';
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${short}-${rand}`;
}

export function FinanceActionSheet({
  mode,
  online,
  categories,
  cashAccounts,
  businessUnits,
  teacher,
  advance,
  onClose,
  onSuccess,
}: Props) {
  const [pendingCheck, setPendingCheck] = useState(false);
  const cache = useQueryClient();
  const today = useMemo(() => getTodayDateInputValue(), []);
  const [idempotencyKey] = useState(() =>
    mode === 'transaction' ? crypto.randomUUID() : makeKey(
      mode === 'payTeacher'
        ? 'tpay'
        : mode === 'advanceTeacher'
          ? 'tadv'
          : mode === 'returnAdvance'
            ? 'tret'
            : 'plan',
      teacher?.employeeId ?? advance?.id ?? 'tx',
    ),
  );

  const [txType, setTxType] = useState<'Income' | 'Expense'>('Expense');
  const [amount, setAmount] = useState<number>(() => {
    if (mode === 'payTeacher' && teacher) return Math.max(0, teacher.unpaidEarned);
    if (mode === 'returnAdvance' && advance) return Math.max(0, advance.remainingAmount);
    return 0;
  });
  const [applyAdvance, setApplyAdvance] = useState<number>(() => {
    if (mode === 'payTeacher' && teacher) {
      return Math.min(Math.max(0, teacher.remainingAdvance), Math.max(0, teacher.unpaidEarned));
    }
    return 0;
  });
  const [dateInput, setDateInput] = useState<string>(today);
  const [categoryId, setCategoryId] = useState<string>('');
  const [cashAccountId, setCashAccountId] = useState<string>(cashAccounts[0]?.id ?? '');
  const [businessUnitId, setBusinessUnitId] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<'BankTransfer' | 'Cash'>('BankTransfer');
  const [transferReference, setTransferReference] = useState<string>(() =>
    mode === 'payTeacher'
      ? `MOLYPAY${Math.floor(100000 + Math.random() * 900000)}`
      : '',
  );
  const [sePayCheckBusy, setSePayCheckBusy] = useState(false);
  const [sePayMatchMessage, setSePayMatchMessage] = useState<string | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);

  const vietQrUrl = useMemo(() => {
    if (mode !== 'payTeacher' || paymentMethod !== 'BankTransfer' || !teacher || amount <= 0) {
      return null;
    }
    return buildVietQrImageUrl({
      bankName: teacher.bankName,
      accountNumber: teacher.bankAccountNumber,
      accountHolder: teacher.bankAccountHolder || teacher.teacherName,
      amount,
      addInfo: transferReference.trim() || `TRA LUONG ${teacher.teacherName}`,
    });
  }, [mode, paymentMethod, teacher, amount, transferReference]);

  const handleCheckSePayMatch = async () => {
    if (!transferReference.trim() || sePayCheckBusy) return;
    setSePayCheckBusy(true);
    setSePayMatchMessage(null);
    try {
      const res = await bffApi.checkSePayOutgoingMatch(transferReference.trim(), amount);
      if (!res) {
        setSePayMatchMessage('Chưa kết nối được API kiểm tra SePay.');
      } else if (res.matched && res.transaction) {
        setSePayMatchMessage(
          `✓ Đã khớp giao dịch SePay ${formatVnd(res.transaction.transferAmount)} (${res.transaction.gateway} · Ref ${res.transaction.referenceCode}).`,
        );
      } else {
        setSePayMatchMessage(
          res.webhookConfigured
            ? 'Chưa nhận được biến động chuyển tiền khớp mã này từ SePay.'
            : 'Webhook SePay chưa được cấu hình trên máy chủ.',
        );
      }
    } finally {
      setSePayCheckBusy(false);
    }
  };
  const [recurrence, setRecurrence] = useState<'None' | 'Monthly'>('None');
  const [confirmStep, setConfirmStep] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matchingCategories = useMemo(
    () => categories.filter((c) => c.isActive && c.transactionType === txType),
    [categories, txType],
  );

  const titleByMode: Record<FinanceActionMode, string> = {
    transaction: 'Ghi phiếu Thu / Chi',
    payTeacher: `Trả công · ${teacher?.teacherName ?? ''}`,
    advanceTeacher: `Tạm ứng · ${teacher?.teacherName ?? ''}`,
    returnAdvance: `Hoàn ứng · ${teacher?.teacherName ?? ''}`,
    planned: 'Thêm kế hoạch thu / chi',
  };

  const handleContinue = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'planned') {
      if (!title.trim()) {
        setError('Vui lòng nhập tiêu đề khoản dự kiến.');
        return;
      }
      if (amount <= 0) {
        setError('Số tiền dự kiến phải lớn hơn 0.');
        return;
      }
      setConfirmStep(true);
      return;
    }

    if (mode === 'payTeacher') {
      if (amount <= 0 && applyAdvance <= 0) {
        setError('Cần số tiền chuyển khoản hoặc số cấn trừ tạm ứng lớn hơn 0.');
        return;
      }
      if (teacher && applyAdvance > teacher.remainingAdvance) {
        setError(`Cấn trừ tạm ứng vượt số dư tạm ứng (${formatVnd(teacher.remainingAdvance)}).`);
        return;
      }
      setConfirmStep(true);
      return;
    }

    if (amount <= 0) {
      setError('Số tiền phải lớn hơn 0.');
      return;
    }
    if (mode === 'returnAdvance' && advance && amount > advance.remainingAmount) {
      setError(`Số hoàn ứng vượt số dư tạm ứng (${formatVnd(advance.remainingAmount)}).`);
      return;
    }
    if (mode === 'transaction' && !description.trim()) {
      setError('Vui lòng nhập diễn giải cho phiếu thu/chi.');
      return;
    }

    setConfirmStep(true);
  };

  const handleConfirm = async () => {
    if (submitting) return;
    if (!online) {
      setError('Đang ngoại tuyến — không gửi thao tác tài chính khi mất mạng.');
      return;
    }

    setSubmitting(true);
    setError(null);
    const isoDate = dateInput ? `${dateInput}T00:00:00Z` : null;

    try {
      if (pendingCheck) {
        const result = await checkBeforeRetry(mode, idempotencyKey);
        if (result === 'recorded') {
          await cache.invalidateQueries();
          onSuccess('Đã xác nhận phiếu trước. Không ghi thêm giao dịch.');
          return;
        }
        setPendingCheck(false);
        setError('Chưa tìm thấy phiếu. Kiểm tra lại rồi xác nhận để gửi cùng mã.');
        return;
      }
      if (mode === 'transaction') {
        await bffApi.createFinanceTransaction({
          clientTransactionId: idempotencyKey,
          transactionType: txType,
          amount,
          transactionDate: isoDate,
          categoryId: categoryId || null,
          businessUnitId: businessUnitId || null,
          cashAccountId: cashAccountId || null,
          description: description.trim(),
        });
        onSuccess(
          `Đã ghi phiếu ${txType === 'Income' ? 'Thu' : 'Chi'} ${formatVnd(amount)}.`,
        );
        return;
      }

      if (mode === 'payTeacher' && teacher) {
        const updatedTeacher = await bffApi.payTeacher({
          employeeId: teacher.employeeId,
          amount,
          applyAdvanceAmount: applyAdvance,
          paidAt: isoDate,
          description: description.trim() || `Thanh toán công giảng dạy ${teacher.teacherName}`,
          idempotencyKey,
          paymentMethod,
          transferReference: transferReference.trim() || null,
        });

        let proofSuffix = '';
        if (proofFile && updatedTeacher.latestPaymentId) {
          try {
            await bffApi.uploadTeacherPaymentProof(updatedTeacher.latestPaymentId, proofFile);
            proofSuffix = ' · Đã tải chứng từ chuyển khoản lên Cloudinary.';
          } catch (proofErr) {
            const msg = proofErr instanceof Error ? proofErr.message : 'Lỗi tải chứng từ';
            proofSuffix = ` · Lưu ý: chưa tải được bill (${msg}), có thể tải lại ở Lịch sử trả công.`;
          }
        }
        onSuccess(
          `Đã ghi nhận trả công ${teacher.teacherName} (${formatVnd(amount + applyAdvance)})${proofSuffix}`,
        );
        return;
      }

      if (mode === 'advanceTeacher' && teacher) {
        await bffApi.issueTeacherAdvance({
          employeeId: teacher.employeeId,
          amount,
          issuedAt: isoDate,
          description: description.trim() || `Tạm ứng giảng viên ${teacher.teacherName}`,
          idempotencyKey,
        });
        onSuccess(`Đã ghi nhận tạm ứng ${formatVnd(amount)} cho ${teacher.teacherName}.`);
        return;
      }

      if (mode === 'returnAdvance' && advance) {
        await bffApi.returnTeacherAdvance(advance.id, {
          amount,
          returnedAt: isoDate,
          description: description.trim() || `Hoàn ứng giảng viên ${teacher?.teacherName ?? ''}`,
          idempotencyKey,
        });
        onSuccess(`Đã ghi nhận hoàn ứng ${formatVnd(amount)}.`);
        return;
      }

      if (mode === 'planned') {
        await bffApi.createPlannedMovement({
          plannedDate: `${dateInput}T00:00:00Z`,
          transactionType: txType,
          amount,
          title: title.trim(),
          notes: description.trim() || null,
          recurrence,
          idempotencyKey,
        });
        onSuccess(`Đã thêm kế hoạch ${txType === 'Income' ? 'Thu' : 'Chi'} ${formatVnd(amount)}.`);
      }
    } catch (err) {
      if (pendingCheck || needsCheck(err)) {
        setPendingCheck(true);
        setError('Chưa rõ kết quả. Kiểm tra phiếu trước khi gửi lại. Mã ' + idempotencyKey);
        return;
      }

      setError(err instanceof ApiClientError ? err.message : 'Thao tác tài chính thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={titleByMode[mode]}>
      <div className="sheet">
        <div className="sheet__handle" aria-hidden="true" />
        <div className="header-row">
          <h2 className="page-title" style={{ fontSize: 19 }}>
            {titleByMode[mode]}
          </h2>
          <button type="button" className="text-link-btn" onClick={onClose} disabled={submitting}>
            Đóng
          </button>
        </div>

        {error && (
          <div className="alert alert--danger" role="alert">
            {error}
          </div>
        )}

        {confirmStep ? (
          <>
            <div className="kv-card">
              <div className="kv-row">
                <span className="kv-row__label">Thao tác</span>
                <span className="kv-row__value">{titleByMode[mode]}</span>
              </div>
              {(mode === 'transaction' || mode === 'planned') && (
                <div className="kv-row">
                  <span className="kv-row__label">Loại</span>
                  <span className="kv-row__value">{txType === 'Income' ? 'Thu' : 'Chi'}</span>
                </div>
              )}
              <div className="kv-row">
                <span className="kv-row__label">Số tiền</span>
                <span
                  className="kv-row__value"
                  style={{
                    fontSize: 16,
                    color:
                      txType === 'Income' || mode === 'returnAdvance'
                        ? 'var(--moly-success)'
                        : 'var(--moly-danger)',
                  }}
                >
                  {formatVnd(amount)}
                </span>
              </div>
              {mode === 'payTeacher' && applyAdvance > 0 && (
                <div className="kv-row">
                  <span className="kv-row__label">Cấn trừ tạm ứng</span>
                  <span className="kv-row__value">{formatVnd(applyAdvance)}</span>
                </div>
              )}
              <div className="kv-row">
                <span className="kv-row__label">Ngày ghi nhận</span>
                <span className="kv-row__value">{dateInput}</span>
              </div>
              {(title || description) && (
                <div className="kv-row">
                  <span className="kv-row__label">Nội dung</span>
                  <span className="kv-row__value">{title || description}</span>
                </div>
              )}
              {mode !== 'transaction' && (
                <div className="kv-row">
                  <span className="kv-row__label">Mã chống trùng</span>
                  <span className="kv-row__value" style={{ fontSize: 11.5, fontFamily: 'monospace' }}>
                    {idempotencyKey}
                  </span>
                </div>
              )}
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
                className="btn btn--primary"
                disabled={submitting || !online}
                onClick={handleConfirm}
              >
                {submitting ? 'Đang xử lý…' : pendingCheck ? 'Kiểm tra phiếu' : 'Xác nhận lưu'}
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={handleContinue} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            {(mode === 'transaction' || mode === 'planned') && (
              <div className="row-2">
                <button
                  type="button"
                  className={`chip chip--tile ${txType === 'Income' ? 'chip--active' : ''}`}
                  onClick={() => {
                    setTxType('Income');
                    setCategoryId('');
                  }}
                >
                  + Phiếu Thu
                </button>
                <button
                  type="button"
                  className={`chip chip--tile ${txType === 'Expense' ? 'chip--active' : ''}`}
                  onClick={() => {
                    setTxType('Expense');
                    setCategoryId('');
                  }}
                >
                  − Phiếu Chi
                </button>
              </div>
            )}

            {mode === 'planned' && (
              <label className="field">
                <span className="field__label">Tiêu đề khoản dự kiến *</span>
                <input
                  className="field__input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Nhập tiêu đề"
                  required
                />
              </label>
            )}

            {mode === 'payTeacher' && teacher && (
              <div className="kv-card">
                <div className="kv-row">
                  <span className="kv-row__label">Công chưa trả</span>
                  <span className="kv-row__value">{formatVnd(teacher.unpaidEarned)}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-row__label">Tạm ứng chưa cấn trừ</span>
                  <span className="kv-row__value">{formatVnd(teacher.remainingAdvance)}</span>
                </div>
              </div>
            )}

            <label className="field">
              <span className="field__label">
                {mode === 'payTeacher' ? 'Tiền chi thực tế (VNĐ)' : 'Số tiền (VNĐ) *'}
              </span>
              <input
                className="field__input"
                inputMode="numeric"
                value={formatMoneyInput(amount)}
                onChange={(e) => setAmount(parseMoneyInput(e.target.value))}
              />
            </label>

            {mode === 'payTeacher' && teacher && teacher.remainingAdvance > 0 && (
              <label className="field">
                <span className="field__label">Cấn trừ từ tạm ứng (VNĐ)</span>
                <input
                  className="field__input"
                  inputMode="numeric"
                  value={formatMoneyInput(applyAdvance)}
                  onChange={(e) => setApplyAdvance(parseMoneyInput(e.target.value))}
                />
              </label>
            )}

            {mode === 'payTeacher' && (
              <>
                <div className="row-2">
                  <label className="field">
                    <span className="field__label">Hình thức chi</span>
                    <select
                      className="field__select"
                      value={paymentMethod}
                      onChange={(e) =>
                        setPaymentMethod(e.target.value as 'BankTransfer' | 'Cash')
                      }
                    >
                      <option value="BankTransfer">Chuyển khoản</option>
                      <option value="Cash">Tiền mặt</option>
                    </select>
                  </label>
                  <label className="field">
                    <span className="field__label">Mã tham chiếu CK</span>
                    <input
                      className="field__input"
                      value={transferReference}
                      onChange={(e) => setTransferReference(e.target.value)}
                      placeholder="Mã GD ngân hàng"
                    />
                  </label>
                </div>

                {vietQrUrl && teacher && (
                  <div className="vietqr-box">
                    <div style={{ fontSize: 12.5, fontWeight: 700, textAlign: 'center' }}>
                      Quét VietQR chuyển khoản ({teacher.bankName} · {teacher.bankAccountNumber})
                    </div>
                    <img src={vietQrUrl} alt={`Mã VietQR chuyển khoản cho ${teacher.teacherName}`} />
                    <div style={{ fontSize: 11.5, color: '#526b7a', textAlign: 'center' }}>
                      Nội dung CK: <strong>{transferReference}</strong> · Số tiền:{' '}
                      <strong>{formatVnd(amount)}</strong>
                    </div>
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      disabled={!online || sePayCheckBusy}
                      onClick={handleCheckSePayMatch}
                    >
                      {sePayCheckBusy ? 'Đang đối soát SePay...' : 'Kiểm tra khớp SePay tự động'}
                    </button>
                    {sePayMatchMessage && (
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          textAlign: 'center',
                          color: sePayMatchMessage.startsWith('✓') ? '#13795b' : '#a65c11',
                        }}
                      >
                        {sePayMatchMessage}
                      </div>
                    )}
                  </div>
                )}

                <label className="field">
                  <span className="field__label">Ảnh / PDF bill chuyển khoản (tùy chọn, ≤ 15 MB)</span>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    className="field__input"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      if (f && f.size > 15 * 1024 * 1024) {
                        setError('Tệp chứng từ vượt quá 15 MB.');
                        e.target.value = '';
                        setProofFile(null);
                        return;
                      }
                      setError(null);
                      setProofFile(f);
                    }}
                  />
                </label>
              </>
            )}

            <div className="row-2">
              <label className="field">
                <span className="field__label">
                  {mode === 'planned' ? 'Ngày dự kiến *' : 'Ngày giao dịch *'}
                </span>
                <input
                  className="field__input"
                  type="date"
                  value={dateInput}
                  onChange={(e) => setDateInput(e.target.value)}
                  required
                />
              </label>

              {mode === 'planned' ? (
                <label className="field">
                  <span className="field__label">Lặp lại</span>
                  <select
                    className="field__select"
                    value={recurrence}
                    onChange={(e) => setRecurrence(e.target.value as 'None' | 'Monthly')}
                  >
                    <option value="None">Một lần</option>
                    <option value="Monthly">Hàng tháng</option>
                  </select>
                </label>
              ) : mode === 'transaction' ? (
                <label className="field">
                  <span className="field__label">Quỹ / Tài khoản</span>
                  <select
                    className="field__select"
                    value={cashAccountId}
                    onChange={(e) => setCashAccountId(e.target.value)}
                  >
                    <option value="">Mặc định</option>
                    {cashAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <div />
              )}
            </div>

            {mode === 'transaction' && (
              <div className="row-2">
                <label className="field">
                  <span className="field__label">Khoản mục</span>
                  <select
                    className="field__select"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                  >
                    <option value="">Chọn khoản mục</option>
                    {matchingCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="field__label">Đơn vị</span>
                  <select
                    className="field__select"
                    value={businessUnitId}
                    onChange={(e) => setBusinessUnitId(e.target.value)}
                  >
                    <option value="">Theo mặc định</option>
                    {businessUnits.map((bu) => (
                      <option key={bu.id} value={bu.id}>
                        {bu.code} · {bu.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            <label className="field">
              <span className="field__label">
                {mode === 'transaction' ? 'Diễn giải *' : 'Diễn giải / Ghi chú'}
              </span>
              <input
                className="field__input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Nhập nội dung giao dịch"
                required={mode === 'transaction'}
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
