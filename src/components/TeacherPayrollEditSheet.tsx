import { useState } from 'react';
import { bffApi } from '../lib/apiClient';
import { formatMoneyInput, formatVnd, parseMoneyInput } from '../lib/tuition';
import type {
  FinanceMolyTeacherSessionDto,
  TeacherCostWorkspaceDto,
  UpdateTeacherSessionSalaryRequest,
} from '../types/api';

interface TeacherPayrollEditSheetProps {
  teacher: TeacherCostWorkspaceDto;
  sessions: FinanceMolyTeacherSessionDto[];
  online: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}

interface SessionDraft {
  isPayable: boolean;
  customAmountText: string;
  note: string;
  dirty: boolean;
}

export function TeacherPayrollEditSheet({
  teacher,
  sessions,
  online,
  onClose,
  onSaved,
}: TeacherPayrollEditSheetProps) {
  const [hourlyRate, setHourlyRate] = useState<number>(teacher.hourlyRate ?? 0);
  const [salaryVisible, setSalaryVisible] = useState<boolean>(
    teacher.salaryVisibleToTeacher !== false,
  );
  const [bonusAmount, setBonusAmount] = useState<number>(teacher.bonusAmount ?? 0);
  const [deductionAmount, setDeductionAmount] = useState<number>(teacher.deductionAmount ?? 0);
  const [settlementNotes, setSettlementNotes] = useState<string>(teacher.settlementNotes ?? '');

  const [drafts, setDrafts] = useState<Record<string, SessionDraft>>(() => {
    const map: Record<string, SessionDraft> = {};
    for (const s of sessions) {
      map[s.snapshotId] = {
        isPayable: s.isPayable !== false,
        customAmountText: s.customAmount != null ? String(s.customAmount) : '',
        note: s.sessionOverrideNote ?? '',
        dirty: false,
      };
    }
    return map;
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateDraft = (snapshotId: string, patch: Partial<SessionDraft>) => {
    setDrafts((prev) => {
      const current = prev[snapshotId] ?? {
        isPayable: true,
        customAmountText: '',
        note: '',
        dirty: false,
      };
      return {
        ...prev,
        [snapshotId]: { ...current, ...patch, dirty: true },
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!online) {
      setError('Đang ngoại tuyến — không thể cập nhật bảng lương giáo viên.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const sessionOverrides: UpdateTeacherSessionSalaryRequest[] = [];
      for (const s of sessions) {
        const d = drafts[s.snapshotId];
        if (!d?.dirty) continue;
        const trimmedAmount = d.customAmountText.trim();
        const parsedCustom = trimmedAmount !== '' ? Number(trimmedAmount) : null;
        if (parsedCustom !== null && (!Number.isFinite(parsedCustom) || parsedCustom < 0)) {
          setError(`Số tiền tùy chỉnh buổi "${s.sessionTitle || s.classTitle}" không hợp lệ.`);
          setSubmitting(false);
          return;
        }
        sessionOverrides.push({
          snapshotId: s.snapshotId,
          sessionLmsId: s.sessionLmsId,
          isPayable: d.isPayable,
          customAmount: parsedCustom,
          note: d.note.trim() || null,
        });
      }

      const result = await bffApi.updateTeacherPayrollFull(teacher.employeeId, {
        teacherHourlyRate: hourlyRate > 0 ? hourlyRate : null,
        salaryVisibleToTeacher: salaryVisible,
        bonusAmount,
        deductionAmount,
        settlementNotes: settlementNotes.trim() || null,
        sessionOverrides: sessionOverrides.length > 0 ? sessionOverrides : null,
      });

      const syncMsg = result.lmsSyncWarning
        ? ` (Cảnh báo đồng bộ LMS: ${result.lmsSyncWarning})`
        : result.syncedToLms
          ? ' và đã đồng bộ lên CSCA Course LMS.'
          : '.';
      onSaved(`Đã lưu bảng lương ${teacher.teacherName}${syncMsg}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật bảng lương giáo viên.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Chỉnh bảng lương ${teacher.teacherName}`}
    >
      <div className="sheet" style={{ maxHeight: '90dvh', overflowY: 'auto' }}>
        <div className="sheet__handle" aria-hidden="true" />
        <div className="header-row">
          <div>
            <div className="eyebrow">CHỈNH LƯƠNG GIÁO VIÊN · v2.7.3</div>
            <h2 className="sheet__title" style={{ margin: '2px 0 0' }}>
              {teacher.teacherName}
            </h2>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose} disabled={submitting}>
            Đóng
          </button>
        </div>

        {error && (
          <div className="alert alert--danger" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label className="field">
            <span className="field__label">Đơn giá mặc định / giờ (VNĐ)</span>
            <input
              className="field__input"
              inputMode="numeric"
              value={formatMoneyInput(hourlyRate)}
              onChange={(e) => setHourlyRate(parseMoneyInput(e.target.value))}
            />
          </label>

          <div className="row-2">
            <label className="field">
              <span className="field__label">Thưởng thêm (VNĐ)</span>
              <input
                className="field__input"
                inputMode="numeric"
                value={formatMoneyInput(bonusAmount)}
                onChange={(e) => setBonusAmount(parseMoneyInput(e.target.value))}
              />
            </label>
            <label className="field">
              <span className="field__label">Khấu trừ (VNĐ)</span>
              <input
                className="field__input"
                inputMode="numeric"
                value={formatMoneyInput(deductionAmount)}
                onChange={(e) => setDeductionAmount(parseMoneyInput(e.target.value))}
              />
            </label>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
            <input
              type="checkbox"
              checked={salaryVisible}
              onChange={(e) => setSalaryVisible(e.target.checked)}
            />
            <span>Cho phép giáo viên xem bảng lương trên CSCA Course LMS</span>
          </label>

          <label className="field">
            <span className="field__label">Ghi chú đối soát / thanh toán</span>
            <input
              className="field__input"
              value={settlementNotes}
              onChange={(e) => setSettlementNotes(e.target.value)}
              placeholder="Ghi chú hiển thị khi đối soát..."
            />
          </label>

          {sessions.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                Điều chỉnh từng buổi dạy ({sessions.length} buổi)
              </div>
              {sessions.slice(0, 20).map((s) => {
                const d = drafts[s.snapshotId] ?? {
                  isPayable: s.isPayable !== false,
                  customAmountText: s.customAmount != null ? String(s.customAmount) : '',
                  note: s.sessionOverrideNote ?? '',
                  dirty: false,
                };
                return (
                  <div
                    key={s.snapshotId}
                    className="kv-card"
                    style={{ opacity: d.isPayable ? 1 : 0.65, gap: 6 }}
                  >
                    <div className="header-row">
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>
                          {s.classTitle}
                          {s.sessionTitle ? ` · ${s.sessionTitle}` : ''}
                        </div>
                        <div className="card__hint" style={{ marginTop: 1 }}>
                          {s.startTime.slice(0, 10)} · {s.durationHours}h · Hệ thống:{' '}
                          {formatVnd(s.accruedAmount)}
                        </div>
                      </div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5 }}>
                        <input
                          type="checkbox"
                          checked={d.isPayable}
                          onChange={(e) => updateDraft(s.snapshotId, { isPayable: e.target.checked })}
                        />
                        <span>Tính công</span>
                      </label>
                    </div>
                    <div className="row-2">
                      <input
                        className="field__input"
                        style={{ minHeight: 38, fontSize: 14 }}
                        type="number"
                        min={0}
                        step={1000}
                        placeholder="Tiền buổi tùy chỉnh"
                        value={d.customAmountText}
                        onChange={(e) =>
                          updateDraft(s.snapshotId, { customAmountText: e.target.value })
                        }
                      />
                      <input
                        className="field__input"
                        style={{ minHeight: 38, fontSize: 14 }}
                        placeholder="Ghi chú buổi"
                        value={d.note}
                        onChange={(e) => updateDraft(s.snapshotId, { note: e.target.value })}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <button type="submit" className="btn btn--primary btn--full" disabled={submitting}>
            {submitting ? 'Đang lưu & đồng bộ LMS...' : 'Lưu bảng lương & đồng bộ LMS'}
          </button>
        </form>
      </div>
    </div>
  );
}
