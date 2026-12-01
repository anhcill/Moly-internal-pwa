import { useDeferredValue, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BottomNav } from '../components/BottomNav';
import {
  FinanceActionSheet,
  type FinanceActionMode,
} from '../components/FinanceActionSheet';
import { useOnlineStatus } from '../components/OfflineBanner';
import { TeacherPayrollEditSheet } from '../components/TeacherPayrollEditSheet';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import { formatVnd } from '../lib/tuition';
import {
  PERMISSIONS,
  type TeacherAdvanceDto,
  type TeacherCostWorkspaceDto,
} from '../types/api';

type FinanceTab = 'report' | 'ledger' | 'teachers' | 'audit';
type PeriodKey = 'month' | 'quarter' | 'year';

function getPeriodRange(period: PeriodKey): { from: string; to: string; label: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  let start: Date;
  let end: Date;
  if (period === 'month') {
    start = new Date(Date.UTC(y, m, 1));
    end = new Date(Date.UTC(y, m + 1, 0, 23, 59, 59));
  } else if (period === 'quarter') {
    const qStart = Math.floor(m / 3) * 3;
    start = new Date(Date.UTC(y, qStart, 1));
    end = new Date(Date.UTC(y, qStart + 3, 0, 23, 59, 59));
  } else {
    start = new Date(Date.UTC(y, 0, 1));
    end = new Date(Date.UTC(y, 11, 31, 23, 59, 59));
  }
  const label =
    period === 'month'
      ? `Tháng ${m + 1}/${y}`
      : period === 'quarter'
        ? `Quý ${Math.floor(m / 3) + 1}/${y}`
        : `Năm ${y}`;
  return { from: start.toISOString(), to: end.toISOString(), label };
}

