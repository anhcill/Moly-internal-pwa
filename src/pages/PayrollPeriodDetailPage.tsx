import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useOnlineStatus } from '../components/OfflineBanner';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import {
  formatWorkTypeLabel,
  getPayrollStatusMeta,
  isPayrollPeriodEditable,
  PAYROLL_ADJUSTMENT_TYPES,
  PAYROLL_WORK_TYPE_OPTIONS,
} from '../lib/payroll';
import { formatVnd, getTodayDateInputValue } from '../lib/tuition';
import { PayrollStatus, PERMISSIONS, type PayslipDto } from '../types/api';

type PeriodSubTab = 'payslips' | 'work-entries' | 'adjustments';
type WorkflowAction = 'submit' | 'approve' | 'mark-paid' | 'publish' | 'cancel';

export default function PayrollPeriodDetailPage() {
  const navigate = useNavigate();
  const params = useParams<{ id: string }>();
  const periodId = params.id ?? '';
  const queryClient = useQueryClient();
  const online = useOnlineStatus();
  const { hasPermission } = useAuth();

  const canViewAll = hasPermission(PERMISSIONS.PayrollViewAll);
  const canCalculate = hasPermission(PERMISSIONS.PayrollCalculate);
  const canApprove = hasPermission(PERMISSIONS.PayrollApprove);
  const canPublish = hasPermission(PERMISSIONS.PayrollPublish);
  const canViewEmployees = hasPermission(PERMISSIONS.EmployeesView);

  const [tab, setTab] = useState<PeriodSubTab>('payslips');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);
  const [selectedPayslip, setSelectedPayslip] = useState<PayslipDto | null>(null);

  // Workflow confirm modal
  const [confirmAction, setConfirmAction] = useState<WorkflowAction | null>(null);
  const [actionComment, setActionComment] = useState('');

  // Add Work Entry sheet
  const [workSheetOpen, setWorkSheetOpen] = useState(false);
  const [workEmpId, setWorkEmpId] = useState('');
  const [workType, setWorkType] = useState('TEACHING_SESSION');
  const [workTitle, setWorkTitle] = useState('');
  const [workRef, setWorkRef] = useState('');
  const [workDate, setWorkDate] = useState(() => getTodayDateInputValue());
  const [workQty, setWorkQty] = useState('1');
  const [workRate, setWorkRate] = useState('');
  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null);

  // Add Adjustment sheet
  const [adjSheetOpen, setAdjSheetOpen] = useState(false);
  const [adjEmpId, setAdjEmpId] = useState('');
  const [adjType, setAdjType] = useState('BONUS');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');

  const detailQuery = useQuery({
    queryKey: ['payroll-period-detail', periodId],
    queryFn: () => bffApi.getPayrollPeriodById(periodId),
    enabled: Boolean(periodId && canViewAll),
    staleTime: 15_000,
  });

  const workEntriesQuery = useQuery({
    queryKey: ['payroll-work-entries', periodId],
    queryFn: () => bffApi.getPayrollWorkEntries(periodId),
    enabled: Boolean(periodId && canViewAll),
    staleTime: 15_000,
  });

  const employeesQuery = useQuery({
    queryKey: ['employees', 'WORKING', 'ALL'],
    queryFn: () => bffApi.getEmployees({ status: 'WORKING', pageSize: 200 }),
    enabled: Boolean(canCalculate && canViewEmployees && (workSheetOpen || adjSheetOpen)),
    staleTime: 30_000,
  });

  const detail = detailQuery.data;
  const workEntries = workEntriesQuery.data ?? [];
  const employees = employeesQuery.data?.items ?? [];

  const filteredPayslips = useMemo(() => {
    const list = detail?.payslips ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) =>
        p.employeeName.toLowerCase().includes(q) ||
        p.employeeCode.toLowerCase().includes(q) ||
        (p.departmentName || '').toLowerCase().includes(q),
    );
  }, [detail?.payslips, search]);

  const refreshPeriod = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['payroll-period-detail', periodId] }),
      queryClient.invalidateQueries({ queryKey: ['payroll-work-entries', periodId] }),
      queryClient.invalidateQueries({ queryKey: ['payroll-periods'] }),
      queryClient.invalidateQueries({ queryKey: ['my-payslips'] }),
    ]);
  };

  const handleCalculate = async () => {
    setBanner(null);
    setBusy(true);
    try {
      const res = await bffApi.calculatePayroll(periodId);
      await refreshPeriod();
      setBanner({
        type: 'success',
        text: `Đã tính lương cho ${res.totalEmployeesProcessed} nhân sự · Tổng thực chi ${formatVnd(res.totalNetAmount)}.`,
      });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Tính lương thất bại.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleWorkflowConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmAction) return;
    setBanner(null);
    setBusy(true);
    try {
      const note = actionComment.trim() || undefined;
      if (confirmAction === 'submit') {
        await bffApi.submitPayrollForReview(periodId, note);
        setBanner({ type: 'success', text: 'Đã gửi kỳ lương sang trạng thái Chờ duyệt.' });
      } else if (confirmAction === 'approve') {
        await bffApi.approvePayroll(periodId, note);
        setBanner({ type: 'success', text: 'Đã phê duyệt kỳ lương.' });
      } else if (confirmAction === 'mark-paid') {
        await bffApi.markPayrollPaid(periodId, note);
        setBanner({ type: 'success', text: 'Đã xác nhận chi trả tiền lương cho kỳ này.' });
      } else if (confirmAction === 'publish') {
        await bffApi.publishPayroll(periodId, note);
        setBanner({ type: 'success', text: 'Đã phát hành phiếu lương tới toàn bộ nhân sự.' });
      } else if (confirmAction === 'cancel') {
        await bffApi.cancelPayrollPeriod(periodId, note);
        setBanner({ type: 'success', text: 'Đã hủy kỳ lương nháp và lưu nhật ký kiểm toán.' });
      }
      setConfirmAction(null);
      setActionComment('');
      await refreshPeriod();
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Thao tác kỳ lương thất bại.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAddWorkEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const empId = workEmpId || employees[0]?.id || '';
    const qty = Number(workQty || '0');
    const rate = Number(workRate || '0');
    if (!empId || !workTitle.trim() || !workRef.trim() || qty <= 0 || rate <= 0) {
      setBanner({
        type: 'danger',
        text: 'Vui lòng điền đủ nhân sự, mã tham chiếu, tên đầu việc, số lượng > 0 và đơn giá > 0.',
      });
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      await bffApi.addPayrollWorkEntry(periodId, {
        employeeId: empId,
        workType,
        referenceCode: workRef.trim(),
        title: workTitle.trim(),
        workDate,
        quantity: qty,
        unitRate: rate,
      });
      setWorkSheetOpen(false);
      setWorkTitle('');
      setWorkRef('');
      setWorkRate('');
      await refreshPeriod();
      setBanner({ type: 'success', text: 'Đã cộng đầu việc vào kỳ lương.' });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể thêm đầu việc.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleVoidWorkEntry = async (entryId: string) => {
    setBusy(true);
    setBanner(null);
    try {
      await bffApi.voidPayrollWorkEntry(entryId);
      setConfirmVoidId(null);
      await refreshPeriod();
      setBanner({ type: 'success', text: 'Đã hủy đầu việc và cập nhật lại tiền công.' });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể hủy đầu việc.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAddAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    const empId = adjEmpId || employees[0]?.id || '';
    const amount = Number(adjAmount || '0');
    if (!empId || !adjReason.trim() || amount <= 0) {
      setBanner({ type: 'danger', text: 'Vui lòng chọn nhân sự, số tiền > 0 và lý do điều chỉnh.' });
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      await bffApi.addPayrollAdjustment(periodId, {
        employeeId: empId,
        type: adjType,
        amount,
        reason: adjReason.trim(),
      });
      setAdjSheetOpen(false);
      setAdjAmount('');
      setAdjReason('');
      await refreshPeriod();
      setBanner({ type: 'success', text: 'Đã thêm khoản điều chỉnh lương.' });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể thêm điều chỉnh lương.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAdjustment = async (id: string) => {
    setBusy(true);
    setBanner(null);
    try {
      await bffApi.deletePayrollAdjustment(id);
      await refreshPeriod();
      setBanner({ type: 'success', text: 'Đã xóa khoản điều chỉnh.' });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể xóa khoản điều chỉnh.',
      });
    } finally {
      setBusy(false);
    }
  };

  if (detailQuery.isLoading) {
    return (
      <>
        <header className="app-topbar">
          <div className="app-topbar__left">
            <button type="button" className="app-topbar__back" onClick={() => navigate('/payroll')}>
              ←
            </button>
            <h1 className="app-topbar__title">Chi tiết kỳ lương</h1>
          </div>
        </header>
        <main className="page-content">
          <div className="card empty-state">Đang tải kỳ lương...</div>
        </main>
      </>
    );
  }

  if (!detail) {
    return (
      <>
        <header className="app-topbar">
          <div className="app-topbar__left">
            <button type="button" className="app-topbar__back" onClick={() => navigate('/payroll')}>
              ←
            </button>
            <h1 className="app-topbar__title">Không tìm thấy kỳ lương</h1>
          </div>
        </header>
        <main className="page-content">
          <div className="card empty-state">Kỳ lương không tồn tại hoặc bạn không có quyền xem.</div>
        </main>
      </>
    );
  }

  const statusMeta = getPayrollStatusMeta(detail.status);
  const editable = isPayrollPeriodEditable(detail.status);

  const actionMeta: Record<WorkflowAction, { title: string; buttonLabel: string; danger?: boolean }> = {
    submit: { title: 'Gửi duyệt kỳ lương', buttonLabel: 'Xác nhận gửi duyệt' },
    approve: { title: 'Phê duyệt kỳ lương', buttonLabel: 'Xác nhận phê duyệt' },
    'mark-paid': { title: 'Xác nhận đã chi trả lương', buttonLabel: 'Xác nhận đã chi tiền' },
    publish: { title: 'Phát hành phiếu lương', buttonLabel: 'Xác nhận phát hành' },
    cancel: { title: 'Hủy kỳ lương nháp', buttonLabel: 'Xác nhận hủy kỳ', danger: true },
  };

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar__left">
          <button
            type="button"
            className="app-topbar__back"
            onClick={() => navigate('/payroll')}
            aria-label="Quay lại danh sách kỳ lương"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M15 6l-6 6 6 6"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <div className="app-topbar__title-wrap">
            <div className="eyebrow">
              {detail.startDate} → {detail.endDate}
            </div>
            <h1 className="app-topbar__title">{detail.name}</h1>
          </div>
        </div>
        <span className={`pill pill--${statusMeta.tone}`}>{statusMeta.label}</span>
      </header>

      <main className="page-content">
        {banner && (
          <div className={`alert alert--${banner.type}`} role="status">
            {banner.text}
          </div>
        )}

        {/* SUMMARY & WORKFLOW ACTIONS */}
        <section className="card" style={{ gap: 10 }}>
          <div className="kv-row">
            <span className="kv-row__label">Tổng lương Gross</span>
            <span className="kv-row__value">{formatVnd(detail.totalGrossAmount)}</span>
          </div>
          <div className="kv-row">
            <span className="kv-row__label">Tổng thực chi (Net)</span>
            <span className="kv-row__value" style={{ color: 'var(--moly-brand)', fontSize: 16 }}>
              {formatVnd(detail.totalNetAmount)}
            </span>
          </div>
          <div className="kv-row">
            <span className="kv-row__label">Số phiếu / Điều chỉnh</span>
            <span className="kv-row__value">
              {detail.payslips.length} phiếu · {detail.adjustments.length} điều chỉnh
            </span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
            {editable && canCalculate && (
              <button
                type="button"
                className="btn btn--primary btn--sm"
                style={{ flex: 1 }}
                disabled={!online || busy}
                onClick={handleCalculate}
              >
                {busy ? 'Đang tính...' : 'Tính lương'}
              </button>
            )}
            {detail.status === PayrollStatus.Calculated && canCalculate && (
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                style={{ flex: 1 }}
                disabled={!online || busy}
                onClick={() => setConfirmAction('submit')}
              >
                Gửi duyệt
              </button>
            )}
            {detail.status === PayrollStatus.Reviewing && canApprove && (
              <button
                type="button"
                className="btn btn--primary btn--sm"
                style={{ flex: 1 }}
                disabled={!online || busy}
                onClick={() => setConfirmAction('approve')}
              >
                Phê duyệt
              </button>
            )}
            {detail.status === PayrollStatus.Approved && canApprove && (
              <button
                type="button"
                className="btn btn--primary btn--sm"
                style={{ flex: 1 }}
                disabled={!online || busy}
                onClick={() => setConfirmAction('mark-paid')}
              >
                Xác nhận đã chi
              </button>
            )}
            {(detail.status === PayrollStatus.Paid || detail.status === PayrollStatus.Approved) &&
              canPublish && (
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  style={{ flex: 1 }}
                  disabled={!online || busy}
                  onClick={() => setConfirmAction('publish')}
                >
                  Phát hành phiếu
                </button>
              )}
            {detail.status === PayrollStatus.Draft && canCalculate && (
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                style={{ color: 'var(--moly-danger)' }}
                disabled={!online || busy}
                onClick={() => setConfirmAction('cancel')}
              >
                Hủy kỳ nháp
              </button>
            )}
          </div>
        </section>

        {/* SUB-TABS */}
        <div className="segmented-tabs" role="tablist" aria-label="Chi tiết kỳ lương">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'payslips'}
            className={`segmented-tabs__item ${tab === 'payslips' ? 'segmented-tabs__item--active' : ''}`}
            onClick={() => setTab('payslips')}
          >
            <span>Phiếu lương</span>
            <span className="segmented-tabs__count">{detail.payslips.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'work-entries'}
            className={`segmented-tabs__item ${tab === 'work-entries' ? 'segmented-tabs__item--active' : ''}`}
            onClick={() => setTab('work-entries')}
          >
            <span>Đầu việc</span>
            <span className="segmented-tabs__count">{workEntries.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'adjustments'}
            className={`segmented-tabs__item ${tab === 'adjustments' ? 'segmented-tabs__item--active' : ''}`}
            onClick={() => setTab('adjustments')}
          >
            <span>Thưởng/Phạt</span>
            <span className="segmented-tabs__count">{detail.adjustments.length}</span>
          </button>
        </div>

        {/* SUB-TAB 1: PAYSLIPS */}
        {tab === 'payslips' && (
          <>
            <input
              type="search"
              className="field__input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên, mã NV hoặc phòng ban..."
            />
            {filteredPayslips.length === 0 ? (
              <div className="card empty-state">
                Chưa có phiếu lương. Nhấn &quot;Tính lương&quot; để hệ thống tổng hợp.
              </div>
            ) : (
              <div className="list-stack">
                {filteredPayslips.map((slip) => (
                  <button
                    key={slip.id}
                    type="button"
                    className="list-card"
                    onClick={() => setSelectedPayslip(slip)}
                  >
                    <div className="header-row" style={{ width: '100%' }}>
                      <div style={{ textAlign: 'left' }}>
                        <div style={{ fontWeight: 700, fontSize: 14.5 }}>{slip.employeeName}</div>
                        <div className="card__hint" style={{ marginTop: 2 }}>
                          {slip.employeeCode} · {slip.employmentTypeNameVi}
                          {slip.departmentName ? ` · ${slip.departmentName}` : ''}
                        </div>
                      </div>
                      <span style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--moly-brand)' }}>
                        {formatVnd(slip.netSalary)}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {/* SUB-TAB 2: WORK ENTRIES */}
        {tab === 'work-entries' && (
          <>
            {editable && canCalculate && (
              <button
                type="button"
                className="btn btn--secondary btn--full"
                disabled={!online}
                onClick={() => setWorkSheetOpen(true)}
              >
                + Thêm đầu việc / hoa hồng
              </button>
            )}
            {workEntries.length === 0 ? (
              <div className="card empty-state">Chưa có đầu việc nào trong kỳ lương này.</div>
            ) : (
              <div className="list-stack">
                {workEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="card"
                    style={{
                      padding: '12px 14px',
                      gap: 6,
                      opacity: entry.isVoided ? 0.55 : 1,
                    }}
                  >
                    <div className="header-row">
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>
                          {entry.employeeName} · {entry.title}
                        </div>
                        <div className="card__hint" style={{ marginTop: 2 }}>
                          {formatWorkTypeLabel(entry.workType)} · {entry.workDate} · {entry.quantity}{' '}
                          × {formatVnd(entry.unitRate)}
                        </div>
                      </div>
                      <span
                        className={`pill ${entry.isVoided ? 'pill--danger' : 'pill--soft'}`}
                      >
                        {entry.isVoided ? 'Đã hủy' : formatVnd(entry.amount)}
                      </span>
                    </div>
                    {editable && canCalculate && !entry.isVoided && (
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                        {confirmVoidId === entry.id ? (
                          <>
                            <button
                              type="button"
                              className="btn btn--ghost btn--sm"
                              onClick={() => setConfirmVoidId(null)}
                            >
                              Thôi
                            </button>
                            <button
                              type="button"
                              className="btn btn--danger btn--sm"
                              disabled={busy}
                              onClick={() => handleVoidWorkEntry(entry.id)}
                            >
                              Xác nhận hủy
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            style={{ color: 'var(--moly-danger)' }}
                            onClick={() => setConfirmVoidId(entry.id)}
                          >
                            Hủy đầu việc
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* SUB-TAB 3: ADJUSTMENTS */}
        {tab === 'adjustments' && (
          <>
            {editable && canCalculate && (
              <button
                type="button"
                className="btn btn--secondary btn--full"
                disabled={!online}
                onClick={() => setAdjSheetOpen(true)}
              >
                + Thêm thưởng / phụ cấp / khấu trừ
              </button>
            )}
            {detail.adjustments.length === 0 ? (
              <div className="card empty-state">Chưa có khoản điều chỉnh nào trong kỳ này.</div>
            ) : (
              <div className="list-stack">
                {detail.adjustments.map((adj) => {
                  const isDed =
                    adj.type.toUpperCase() === 'DEDUCTION' ||
                    adj.type.toUpperCase() === 'HEALTH_INSURANCE';
                  return (
                    <div key={adj.id} className="card" style={{ padding: '12px 14px', gap: 6 }}>
                      <div className="header-row">
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>
                            {adj.employeeName} · {adj.vietnameseName || adj.type}
                          </div>
                          <div className="card__hint" style={{ marginTop: 2 }}>
                            {adj.reason}
                          </div>
                        </div>
                        <span
                          style={{
                            fontWeight: 700,
                            fontSize: 14,
                            color: isDed ? 'var(--moly-danger)' : 'var(--moly-success)',
                          }}
                        >
                          {isDed ? '-' : '+'}
                          {formatVnd(adj.amount)}
                        </span>
                      </div>
                      {editable && canCalculate && (
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            style={{ color: 'var(--moly-danger)' }}
                            disabled={busy}
                            onClick={() => handleDeleteAdjustment(adj.id)}
                          >
                            Xóa
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      {/* Workflow Confirmation Sheet */}
      {confirmAction && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={actionMeta[confirmAction].title}>
          <div className="sheet">
            <div className="sheet__handle" />
            <div className="header-row">
              <h2 className="sheet__title" style={{ margin: 0 }}>
                {actionMeta[confirmAction].title}
              </h2>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setConfirmAction(null)}
              >
                Đóng
              </button>
            </div>
            <div className="alert alert--info" style={{ margin: 0 }}>
              Kỳ <strong>{detail.name}</strong> · Tổng thực chi{' '}
              <strong>{formatVnd(detail.totalNetAmount)}</strong> ({detail.payslips.length} phiếu).
            </div>
            <form
              onSubmit={handleWorkflowConfirm}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <label className="field">
                <span className="field__label">Ghi chú kiểm toán (tùy chọn)</span>
                <input
                  className="field__input"
                  value={actionComment}
                  onChange={(e) => setActionComment(e.target.value)}
                  placeholder="Nhập ghi chú xác nhận..."
                />
              </label>
              <button
                type="submit"
                className={`btn btn--full ${actionMeta[confirmAction].danger ? 'btn--danger' : 'btn--primary'}`}
                disabled={busy}
              >
                {busy ? 'Đang xử lý...' : actionMeta[confirmAction].buttonLabel}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add Work Entry Sheet */}
      {workSheetOpen && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Thêm đầu việc">
          <div className="sheet" style={{ maxHeight: '88dvh', overflowY: 'auto' }}>
            <div className="sheet__handle" />
            <div className="header-row">
              <h2 className="sheet__title" style={{ margin: 0 }}>
                Thêm đầu việc vào kỳ lương
              </h2>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setWorkSheetOpen(false)}
              >
                Đóng
              </button>
            </div>
            <form
              onSubmit={handleAddWorkEntry}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <label className="field">
                <span className="field__label">Nhân sự *</span>
                <select
                  className="field__input"
                  value={workEmpId || employees[0]?.id || ''}
                  onChange={(e) => setWorkEmpId(e.target.value)}
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} ({emp.employeeCode})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field__label">Loại đầu việc *</span>
                <select
                  className="field__input"
                  value={workType}
                  onChange={(e) => setWorkType(e.target.value)}
                >
                  {PAYROLL_WORK_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field__label">Tên đầu việc *</span>
                <input
                  className="field__input"
                  required
                  value={workTitle}
                  onChange={(e) => setWorkTitle(e.target.value)}
                  placeholder="VD: Soạn đề thi thử Toán CSCA"
                />
              </label>
              <div className="field-row">
                <label className="field">
                  <span className="field__label">Mã tham chiếu *</span>
                  <input
                    className="field__input"
                    required
                    value={workRef}
                    onChange={(e) => setWorkRef(e.target.value)}
                    placeholder="VD: TASK-001"
                  />
                </label>
                <label className="field">
                  <span className="field__label">Ngày thực hiện *</span>
                  <input
                    type="date"
                    className="field__input"
                    required
                    value={workDate}
                    onChange={(e) => setWorkDate(e.target.value)}
                  />
                </label>
              </div>
              <div className="field-row">
                <label className="field">
                  <span className="field__label">Số lượng *</span>
                  <input
                    type="number"
                    min={0.1}
                    step={0.5}
                    className="field__input"
                    required
                    value={workQty}
                    onChange={(e) => setWorkQty(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field__label">Đơn giá (đ) *</span>
                  <input
                    type="number"
                    min={1000}
                    step={1000}
                    className="field__input"
                    required
                    value={workRate}
                    onChange={(e) => setWorkRate(e.target.value)}
                  />
                </label>
              </div>
              <button type="submit" className="btn btn--primary btn--full" disabled={busy}>
                {busy ? 'Đang lưu...' : 'Lưu đầu việc'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add Adjustment Sheet */}
      {adjSheetOpen && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Thêm điều chỉnh lương">
          <div className="sheet">
            <div className="sheet__handle" />
            <div className="header-row">
              <h2 className="sheet__title" style={{ margin: 0 }}>
                Thêm thưởng / phụ cấp / khấu trừ
              </h2>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setAdjSheetOpen(false)}
              >
                Đóng
              </button>
            </div>
            <form
              onSubmit={handleAddAdjustment}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <label className="field">
                <span className="field__label">Nhân sự *</span>
                <select
                  className="field__input"
                  value={adjEmpId || employees[0]?.id || ''}
                  onChange={(e) => setAdjEmpId(e.target.value)}
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} ({emp.employeeCode})
                    </option>
                  ))}
                </select>
              </label>
              <div className="field-row">
                <label className="field">
                  <span className="field__label">Loại khoản *</span>
                  <select
                    className="field__input"
                    value={adjType}
                    onChange={(e) => setAdjType(e.target.value)}
                  >
                    {PAYROLL_ADJUSTMENT_TYPES.map((t) => (
                      <option key={t.code} value={t.code}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="field__label">Số tiền (đ) *</span>
                  <input
                    type="number"
                    min={1000}
                    step={1000}
                    className="field__input"
                    required
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(e.target.value)}
                  />
                </label>
              </div>
              <label className="field">
                <span className="field__label">Lý do *</span>
                <input
                  className="field__input"
                  required
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="Nhập lý do điều chỉnh..."
                />
              </label>
              <button type="submit" className="btn btn--primary btn--full" disabled={busy}>
                {busy ? 'Đang lưu...' : 'Lưu điều chỉnh'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Payslip Detail Sheet */}
      {selectedPayslip && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Chi tiết phiếu lương">
          <div className="sheet">
            <div className="sheet__handle" />
            <div className="header-row">
              <div>
                <div className="eyebrow">{selectedPayslip.employeeCode}</div>
                <h2 className="sheet__title" style={{ margin: '2px 0 0' }}>
                  {selectedPayslip.employeeName}
                </h2>
              </div>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setSelectedPayslip(null)}
              >
                Đóng
              </button>
            </div>
            <div className="card" style={{ padding: 14, gap: 8 }}>
              <div className="kv-row">
                <span className="kv-row__label">Hình thức</span>
                <span className="kv-row__value">{selectedPayslip.employmentTypeNameVi}</span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Lương cơ bản</span>
                <span className="kv-row__value">{formatVnd(selectedPayslip.baseSalary)}</span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Công / Giờ</span>
                <span className="kv-row__value">
                  {selectedPayslip.actualWorkDays}/{selectedPayslip.standardWorkDays} ngày ·{' '}
                  {selectedPayslip.actualWorkHours}h
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Đầu việc / Giảng dạy</span>
                <span className="kv-row__value">{formatVnd(selectedPayslip.workEarnings)}</span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Phụ cấp & thưởng KPI</span>
                <span className="kv-row__value">
                  {formatVnd(selectedPayslip.allowances + selectedPayslip.kpiBonus)}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Khấu trừ & BH</span>
                <span className="kv-row__value" style={{ color: 'var(--moly-danger)' }}>
                  -{formatVnd(selectedPayslip.totalDeductions || selectedPayslip.deductions)}
                </span>
              </div>
              <div className="kv-row" style={{ borderTop: '1px solid var(--moly-border)', paddingTop: 8 }}>
                <span className="kv-row__label" style={{ fontWeight: 700, color: 'var(--moly-ink)' }}>
                  Thực nhận (Net)
                </span>
                <span className="kv-row__value" style={{ fontSize: 16, color: 'var(--moly-success)' }}>
                  {formatVnd(selectedPayslip.netSalary)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