function formatDateVi(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function formatMonthVi(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `T${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export default function FinancePage() {
  const queryClient = useQueryClient();
  const online = useOnlineStatus();
  const { user, hasPermission } = useAuth();

  const canViewReports = hasPermission(PERMISSIONS.FinanceReportsView);
  const canViewTx = hasPermission(PERMISSIONS.FinanceTransactionsView);
  const canManageTx = hasPermission(PERMISSIONS.FinanceTransactionsManage);

  const [tab, setTab] = useState<FinanceTab>(canViewReports ? 'report' : 'ledger');
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [txTypeFilter, setTxTypeFilter] = useState<'' | 'Income' | 'Expense'>('');
  const [auditSearch, setAuditSearch] = useState('');
  const deferredAuditSearch = useDeferredValue(auditSearch.trim());
  const [banner, setBanner] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const [sheetState, setSheetState] = useState<{
    mode: FinanceActionMode;
    teacher?: TeacherCostWorkspaceDto | null;
    advance?: TeacherAdvanceDto | null;
  } | null>(null);
  const [teacherSubTab, setTeacherSubTab] = useState<'costs' | 'history'>('costs');
  const [editingPayrollTeacher, setEditingPayrollTeacher] =
    useState<TeacherCostWorkspaceDto | null>(null);

  const range = useMemo(() => getPeriodRange(period), [period]);

  const workspaceQuery = useQuery({
    queryKey: ['finance-workspace', range.from],
    queryFn: () => bffApi.getFinanceWorkspace({ from: range.from, horizonMonths: 4 }),
    enabled: canViewReports && (tab === 'report' || tab === 'teachers'),
    staleTime: 20_000,
  });

  const overviewQuery = useQuery({
    queryKey: ['finance-overview', range.from, range.to],
    queryFn: () => bffApi.getFinanceOverview({ from: range.from, to: range.to }),
    enabled: canViewReports && tab === 'report',
    staleTime: 20_000,
  });

  const transactionsQuery = useQuery({
    queryKey: ['finance-transactions', range.from, range.to, txTypeFilter],
    queryFn: () =>
      bffApi.getFinanceTransactions({
        from: range.from,
        to: range.to,
        type: txTypeFilter || undefined,
        pageIndex: 1,
        pageSize: 50,
      }),
    enabled: canViewTx && tab === 'ledger',
    staleTime: 15_000,
  });

  const cashAccountsQuery = useQuery({
    queryKey: ['finance-cash-accounts'],
    queryFn: () => bffApi.getCashAccounts(),
    enabled: canViewTx && (tab === 'ledger' || sheetState?.mode === 'transaction'),
    staleTime: 30_000,
  });

  const categoriesQuery = useQuery({
    queryKey: ['finance-categories'],
    queryFn: () => bffApi.getFinanceCategories(),
    enabled: canViewTx && sheetState?.mode === 'transaction',
    staleTime: 60_000,
  });

  const teachersQuery = useQuery({
    queryKey: ['finance-teachers'],
    queryFn: () => bffApi.getTeacherCosts(),
    enabled: canViewReports && tab === 'teachers',
    staleTime: 20_000,
  });

  const auditQuery = useQuery({
    queryKey: ['finance-audit', range.from, range.to, deferredAuditSearch],
    queryFn: () =>
      bffApi.getFinanceAuditTrail({
        from: range.from,
        to: range.to,
        search: deferredAuditSearch || undefined,
        take: 100,
      }),
    enabled: canViewTx && tab === 'audit',
    staleTime: 15_000,
  });

  const invalidateFinance = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['finance-workspace'] }),
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] }),
      queryClient.invalidateQueries({ queryKey: ['finance-transactions'] }),
      queryClient.invalidateQueries({ queryKey: ['finance-cash-accounts'] }),
      queryClient.invalidateQueries({ queryKey: ['finance-teachers'] }),
      queryClient.invalidateQueries({ queryKey: ['finance-audit'] }),
    ]);
  };

  const handleSettlePlan = async (id: string) => {
    if (!online || actionBusyId) return;
    setBanner(null);
    setActionBusyId(id);
    try {
      await bffApi.settlePlannedMovement(id);
      await invalidateFinance();
      setBanner({ type: 'success', text: 'Đã ghi sổ kế hoạch thu/chi thành giao dịch thực tế.' });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể ghi sổ kế hoạch.',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCancelPlan = async (id: string) => {
    if (!online || actionBusyId) return;
    setBanner(null);
    setActionBusyId(id);
    try {
      await bffApi.cancelPlannedMovement(id);
      await invalidateFinance();
      setBanner({ type: 'success', text: 'Đã hủy khoản dự kiến.' });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể hủy khoản dự kiến.',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleUploadProof = async (paymentId: string, file: File | null) => {
    if (!file || !online || actionBusyId) return;
    if (file.size > 15 * 1024 * 1024) {
      setBanner({ type: 'danger', text: 'Ảnh/PDF chứng từ vượt quá giới hạn 15 MB.' });
      return;
    }
    setBanner(null);
    setActionBusyId(paymentId);
    try {
      const res = await bffApi.uploadTeacherPaymentProof(paymentId, file);
      await invalidateFinance();
      setBanner({
        type: 'success',
        text: `Đã tải chứng từ "${res.fileName}" lên Cloudinary (${res.lmsSyncStatus}).`,
      });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Tải chứng từ chuyển khoản thất bại.',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRetryPayoutLms = async (paymentId: string) => {
    if (!online || actionBusyId) return;
    setBanner(null);
    setActionBusyId(paymentId);
    try {
      await bffApi.retryTeacherPaymentLmsSync(paymentId);
      await invalidateFinance();
      setBanner({ type: 'success', text: 'Đã đồng bộ lại phiếu trả công sang CSCA Course LMS.' });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể đồng bộ lại phiếu trả công.',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const sortedAreas = useMemo(() => {
    const areas = overviewQuery.data?.areas ?? [];
    // Prioritize TECHNOLOGY_EDUCATION (CSCA/EdTech/Interview) first; keep FASHION transparently labeled
    return [...areas].sort((a, b) => {
      if (a.areaCode === 'TECHNOLOGY_EDUCATION') return -1;
      if (b.areaCode === 'TECHNOLOGY_EDUCATION') return 1;
      return a.areaName.localeCompare(b.areaName, 'vi');
    });
  }, [overviewQuery.data?.areas]);

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar__title-wrap">
          <div className="eyebrow">MOLY · TÀI CHÍNH</div>
          <h1 className="app-topbar__title">Tài chính &amp; báo cáo</h1>
        </div>
        {canManageTx && (
          <button
            type="button"
            className="btn btn--primary btn--sm"
            disabled={!online}
            onClick={() => setSheetState({ mode: 'transaction' })}
          >
            + Thu/Chi
          </button>
        )}
      </header>

      <main className="page-content">
        <div className="segmented-tabs segmented-tabs--4" role="tablist" aria-label="Phân mục tài chính">
          {(
            [
              { key: 'report', label: 'Báo cáo', allowed: canViewReports },
              { key: 'ledger', label: 'Thu / Chi', allowed: canViewTx },
              { key: 'teachers', label: 'Giáo viên', allowed: canViewReports },
              { key: 'audit', label: 'Audit', allowed: canViewTx },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              disabled={!item.allowed}
              className={`segmented-tabs__item ${tab === item.key ? 'segmented-tabs__item--active' : ''}`}
              onClick={() => setTab(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* PERIOD FILTER */}
        {(tab === 'report' || tab === 'ledger' || tab === 'audit') && (
          <div className="chip-row" aria-label="Chọn kỳ báo cáo">
            {(
              [
                { key: 'month', label: 'Tháng này' },
                { key: 'quarter', label: 'Quý này' },
                { key: 'year', label: 'Năm nay' },
              ] as const
            ).map((p) => (
              <button
                key={p.key}
                type="button"
                className={`chip chip--sm ${period === p.key ? 'chip--active' : ''}`}
                onClick={() => setPeriod(p.key)}
              >
                {p.label}
              </button>
            ))}
            <span className="pill pill--soft" style={{ marginLeft: 'auto' }}>
              {range.label}
            </span>
          </div>
        )}

        {banner && (
          <div
            className={`alert ${banner.type === 'success' ? 'alert--success' : 'alert--danger'}`}
            role="status"
          >
            {banner.text}
          </div>
        )}

        {/* TAB 1: REPORTS & CASH FLOW FORECAST */}
        {tab === 'report' && (
          <>
            {(workspaceQuery.isLoading || overviewQuery.isLoading) && (
              <div className="card empty-state">Đang tải số liệu tài chính...</div>
            )}

            {(workspaceQuery.isError || overviewQuery.isError) && (
              <div className="alert alert--danger" role="alert">
                {(workspaceQuery.error as Error)?.message ||
                  (overviewQuery.error as Error)?.message ||
                  'Không thể tải báo cáo tài chính.'}
              </div>
            )}

            {workspaceQuery.data && (
              <>
                <section className="metric-grid">
                  <div className="metric-card">
                    <span className="metric-card__label">Quỹ tiền hiện tại</span>
                    <span className="metric-card__value" style={{ fontSize: 16 }}>
                      {formatVnd(workspaceQuery.data.currentCash)}
                    </span>
                    <span className="metric-card__sub">
                      {workspaceQuery.data.currentCashIsReconciled
                        ? 'Đã đối khớp quỹ'
                        : 'Đang đối soát'}
                    </span>
                  </div>

                  <div className="metric-card">
                    <span className="metric-card__label">Công nợ học viên</span>
                    <span
                      className="metric-card__value"
                      style={{ fontSize: 16, color: 'var(--moly-warning)' }}
                    >
                      {formatVnd(workspaceQuery.data.studentDebt)}
                    </span>
                    <span className="metric-card__sub">
                      {workspaceQuery.data.receivables.filter((r) => r.outstandingAmount > 0).length}{' '}
                      hồ sơ còn nợ
                    </span>
                  </div>

                  <div className="metric-card">
                    <span className="metric-card__label">Công giáo viên chưa trả</span>
                    <span
                      className="metric-card__value"
                      style={{ fontSize: 16, color: 'var(--moly-danger)' }}
                    >
                      {formatVnd(workspaceQuery.data.teacherPayable)}
                    </span>
                    <span className="metric-card__sub">Nguồn công CSCA</span>
                  </div>

                  <div className="metric-card">
                    <span className="metric-card__label">Dự báo cuối kỳ</span>
                    <span
                      className="metric-card__value"
                      style={{
                        fontSize: 16,
                        color:
                          workspaceQuery.data.forecastClosingCash >= 0
                            ? 'var(--moly-success)'
                            : 'var(--moly-danger)',
                      }}
                    >
                      {formatVnd(workspaceQuery.data.forecastClosingCash)}
                    </span>
                    <span className="metric-card__sub">Theo dòng tiền 4 tháng</span>
                  </div>
                </section>

                {workspaceQuery.data.warnings.length > 0 && (
                  <div className="alert alert--warning">
                    {workspaceQuery.data.warnings.map((w, i) => (
                      <div key={i}>• {w}</div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* AREA BREAKDOWN (TECHNOLOGY_EDUCATION + TRANSPARENT FASHION & TOTAL) */}
            {overviewQuery.data && (
              <section className="card">
                <div className="card-heading">
                  <h2 className="card-title">Tổng hợp theo mảng ({range.label})</h2>
                  <span className="pill pill--soft">Toàn công ty</span>
                </div>

                {sortedAreas.map((area) => (
                  <div key={area.areaCode} className="kv-card">
                    <div className="student-card__top">
                      <span className="card-title">{area.areaName}</span>
                      <span className="pill pill--muted">
                        {area.businessUnitCodes.join(', ') || area.areaCode}
                      </span>
                    </div>
                    <div className="kv-row">
                      <span className="kv-row__label">Tổng thu / chi</span>
                      <span className="kv-row__value">
                        {formatVnd(area.totalIncome)} / {formatVnd(area.totalExpense)}
                      </span>
                    </div>
                    <div className="kv-row">
                      <span className="kv-row__label">Dòng tiền ròng</span>
                      <span
                        className="kv-row__value"
                        style={{
                          color:
                            area.netCashFlow >= 0 ? 'var(--moly-success)' : 'var(--moly-danger)',
                        }}
                      >
                        {formatVnd(area.netCashFlow)}
                      </span>
                    </div>
                    <div className="kv-row">
                      <span className="kv-row__label">Lợi nhuận hoạt động</span>
                      <span className="kv-row__value">{formatVnd(area.operatingProfit)}</span>
                    </div>
                  </div>
                ))}

                <div className="kv-card" style={{ background: '#edf7fe', borderColor: '#bae0fc' }}>
                  <div className="kv-row">
                    <span className="kv-row__label" style={{ fontWeight: 700, color: 'var(--moly-text)' }}>
                      Tổng toàn công ty (gồm cả Thời trang)
                    </span>
                    <span className="kv-row__value" style={{ color: 'var(--moly-brand)' }}>
                      {formatVnd(overviewQuery.data.companyTotal.netCashFlow)}
                    </span>
                  </div>
                  <div className="kv-row">
                    <span className="kv-row__label">Tổng thu / chi công ty</span>
                    <span className="kv-row__value">
                      {formatVnd(overviewQuery.data.companyTotal.totalIncome)} /{' '}
                      {formatVnd(overviewQuery.data.companyTotal.totalExpense)}
                    </span>
                  </div>
                </div>

                {overviewQuery.data.hasUnclassifiedTransactions && (
                  <div className="alert alert--warning">
                    Có {overviewQuery.data.unclassifiedCashFlow.transactionCount} giao dịch chưa gán
                    Business Unit (ròng {formatVnd(overviewQuery.data.unclassifiedCashFlow.netCashFlow)}).
                  </div>
                )}
              </section>
            )}

            {/* MONTHLY CASH FLOW FORECAST */}
            {workspaceQuery.data && workspaceQuery.data.months.length > 0 && (
              <section className="card">
                <h2 className="card-title">Dòng tiền theo tháng</h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {workspaceQuery.data.months.map((m) => (
                    <div key={m.month} className="kv-card">
                      <div className="student-card__top">
                        <span className="card-title">{formatMonthVi(m.month)}</span>
                        <span className="pill pill--muted">{m.kind}</span>
                      </div>
                      <div className="kv-row">
                        <span className="kv-row__label">Thu vào / Chi ra</span>
                        <span className="kv-row__value">
                          {formatVnd(m.totalInflow)} / {formatVnd(m.totalOutflow)}
                        </span>
                      </div>
                      <div className="kv-row">
                        <span className="kv-row__label">Số dư cuối tháng</span>
                        <span
                          className="kv-row__value"
                          style={{
                            color: m.closingCash >= 0 ? 'var(--moly-success)' : 'var(--moly-danger)',
                          }}
                        >
                          {formatVnd(m.closingCash)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* PLANNED CASH MOVEMENTS */}
            {workspaceQuery.data && (
              <section className="card">
                <div className="card-heading">
                  <h2 className="card-title">
                    Kế hoạch thu / chi ({workspaceQuery.data.plannedMovements.length})
                  </h2>
                  {canManageTx && (
                    <button
                      type="button"
                      className="text-link-btn"
                      onClick={() => setSheetState({ mode: 'planned' })}
                    >
                      + Thêm kế hoạch
                    </button>
                  )}
                </div>

                {workspaceQuery.data.plannedMovements.length === 0 ? (
                  <div className="student-card__meta">Chưa có khoản thu/chi dự kiến nào.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {workspaceQuery.data.plannedMovements.map((pm) => {
                      const isOpen = pm.status === 'Planned';
                      const isIncome = pm.type === 'Income';
                      return (
                        <div key={pm.id} className="kv-card">
                          <div className="student-card__top">
                            <span className="card-title">{pm.title}</span>
                            <span
                              className={`pill ${
                                pm.status === 'Settled'
                                  ? 'pill--success'
                                  : pm.status === 'Cancelled'
                                    ? 'pill--muted'
                                    : 'pill--soft'
                              }`}
                            >
                              {pm.status === 'Settled'
                                ? 'Đã ghi sổ'
                                : pm.status === 'Cancelled'
                                  ? 'Đã hủy'
                                  : 'Dự kiến'}
                            </span>
                          </div>
                          <div className="kv-row">
                            <span className="kv-row__label">
                              {formatDateVi(pm.plannedDate)} · {isIncome ? 'Thu' : 'Chi'}
                            </span>
                            <span
                              className="kv-row__value"
                              style={{
                                color: isIncome ? 'var(--moly-success)' : 'var(--moly-danger)',
                              }}
                            >
                              {isIncome ? '+' : '-'}
                              {formatVnd(pm.amount)}
                            </span>
                          </div>
                          {isOpen && canManageTx && (
                            <div className="row-2" style={{ marginTop: 4 }}>
                              <button
                                type="button"
                                className="btn btn--primary btn--sm"
                                disabled={!online || actionBusyId === pm.id}
                                onClick={() => handleSettlePlan(pm.id)}
                              >
                                Ghi sổ thực tế
                              </button>
                              <button
                                type="button"
                                className="btn btn--danger btn--sm"
                                disabled={!online || actionBusyId === pm.id}
                                onClick={() => handleCancelPlan(pm.id)}
                              >
                                Hủy
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </>
        )}

        {/* TAB 2: LEDGER TRANSACTIONS & CASH ACCOUNTS */}
        {tab === 'ledger' && (
          <>
            {cashAccountsQuery.data && cashAccountsQuery.data.length > 0 && (
              <section>
                <div className="class-group-header" style={{ paddingBottom: 6 }}>
                  <span>Quỹ &amp; tài khoản tiền</span>
                  <span>{cashAccountsQuery.data.length} quỹ</span>
                </div>
                <div className="cash-accounts-row">
                  {cashAccountsQuery.data.map((acc) => (
                    <div key={acc.id} className="cash-account-card">
                      <span className="student-card__meta">{acc.code}</span>
                      <span style={{ fontWeight: 700, fontSize: 14 }}>{acc.name}</span>
                      <span
                        style={{
                          fontWeight: 700,
                          fontSize: 15,
                          color: 'var(--moly-brand)',
                          marginTop: 4,
                        }}
                      >
                        {formatVnd(acc.currentBalance)}
                      </span>
                      {acc.bankName && <span className="student-card__meta">{acc.bankName}</span>}
                    </div>
                  ))}
                </div>
              </section>
            )}

            <div className="chip-row">
              {(
                [
                  { key: '', label: 'Tất cả' },
                  { key: 'Income', label: 'Phiếu Thu' },
                  { key: 'Expense', label: 'Phiếu Chi' },
                ] as const
              ).map((f) => (
                <button
                  key={f.key || 'all'}
                  type="button"
                  className={`chip chip--sm ${txTypeFilter === f.key ? 'chip--active' : ''}`}
                  onClick={() => setTxTypeFilter(f.key)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {transactionsQuery.isLoading && (
              <div className="card empty-state">Đang tải sổ giao dịch...</div>
            )}

            {transactionsQuery.data && transactionsQuery.data.items.length === 0 && (
              <div className="card empty-state">Chưa có giao dịch nào trong kỳ {range.label}.</div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {(transactionsQuery.data?.items ?? []).map((tx) => {
                const isIncome = tx.transactionType === 'Income';
                return (
                  <div key={tx.id} className="card" style={{ gap: 6 }}>
                    <div className="student-card__top">
                      <span className="student-card__name" style={{ fontSize: 14.5 }}>
                        {tx.description || tx.categoryName || tx.transactionTypeName}
                      </span>
                      <span
                        className="student-card__money"
                        style={{ color: isIncome ? 'var(--moly-success)' : 'var(--moly-danger)' }}
                      >
                        {isIncome ? '+' : '-'}
                        {formatVnd(tx.amount)}
                      </span>
                    </div>
                    <div className="student-card__bottom">
                      <span className="student-card__meta">
                        {formatDateVi(tx.transactionDate)}
                        {tx.categoryName ? ` · ${tx.categoryName}` : ''}
                        {tx.cashAccountName ? ` · ${tx.cashAccountName}` : ''}
                      </span>
                      <span className={`pill ${isIncome ? 'pill--success' : 'pill--danger'}`}>
                        {isIncome ? 'Thu' : 'Chi'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* TAB 3: CSCA TEACHER COSTS, PAYOUT HISTORY & PROOF UPLOAD */}
        {tab === 'teachers' && (
          <>
            <div className="alert alert--info">
              Công giáo viên CSCA tách riêng khỏi kỳ lương HR để đối soát theo buổi dạy, upload bill
              Cloudinary và đồng bộ trực tiếp sang CSCA Course LMS.
            </div>

            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={`chip ${teacherSubTab === 'costs' ? 'chip--active' : ''}`}
                onClick={() => setTeacherSubTab('costs')}
              >
                Công giáo viên ({teachersQuery.data?.length ?? 0})
              </button>
              <button
                type="button"
                className={`chip ${teacherSubTab === 'history' ? 'chip--active' : ''}`}
                onClick={() => setTeacherSubTab('history')}
              >
                Lịch sử trả &amp; bill ({workspaceQuery.data?.teacherPaymentHistories?.length ?? 0})
              </button>
            </div>

            {teacherSubTab === 'costs' && (
              <>
                {teachersQuery.isLoading && (
                  <div className="card empty-state">Đang tải công giáo viên CSCA...</div>
                )}

                {teachersQuery.data && teachersQuery.data.length === 0 && (
                  <div className="card empty-state">Chưa có dữ liệu công giáo viên CSCA.</div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {(teachersQuery.data ?? []).map((t) => {
                    const openAdvance =
                      (t.advances ?? []).find((a) => a.remainingAmount > 0) ?? null;
                    return (
                      <div key={t.employeeId} className="card" style={{ gap: 10 }}>
                        <div className="student-card__top">
                          <div>
                            <span className="student-card__name">{t.teacherName}</span>
                            {t.hourlyRate && t.hourlyRate > 0 ? (
                              <div className="student-card__meta">
                                {formatVnd(t.hourlyRate)}/h
                                {t.completedSessionCount != null
                                  ? ` · ${t.completedSessionCount} buổi (${t.completedHours ?? 0}h)`
                                  : ''}
                              </div>
                            ) : null}
                          </div>
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                            {t.salaryVisibleToTeacher === false && (
                              <span className="pill pill--muted">Ẩn LMS</span>
                            )}
                            <span
                              className={`pill ${
                                t.unpaidEarned > 0 ? 'pill--warning' : 'pill--success'
                              }`}
                            >
                              {t.unpaidEarned > 0 ? 'Còn chưa trả' : 'Đã thanh toán'}
                            </span>
                          </div>
                        </div>

                        <div className="kv-card">
                          <div className="kv-row">
                            <span className="kv-row__label">Đã dạy / Đã trả</span>
                            <span className="kv-row__value">
                              {formatVnd(t.earnedAmount)} / {formatVnd(t.settledAmount)}
                            </span>
                          </div>
                          <div className="kv-row">
                            <span className="kv-row__label">Còn chưa trả</span>
                            <span
                              className="kv-row__value"
                              style={{
                                color:
                                  t.unpaidEarned > 0
                                    ? 'var(--moly-warning)'
                                    : 'var(--moly-success)',
                              }}
                            >
                              {formatVnd(t.unpaidEarned)}
                            </span>
                          </div>
                          {((t.bonusAmount ?? 0) > 0 || (t.deductionAmount ?? 0) > 0) && (
                            <div className="kv-row">
                              <span className="kv-row__label">Thưởng / Khấu trừ</span>
                              <span className="kv-row__value">
                                +{formatVnd(t.bonusAmount ?? 0)} / -{formatVnd(t.deductionAmount ?? 0)}
                              </span>
                            </div>
                          )}
                          {t.remainingAdvance > 0 && (
                            <div className="kv-row">
                              <span className="kv-row__label">Đang tạm ứng</span>
                              <span className="kv-row__value" style={{ color: 'var(--moly-brand)' }}>
                                {formatVnd(t.remainingAdvance)}
                              </span>
                            </div>
                          )}
                          {t.bankAccountNumber && (
                            <div className="kv-row">
                              <span className="kv-row__label">Tài khoản nhận</span>
                              <span className="kv-row__value" style={{ fontSize: 12 }}>
                                {t.bankName} · {t.bankAccountNumber}
                              </span>
                            </div>
                          )}
                        </div>

                        {canManageTx && (
                          <div className="chip-row">
                            <button
                              type="button"
                              className="btn btn--primary btn--sm"
                              disabled={!online || t.unpaidEarned <= 0}
                              onClick={() => setSheetState({ mode: 'payTeacher', teacher: t })}
                            >
                              Trả công
                            </button>
                            <button
                              type="button"
                              className="btn btn--secondary btn--sm"
                              disabled={!online}
                              onClick={() => setEditingPayrollTeacher(t)}
                            >
                              Chỉnh lương
                            </button>
                            <button
                              type="button"
                              className="btn btn--neutral btn--sm"
                              disabled={!online}
                              onClick={() => setSheetState({ mode: 'advanceTeacher', teacher: t })}
                            >
                              Tạm ứng
                            </button>
                            {openAdvance && (
                              <button
                                type="button"
                                className="btn btn--neutral btn--sm"
                                disabled={!online}
                                onClick={() =>
                                  setSheetState({
                                    mode: 'returnAdvance',
                                    teacher: t,
                                    advance: openAdvance,
                                  })
                                }
                              >
                                Hoàn ứng
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {teacherSubTab === 'history' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {workspaceQuery.isLoading ? (
                  <div className="card empty-state">Đang tải lịch sử trả công...</div>
                ) : (workspaceQuery.data?.teacherPaymentHistories ?? []).length === 0 ? (
                  <div className="card empty-state">Chưa có phiếu trả công giáo viên nào.</div>
                ) : (
                  (workspaceQuery.data?.teacherPaymentHistories ?? []).map((p) => (
                    <div key={p.id} className="card" style={{ gap: 8 }}>
                      <div className="student-card__top">
                        <div>
                          <span className="student-card__name">
                            {p.teacherName} · {p.receiptCode}
                          </span>
                          <div className="student-card__meta">
                            {formatDateVi(p.paidAt)}
                            {p.periodLabel ? ` · ${p.periodLabel}` : ''}
                            {p.transferReference ? ` · Ref ${p.transferReference}` : ''}
                          </div>
                        </div>
                        <span
                          className={`pill ${
                            p.lmsSyncStatus === 'Synced'
                              ? 'pill--success'
                              : p.lmsSyncStatus === 'Failed'
                                ? 'pill--danger'
                                : 'pill--muted'
                          }`}
                        >
                          LMS: {p.lmsSyncStatus}
                        </span>
                      </div>

                      <div className="kv-card">
                        <div className="kv-row">
                          <span className="kv-row__label">Chi tiền mặt/CK</span>
                          <span className="kv-row__value" style={{ color: 'var(--moly-brand)' }}>
                            {formatVnd(p.cashAmount)}
                          </span>
                        </div>
                        {p.advanceAppliedAmount > 0 && (
                          <div className="kv-row">
                            <span className="kv-row__label">Cấn trừ tạm ứng</span>
                            <span className="kv-row__value">{formatVnd(p.advanceAppliedAmount)}</span>
                          </div>
                        )}
                        <div className="kv-row">
                          <span className="kv-row__label">Còn nợ sau phiếu</span>
                          <span className="kv-row__value">{formatVnd(p.remainingAfterThis)}</span>
                        </div>
                      </div>

                      {p.lmsSyncError && (
                        <div style={{ fontSize: 12, color: 'var(--moly-danger)' }}>
                          Lỗi LMS: {p.lmsSyncError}
                        </div>
                      )}

                      <div className="chip-row" style={{ alignItems: 'center' }}>
                        {p.proofUrl && /^https?:\/\//i.test(p.proofUrl) && (
                          <a
                            href={p.proofUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn--secondary btn--sm"
                            style={{ textDecoration: 'none' }}
                          >
                            Xem bill ↗
                          </a>
                        )}
                        {canManageTx && (
                          <label
                            className="btn btn--neutral btn--sm"
                            style={{ cursor: actionBusyId === p.id ? 'wait' : 'pointer' }}
                          >
                            <span>
                              {actionBusyId === p.id
                                ? 'Đang tải...'
                                : p.proofUrl
                                  ? 'Đổi ảnh/PDF bill'
                                  : 'Tải ảnh/PDF bill'}
                            </span>
                            <input
                              type="file"
                              accept="image/*,application/pdf"
                              disabled={!online || actionBusyId === p.id}
                              style={{ display: 'none' }}
                              onChange={(e) => {
                                const file = e.target.files?.[0] ?? null;
                                e.target.value = '';
                                handleUploadProof(p.id, file);
                              }}
                            />
                          </label>
                        )}
                        {canManageTx &&
                          (p.lmsSyncStatus === 'Failed' || p.lmsSyncStatus === 'Pending') && (
                            <button
                              type="button"
                              className="btn btn--primary btn--sm"
                              disabled={!online || actionBusyId === p.id}
                              onClick={() => handleRetryPayoutLms(p.id)}
                            >
                              Retry LMS
                            </button>
                          )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </>
        )}

        {/* TAB 4: FINANCE AUDIT TRAIL */}
        {tab === 'audit' && (
          <>
            <div className="search-box">
              <input
                type="search"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Tìm người thao tác, diễn giải hoặc chứng từ..."
                aria-label="Tìm lịch sử tài chính"
              />
            </div>

            {auditQuery.isLoading && (
              <div className="card empty-state">Đang tải lịch sử thao tác...</div>
            )}

            {auditQuery.data && auditQuery.data.length === 0 && (
              <div className="card empty-state">Không có bản ghi audit trong kỳ {range.label}.</div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {(auditQuery.data ?? []).map((entry) => (
                <div key={entry.id} className="card" style={{ gap: 5 }}>
                  <div className="student-card__top">
                    <span className="student-card__name" style={{ fontSize: 14 }}>
                      {entry.actionLabel}
                    </span>
                    <span className="student-card__money">{formatVnd(entry.amount)}</span>
                  </div>
                  <div className="student-card__meta">{entry.description}</div>
                  <div className="student-card__bottom">
                    <span className="student-card__meta">
                      {entry.actor} · {formatDateVi(entry.occurredAt)}
                    </span>
                    <span className="pill pill--muted">{entry.referenceLabel || entry.direction}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </main>

      {sheetState && (
        <FinanceActionSheet
          key={`${sheetState.mode}-${sheetState.teacher?.employeeId ?? sheetState.advance?.id ?? 'new'}`}
          mode={sheetState.mode}
          online={online}
          categories={categoriesQuery.data ?? []}
          cashAccounts={cashAccountsQuery.data ?? []}
          businessUnits={user?.accessibleBusinessUnits ?? []}
          teacher={sheetState.teacher}
          advance={sheetState.advance}
          onClose={() => setSheetState(null)}
          onSuccess={async (msg) => {
            setSheetState(null);
            setBanner({ type: 'success', text: msg });
            await invalidateFinance();
          }}
        />
      )}

      {editingPayrollTeacher && (
        <TeacherPayrollEditSheet
          key={editingPayrollTeacher.employeeId}
          teacher={editingPayrollTeacher}
          sessions={(workspaceQuery.data?.teacherSessionDetails ?? []).filter(
            (s) => s.employeeId === editingPayrollTeacher.employeeId,
          )}
          online={online}
          onClose={() => setEditingPayrollTeacher(null)}
          onSaved={async (msg) => {
            setEditingPayrollTeacher(null);
            setBanner({ type: 'success', text: msg });
            await invalidateFinance();
          }}
        />
      )}

      <BottomNav />
    </>
  );
}
