import { CashForecastPanel } from '../components/CashForecastPanel';
import { useDeferredValue, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BottomNav } from '../components/BottomNav';
import { CashFlow12MonthChart } from '../components/charts/CashFlow12MonthChart';
import { DonutBreakdownChart, type DonutSlice } from '../components/charts/DonutBreakdownChart';
import {
  FinanceActionSheet,
  type FinanceActionMode,
} from '../components/FinanceActionSheet';
import { useOnlineStatus } from '../components/OfflineBanner';
import {
  ReceivableActionSheet,
  type ReceivableActionMode,
} from '../components/ReceivableActionSheet';
import { TeacherPayrollEditSheet } from '../components/TeacherPayrollEditSheet';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import { formatVnd, resolveReceivableFinancialState } from '../lib/tuition';
import {
  PaymentStatus,
  PERMISSIONS,
  type BankReconciliationItemDto,
  type CscaStudentDirectoryDto,
  type StudentReceivableDto,
  type TeacherAdvanceDto,
  type TeacherCostWorkspaceDto,
} from '../types/api';

type FinanceTab = 'report' | 'ledger' | 'receivables' | 'bank' | 'teachers';
type PeriodKey = 'month' | 'prevMonth' | 'customMonth' | 'quarter' | 'year';
type ReceivableFilter = 'debt' | 'overdue' | 'dueSoon' | 'paid' | 'cancelled' | 'all';
type BankFilter = 'all' | 'suggested' | 'unmatched' | 'matched' | 'in' | 'out';

function buildPeriodRange(
  period: PeriodKey,
  customYear: number,
  customMonth: number, // 1..12
): { from: string; to: string; label: string; pnlYear: number; pnlMonth?: number } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();

  if (period === 'month') {
    const start = new Date(Date.UTC(y, m, 1));
    const end = new Date(Date.UTC(y, m + 1, 0, 23, 59, 59));
    return {
      from: start.toISOString(),
      to: end.toISOString(),
      label: `Tháng ${String(m + 1).padStart(2, '0')}/${y}`,
      pnlYear: y,
      pnlMonth: m + 1,
    };
  }
  if (period === 'prevMonth') {
    const start = new Date(Date.UTC(y, m - 1, 1));
    const end = new Date(Date.UTC(y, m, 0, 23, 59, 59));
    return {
      from: start.toISOString(),
      to: end.toISOString(),
      label: `Tháng ${String(start.getUTCMonth() + 1).padStart(2, '0')}/${start.getUTCFullYear()}`,
      pnlYear: start.getUTCFullYear(),
      pnlMonth: start.getUTCMonth() + 1,
    };
  }
  if (period === 'customMonth') {
    const start = new Date(Date.UTC(customYear, customMonth - 1, 1));
    const end = new Date(Date.UTC(customYear, customMonth, 0, 23, 59, 59));
    return {
      from: start.toISOString(),
      to: end.toISOString(),
      label: `Tháng ${String(customMonth).padStart(2, '0')}/${customYear}`,
      pnlYear: customYear,
      pnlMonth: customMonth,
    };
  }
  if (period === 'quarter') {
    const qStart = Math.floor(m / 3) * 3;
    const start = new Date(Date.UTC(y, qStart, 1));
    const end = new Date(Date.UTC(y, qStart + 3, 0, 23, 59, 59));
    return {
      from: start.toISOString(),
      to: end.toISOString(),
      label: `Quý ${Math.floor(m / 3) + 1}/${y}`,
      pnlYear: y,
    };
  }
  const start = new Date(Date.UTC(customYear, 0, 1));
  const end = new Date(Date.UTC(customYear, 11, 31, 23, 59, 59));
  return {
    from: start.toISOString(),
    to: end.toISOString(),
    label: `Năm ${customYear}`,
    pnlYear: customYear,
  };
}

function formatDateVi(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function formatDateTimeVi(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatMonthVnFromIso(iso?: string | null): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  const vn = new Date(ms + 7 * 60 * 60 * 1000);
  return `T${String(vn.getUTCMonth() + 1).padStart(2, '0')}/${vn.getUTCFullYear()}`;
}

export default function FinancePage() {
  const location = useLocation();
  const queryClient = useQueryClient();
  const online = useOnlineStatus();
  const { user, hasPermission } = useAuth();

  const canViewReports = hasPermission(PERMISSIONS.FinanceReportsView);
  const canViewTx = hasPermission(PERMISSIONS.FinanceTransactionsView);
  const canManageTx = hasPermission(PERMISSIONS.FinanceTransactionsManage);

  const navState = location.state as { initialTab?: FinanceTab } | null;
  const defaultTab: FinanceTab =
    navState?.initialTab &&
    ((navState.initialTab === 'ledger' && canViewTx) ||
      (navState.initialTab !== 'ledger' && canViewReports))
      ? navState.initialTab
      : canViewReports
        ? 'report'
        : 'ledger';

  const now = new Date();
  const [tab, setTab] = useState<FinanceTab>(defaultTab);
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [chartYear, setChartYear] = useState<number>(now.getFullYear());

  // Ledger state
  const [txTypeFilter, setTxTypeFilter] = useState<'' | 'Income' | 'Expense'>('');
  const [selectedCashAccountId, setSelectedCashAccountId] = useState<string>('');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const deferredLedgerSearch = useDeferredValue(ledgerSearch.trim().toLowerCase());
  const [ledgerPageSize, setLedgerPageSize] = useState<number>(50);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [auditSearch, setAuditSearch] = useState('');
  const deferredAuditSearch = useDeferredValue(auditSearch.trim());

  // Receivables state
  const [receivableFilter, setReceivableFilter] = useState<ReceivableFilter>('debt');
  const [receivableSearch, setReceivableSearch] = useState('');
  const [activeReceivableAction, setActiveReceivableAction] = useState<{
    mode: ReceivableActionMode;
    student: CscaStudentDirectoryDto;
    receivable: StudentReceivableDto;
  } | null>(null);

  // Bank SePay state
  const [bankFilter, setBankFilter] = useState<BankFilter>('all');
  const [bankSearch, setBankSearch] = useState('');

  // Teacher state
  const [teacherSubTab, setTeacherSubTab] = useState<'costs' | 'history'>('costs');
  const [expandedTeacherId, setExpandedTeacherId] = useState<string | null>(null);
  const [editingPayrollTeacher, setEditingPayrollTeacher] =
    useState<TeacherCostWorkspaceDto | null>(null);

  const [banner, setBanner] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [sheetState, setSheetState] = useState<{
    mode: FinanceActionMode;
    teacher?: TeacherCostWorkspaceDto | null;
    advance?: TeacherAdvanceDto | null;
  } | null>(null);

  const range = useMemo(
    () => buildPeriodRange(period, selectedYear, selectedMonth),
    [period, selectedYear, selectedMonth],
  );

  const yearStartIso = useMemo(() => new Date(Date.UTC(chartYear, 0, 1)).toISOString(), [chartYear]);

  const workspaceQuery = useQuery({
    queryKey: ['finance-workspace', yearStartIso],
    queryFn: () => bffApi.getFinanceWorkspace({ from: yearStartIso, horizonMonths: 12 }),
    enabled: canViewReports && (tab === 'report' || tab === 'teachers'),
    staleTime: 20_000,
  });

  const overviewQuery = useQuery({
    queryKey: ['finance-overview', range.from, range.to],
    queryFn: () => bffApi.getFinanceOverview({ from: range.from, to: range.to }),
    enabled: canViewReports && tab === 'report',
    staleTime: 20_000,
  });

  const pnlQuery = useQuery({
    queryKey: ['finance-pnl', range.pnlYear, range.pnlMonth ?? 'all'],
    queryFn: () => bffApi.getPnlStatement({ year: range.pnlYear, month: range.pnlMonth }),
    enabled: canViewReports && tab === 'report',
    staleTime: 30_000,
  });

  const transactionsQuery = useQuery({
    queryKey: ['finance-transactions', range.from, range.to, txTypeFilter, ledgerPageSize],
    queryFn: () =>
      bffApi.getFinanceTransactions({
        from: range.from,
        to: range.to,
        type: txTypeFilter || undefined,
        pageIndex: 1,
        pageSize: ledgerPageSize,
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

  const receivablesQuery = useQuery({
    queryKey: ['finance-receivables'],
    queryFn: () => bffApi.getReceivables(),
    enabled: canViewReports && tab === 'receivables',
    staleTime: 15_000,
  });

  const studentsForReceivablesQuery = useQuery({
    queryKey: ['csca-students', ''],
    queryFn: () => bffApi.getStudents(),
    enabled: canViewReports && tab === 'receivables',
    staleTime: 20_000,
  });

  const bankReconQuery = useQuery({
    queryKey: ['bank-reconciliation'],
    queryFn: () => bffApi.getBankReconciliation(100),
    enabled: canViewReports && tab === 'bank',
    staleTime: 15_000,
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
    enabled: canViewTx && showAuditModal,
    staleTime: 15_000,
  });

  const invalidateFinance = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['finance-workspace'] }),
      queryClient.invalidateQueries({ queryKey: ['finance-workspace-year'] }),
      queryClient.invalidateQueries({ queryKey: ['finance-overview'] }),
      queryClient.invalidateQueries({ queryKey: ['finance-pnl'] }),
      queryClient.invalidateQueries({ queryKey: ['finance-transactions'] }),
      queryClient.invalidateQueries({ queryKey: ['finance-cash-accounts'] }),
      queryClient.invalidateQueries({ queryKey: ['cash-forecast'] }),
      queryClient.invalidateQueries({ queryKey: ['finance-receivables'] }),
      queryClient.invalidateQueries({ queryKey: ['csca-students'] }),
      queryClient.invalidateQueries({ queryKey: ['bank-reconciliation'] }),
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

  const handleApplyBankMatch = async (item: BankReconciliationItemDto) => {
    if (!online || actionBusyId || !item.matchedEntityType || !item.matchedEntityId) return;
    setBanner(null);
    setActionBusyId(item.bankTransactionId);
    try {
      const res = await bffApi.applyBankMatch(item.bankTransactionId, {
        targetEntityType: item.matchedEntityType,
        targetEntityId: item.matchedEntityId,
        notes: `Đối soát nhanh trên PWA (${item.referenceCode})`,
      });
      await invalidateFinance();
      setBanner({ type: 'success', text: res.message || 'Đã áp dụng đối soát giao dịch SePay.' });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể áp dụng đối soát giao dịch.',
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
    return [...areas].sort((a, b) => {
      if (a.areaCode === 'TECHNOLOGY_EDUCATION') return -1;
      if (b.areaCode === 'TECHNOLOGY_EDUCATION') return 1;
      return a.areaName.localeCompare(b.areaName, 'vi');
    });
  }, [overviewQuery.data?.areas]);

  const areaDonutSlices = useMemo<DonutSlice[]>(() => {
    return sortedAreas
      .filter((a) => a.totalIncome > 0)
      .map((a) => ({
        label: a.areaName,
        value: a.totalIncome,
        color: a.areaCode === 'TECHNOLOGY_EDUCATION' ? '#14b8a6' : '#f59e0b',
        formattedValue: formatVnd(a.totalIncome),
      }));
  }, [sortedAreas]);

  // Filtered ledger transactions + summary
  const filteredTransactions = useMemo(() => {
    const raw = transactionsQuery.data?.items ?? [];
    return raw.filter((tx) => {
      if (selectedCashAccountId && tx.cashAccountId !== selectedCashAccountId) return false;
      if (deferredLedgerSearch) {
        const hay =
          `${tx.description} ${tx.categoryName ?? ''} ${tx.cashAccountName ?? ''} ${tx.referenceTitle ?? ''}`.toLowerCase();
        if (!hay.includes(deferredLedgerSearch)) return false;
      }
      return true;
    });
  }, [transactionsQuery.data?.items, selectedCashAccountId, deferredLedgerSearch]);

  const ledgerSummary = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filteredTransactions) {
      if (tx.transactionType === 'Income') income += tx.amount;
      else expense += tx.amount;
    }
    return { income, expense, net: income - expense, count: filteredTransactions.length };
  }, [filteredTransactions]);

  // Filtered receivables + summary
  const filteredReceivables = useMemo(() => {
    const list = receivablesQuery.data ?? [];
    const nowMs = Date.now();
    const soonMs = nowMs + 7 * 24 * 60 * 60 * 1000;
    const term = receivableSearch.trim().toLowerCase();

    return list
      .filter((r) => {
        if (term) {
          const hay = `${r.studentName} ${r.className}`.toLowerCase();
          if (!hay.includes(term)) return false;
        }
        const dueMs = r.dueDate ? Date.parse(r.dueDate) : Number.NaN;
        const isOverdue =
          r.status !== 'Cancelled' && r.outstandingAmount > 0 && Number.isFinite(dueMs) && dueMs < nowMs;
        const isDueSoon =
          r.status !== 'Cancelled' &&
          r.outstandingAmount > 0 &&
          Number.isFinite(dueMs) &&
          dueMs >= nowMs &&
          dueMs <= soonMs;

        switch (receivableFilter) {
          case 'debt':
            return r.status !== 'Cancelled' && r.outstandingAmount > 0;
          case 'overdue':
            return isOverdue;
          case 'dueSoon':
            return isDueSoon;
          case 'paid':
            return r.status === 'Paid' || (r.status !== 'Cancelled' && r.outstandingAmount <= 0);
          case 'cancelled':
            return r.status === 'Cancelled';
          default:
            return true;
        }
      })
      .sort((a, b) => {
        const da = a.dueDate ? Date.parse(a.dueDate) : Number.MAX_SAFE_INTEGER;
        const db = b.dueDate ? Date.parse(b.dueDate) : Number.MAX_SAFE_INTEGER;
        if (da !== db) return da - db;
        return b.outstandingAmount - a.outstandingAmount;
      });
  }, [receivablesQuery.data, receivableFilter, receivableSearch]);

  const receivablesTotals = useMemo(() => {
    let payable = 0;
    let paid = 0;
    let debt = 0;
    let overdue = 0;
    const nowMs = Date.now();
    for (const r of filteredReceivables) {
      if (r.status === 'Cancelled') continue;
      payable += r.payableAmount;
      paid += r.paidAmount;
      debt += r.outstandingAmount;
      if (r.outstandingAmount > 0 && r.dueDate && Date.parse(r.dueDate) < nowMs) {
        overdue += r.outstandingAmount;
      }
    }
    return { payable, paid, debt, overdue };
  }, [filteredReceivables]);

  // Filtered bank SePay transactions
  const filteredBankItems = useMemo(() => {
    const items = bankReconQuery.data?.items ?? [];
    const term = bankSearch.trim().toLowerCase();
    return items.filter((item) => {
      if (term) {
        const hay =
          `${item.content} ${item.referenceCode} ${item.gateway} ${item.suggestedLabel ?? ''}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      switch (bankFilter) {
        case 'suggested':
          return item.matchStatus === 'SuggestedMatch';
        case 'unmatched':
          return item.matchStatus === 'Unmatched';
        case 'matched':
          return item.matchStatus === 'Matched';
        case 'in':
          return item.transferType === 'in';
        case 'out':
          return item.transferType === 'out';
        default:
          return true;
      }
    });
  }, [bankReconQuery.data?.items, bankFilter, bankSearch]);

  const openReceivableSheet = (rec: StudentReceivableDto, mode: ReceivableActionMode) => {
    const matchedStudent = (studentsForReceivablesQuery.data ?? []).find(
      (s) => s.id === rec.studentId && s.classId === rec.classId,
    );
    const fallbackStudent: CscaStudentDirectoryDto = matchedStudent ?? {
      id: rec.studentId,
      classId: rec.classId,
      studentCode: '',
      studentName: rec.studentName,
      courseTitle: '',
      classCode: '',
      className: rec.className,
      tuitionFee: rec.payableAmount,
      isTrial: false,
      discountAmount: 0,
      payableAmount: rec.payableAmount,
      paidAmount: rec.paidAmount,
      debtAmount: rec.outstandingAmount,
      paymentStatus:
        rec.status === 'Cancelled'
          ? PaymentStatus.Cancelled
          : rec.outstandingAmount <= 0
            ? PaymentStatus.Paid
            : rec.paidAmount > 0
              ? PaymentStatus.Partial
              : PaymentStatus.Pending,
      debtDueDate: rec.dueDate,
      joinedAt: new Date().toISOString(),
    };
    setActiveReceivableAction({ mode, student: fallbackStudent, receivable: rec });
  };

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar__title-wrap">
          <div className="eyebrow">MOLY · TÀI CHÍNH</div>
          <h1 className="app-topbar__title">Tài chính &amp; dòng tiền</h1>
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
        <div
          className="segmented-tabs segmented-tabs--5"
          role="tablist"
          aria-label="Phân mục tài chính"
        >
          {(
            [
              { key: 'report', label: 'Báo cáo', allowed: canViewReports },
              { key: 'ledger', label: 'Thu / Chi', allowed: canViewTx },
              { key: 'receivables', label: 'Công nợ', allowed: canViewReports },
              { key: 'bank', label: 'SePay', allowed: canViewReports },
              { key: 'teachers', label: 'Giáo viên', allowed: canViewReports },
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

        {canViewReports && tab === 'report' && <CashForecastPanel />}

        {/* FLEXIBLE PERIOD FILTER (MONTH / PREV MONTH / CUSTOM MONTH-YEAR / QUARTER / YEAR) */}
        {(tab === 'report' || tab === 'ledger') && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="chip-row" aria-label="Chọn kỳ báo cáo">
              {(
                [
                  { key: 'month', label: 'Tháng này' },
                  { key: 'prevMonth', label: 'Tháng trước' },
                  { key: 'customMonth', label: 'Chọn tháng' },
                  { key: 'quarter', label: 'Quý này' },
                  { key: 'year', label: `Năm ${selectedYear}` },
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

            {(period === 'customMonth' || period === 'year') && (
              <div className="row-2">
                {period === 'customMonth' ? (
                  <label className="field">
                    <select
                      className="field__select"
                      aria-label="Chọn tháng"
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(Number(e.target.value))}
                    >
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                        <option key={m} value={m}>
                          Tháng {String(m).padStart(2, '0')}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <div />
                )}
                <label className="field">
                  <select
                    className="field__select"
                    aria-label="Chọn năm"
                    value={selectedYear}
                    onChange={(e) => {
                      const y = Number(e.target.value);
                      setSelectedYear(y);
                      setChartYear(y);
                    }}
                  >
                    {[now.getFullYear() + 1, now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2].map(
                      (y) => (
                        <option key={y} value={y}>
                          Năm {y}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              </div>
            )}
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

        {/* TAB 1: REPORTS, 12-MONTH CHART, P&L & CASH FLOW FORECAST */}
        {tab === 'report' && (
          <>
            {(workspaceQuery.isLoading || overviewQuery.isLoading) && (
              <div className="skeleton-box" style={{ height: 110 }} />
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
                    <span className="metric-card__label">Số dư theo sổ kỳ báo cáo</span>
                    <span className="metric-card__value" style={{ fontSize: 16 }}>
                      {formatVnd(workspaceQuery.data.currentCash)}
                    </span>
                    <span className="metric-card__sub">
                      {workspaceQuery.data.currentCashIsReconciled
                        ? 'Đã đối khớp quỹ'
                        : 'Đang đối soát'}
                    </span>
                  </div>

                  <button
                    type="button"
                    className="metric-card"
                    onClick={() => setTab('receivables')}
                  >
                    <span className="metric-card__label">Công nợ học viên</span>
                    <span
                      className="metric-card__value"
                      style={{ fontSize: 16, color: 'var(--moly-warning)' }}
                    >
                      {formatVnd(workspaceQuery.data.studentDebt)}
                    </span>
                    <span className="metric-card__sub">
                      {workspaceQuery.data.receivables.filter((r) => r.outstandingAmount > 0).length}{' '}
                      hồ sơ còn nợ →
                    </span>
                  </button>

                  <button
                    type="button"
                    className="metric-card"
                    onClick={() => setTab('teachers')}
                  >
                    <span className="metric-card__label">Công giáo viên chưa trả</span>
                    <span
                      className="metric-card__value"
                      style={{ fontSize: 16, color: 'var(--moly-danger)' }}
                    >
                      {formatVnd(workspaceQuery.data.teacherPayable)}
                    </span>
                    <span className="metric-card__sub">Nguồn công CSCA →</span>
                  </button>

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
                    <span className="metric-card__sub">Theo dòng tiền 12 tháng</span>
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

            {/* 12-MONTH CHART + P&L / AREA DONUT */}
            <div className="responsive-2col">
              <CashFlow12MonthChart
                year={chartYear}
                onYearChange={setChartYear}
                months={workspaceQuery.data?.months ?? []}
                loading={workspaceQuery.isLoading}
                title="Biểu đồ dòng tiền 12 tháng"
              />

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {pnlQuery.data && (
                  <section className="card">
                    <div className="card-heading">
                      <h2 className="card-title">Lãi / Lỗ (P&amp;L) · {range.label}</h2>
                      <span
                        className={`pill ${
                          pnlQuery.data.netProfit >= 0 ? 'pill--success' : 'pill--danger'
                        }`}
                      >
                        Biên {pnlQuery.data.netMarginPercent.toFixed(1)}%
                      </span>
                    </div>
                    <div className="kv-card">
                      <div className="kv-row">
                        <span className="kv-row__label">Doanh thu (511)</span>
                        <span className="kv-row__value">{formatVnd(pnlQuery.data.revenue)}</span>
                      </div>
                      <div className="kv-row">
                        <span className="kv-row__label">Giá vốn (632)</span>
                        <span className="kv-row__value">
                          −{formatVnd(pnlQuery.data.costOfGoodsSold)}
                        </span>
                      </div>
                      <div className="kv-row">
                        <span className="kv-row__label">Chi phí vận hành (642)</span>
                        <span className="kv-row__value">
                          −{formatVnd(pnlQuery.data.operatingExpenses)}
                        </span>
                      </div>
                      <div className="kv-row">
                        <span className="kv-row__label" style={{ fontWeight: 700 }}>
                          Lợi nhuận ròng
                        </span>
                        <span
                          className="kv-row__value"
                          style={{
                            color:
                              pnlQuery.data.netProfit >= 0
                                ? 'var(--moly-success)'
                                : 'var(--moly-danger)',
                            fontSize: 15,
                          }}
                        >
                          {formatVnd(pnlQuery.data.netProfit)}
                        </span>
                      </div>
                    </div>
                  </section>
                )}

                {overviewQuery.data && (
                  <DonutBreakdownChart
                    title={`Tỷ trọng nguồn thu (${range.label})`}
                    centerLabel={formatVnd(overviewQuery.data.companyTotal.totalIncome)}
                    centerSubLabel="Tổng thu"
                    slices={areaDonutSlices}
                    emptyText="Chưa có phát sinh thu trong kỳ."
                  />
                )}
              </div>
            </div>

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

                <div
                  className="kv-card"
                  style={{ background: 'var(--moly-soft)', borderColor: 'var(--moly-border)' }}
                >
                  <div className="kv-row">
                    <span
                      className="kv-row__label"
                      style={{ fontWeight: 700, color: 'var(--moly-text)' }}
                    >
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

            {/* MONTHLY FORECAST & PLANNED CASH MOVEMENTS */}
            {workspaceQuery.data && workspaceQuery.data.months.length > 0 && (
              <section className="card">
                <h2 className="card-title">Chi tiết dòng tiền theo tháng</h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {workspaceQuery.data.months.map((m) => (
                    <div key={`${m.month}-${m.kind}`} className="kv-card">
                      <div className="student-card__top">
                        <span className="card-title">{formatMonthVnFromIso(m.month)}</span>
                        <span className="pill pill--muted">
                          {m.kind === 'Forecast' ? 'Dự báo' : 'Thực tế'}
                        </span>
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

        {/* TAB 2: LEDGER TRANSACTIONS WITH INTERACTIVE CASH ACCOUNTS, SEARCH & PAGINATION */}
        {tab === 'ledger' && (
          <>
            {cashAccountsQuery.data && cashAccountsQuery.data.length > 0 && (
              <section>
                <div className="class-group-header" style={{ paddingBottom: 6 }}>
                  <span>Quỹ &amp; tài khoản tiền (chạm để lọc)</span>
                  {selectedCashAccountId ? (
                    <button
                      type="button"
                      className="text-link-btn"
                      style={{ padding: 0, fontSize: 12 }}
                      onClick={() => setSelectedCashAccountId('')}
                    >
                      Bỏ lọc quỹ
                    </button>
                  ) : (
                    <span>{cashAccountsQuery.data.length} quỹ</span>
                  )}
                </div>
                <div className="cash-accounts-row">
                  {cashAccountsQuery.data.map((acc) => {
                    const active = selectedCashAccountId === acc.id;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        className="cash-account-card"
                        style={{
                          textAlign: 'left',
                          borderColor: active ? 'var(--moly-action)' : undefined,
                          background: active ? 'var(--moly-soft)' : undefined,
                        }}
                        onClick={() => setSelectedCashAccountId(active ? '' : acc.id)}
                      >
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
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            <div className="search-box">
              <input
                type="search"
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder="Tìm diễn giải, học viên, hạng mục hoặc quỹ..."
                aria-label="Tìm giao dịch thu chi"
              />
              {ledgerSearch && (
                <button
                  type="button"
                  className="text-link-btn"
                  onClick={() => setLedgerSearch('')}
                >
                  Xóa
                </button>
              )}
            </div>

            <div className="chip-row" style={{ alignItems: 'center' }}>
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
              <button
                type="button"
                className="text-link-btn"
                style={{ marginLeft: 'auto', fontSize: 12 }}
                onClick={() => setShowAuditModal(true)}
              >
                Nhật ký Audit →
              </button>
            </div>

            <div className="summary-strip">
              <div className="summary-strip__item">
                <span>Thu:</span>
                <strong style={{ color: 'var(--moly-success)' }}>
                  +{formatVnd(ledgerSummary.income)}
                </strong>
              </div>
              <div className="summary-strip__item">
                <span>Chi:</span>
                <strong style={{ color: 'var(--moly-danger)' }}>
                  −{formatVnd(ledgerSummary.expense)}
                </strong>
              </div>
              <div className="summary-strip__item">
                <span>Ròng ({ledgerSummary.count}):</span>
                <strong
                  style={{
                    color: ledgerSummary.net >= 0 ? 'var(--moly-success)' : 'var(--moly-danger)',
                  }}
                >
                  {formatVnd(ledgerSummary.net)}
                </strong>
              </div>
            </div>

            {transactionsQuery.isLoading && (
              <div className="skeleton-box" style={{ height: 90 }} />
            )}

            {transactionsQuery.data && filteredTransactions.length === 0 && (
              <div className="card empty-state">Không có giao dịch phù hợp trong kỳ {range.label}.</div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {filteredTransactions.map((tx) => {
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

            {transactionsQuery.data &&
              transactionsQuery.data.totalCount > transactionsQuery.data.items.length && (
                <button
                  type="button"
                  className="btn btn--neutral btn--full"
                  onClick={() => setLedgerPageSize((s) => s + 50)}
                >
                  Xem thêm ({transactionsQuery.data.totalCount - transactionsQuery.data.items.length}{' '}
                  phiếu nữa)
                </button>
              )}
          </>
        )}

        {/* TAB 3: STUDENT RECEIVABLES (NEW IN FINANCE PAGE) */}
        {tab === 'receivables' && (
          <>
            <div className="search-box">
              <input
                type="search"
                value={receivableSearch}
                onChange={(e) => setReceivableSearch(e.target.value)}
                placeholder="Tìm học viên hoặc lớp công nợ..."
                aria-label="Tìm công nợ học viên"
              />
              {receivableSearch && (
                <button
                  type="button"
                  className="text-link-btn"
                  onClick={() => setReceivableSearch('')}
                >
                  Xóa
                </button>
              )}
            </div>

            <div className="chip-row" aria-label="Lọc công nợ học viên">
              {(
                [
                  { key: 'debt', label: 'Còn nợ' },
                  { key: 'overdue', label: 'Quá hạn' },
                  { key: 'dueSoon', label: 'Hẹn ≤ 7 ngày' },
                  { key: 'paid', label: 'Đã đóng đủ' },
                  { key: 'cancelled', label: 'Đã hủy' },
                  { key: 'all', label: 'Tất cả' },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  className={`chip chip--sm ${receivableFilter === f.key ? 'chip--active' : ''}`}
                  onClick={() => setReceivableFilter(f.key)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="summary-strip">
              <div className="summary-strip__item">
                <span>Đã thu:</span>
                <strong style={{ color: 'var(--moly-success)' }}>
                  {formatVnd(receivablesTotals.paid)}
                </strong>
              </div>
              <div className="summary-strip__item">
                <span>Còn nợ:</span>
                <strong style={{ color: 'var(--moly-warning)' }}>
                  {formatVnd(receivablesTotals.debt)}
                </strong>
              </div>
              {receivablesTotals.overdue > 0 && (
                <div className="summary-strip__item">
                  <span>Quá hạn:</span>
                  <strong style={{ color: 'var(--moly-danger)' }}>
                    {formatVnd(receivablesTotals.overdue)}
                  </strong>
                </div>
              )}
            </div>

            {receivablesQuery.isLoading && <div className="skeleton-box" style={{ height: 90 }} />}

            {!receivablesQuery.isLoading && filteredReceivables.length === 0 && (
              <div className="card empty-state">Không có sổ công nợ nào khớp bộ lọc.</div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {filteredReceivables.map((rec) => {
                const overdue =
                  rec.status !== 'Cancelled' &&
                  rec.outstandingAmount > 0 &&
                  Boolean(rec.dueDate && Date.parse(rec.dueDate) < Date.now());
                return (
                  <div key={rec.id} className="card" style={{ gap: 8 }}>
                    <div className="student-card__top">
                      <div>
                        <span className="student-card__name">{rec.studentName}</span>
                        <div className="student-card__meta">{rec.className}</div>
                      </div>
                      <span
                        className={`pill ${
                          rec.status === 'Cancelled'
                            ? 'pill--muted'
                            : overdue
                              ? 'pill--danger'
                              : rec.outstandingAmount > 0
                                ? 'pill--warning'
                                : 'pill--success'
                        }`}
                      >
                        {overdue ? 'Quá hạn' : rec.statusLabel || rec.status}
                      </span>
                    </div>

                    <div className="kv-card">
                      <div className="kv-row">
                        <span className="kv-row__label">Phải thu / Đã thu</span>
                        <span className="kv-row__value">
                          {formatVnd(rec.payableAmount)} /{' '}
                          <span style={{ color: 'var(--moly-success)' }}>
                            {formatVnd(rec.paidAmount)}
                          </span>
                        </span>
                      </div>
                      <div className="kv-row">
                        <span className="kv-row__label">
                          Còn nợ {rec.dueDate ? `· Hẹn ${formatDateVi(rec.dueDate)}` : ''}
                        </span>
                        <span
                          className="kv-row__value"
                          style={{
                            color:
                              rec.outstandingAmount > 0
                                ? 'var(--moly-warning)'
                                : 'var(--moly-success)',
                          }}
                        >
                          {formatVnd(rec.outstandingAmount)}
                        </span>
                      </div>
                    </div>

                    {canManageTx && rec.status !== 'Cancelled' && (
                      <div className="chip-row">
                        {rec.outstandingAmount > 0 && (
                          <button
                            type="button"
                            className="btn btn--primary btn--sm"
                            disabled={!online}
                            onClick={() => openReceivableSheet(rec, 'receipt')}
                          >
                            Thu tiền
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn--neutral btn--sm"
                          disabled={!online}
                          onClick={() => openReceivableSheet(rec, 'dueDate')}
                        >
                          Hẹn nợ
                        </button>
                        {rec.paidAmount > 0 && (
                          <button
                            type="button"
                            className="btn btn--neutral btn--sm"
                            disabled={!online}
                            onClick={() => openReceivableSheet(rec, 'refund')}
                          >
                            Hoàn tiền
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

        {/* TAB 4: SEPAY REALTIME BANK STATEMENT & 1-TAP RECONCILIATION */}
        {tab === 'bank' && (
          <>
            {bankReconQuery.isLoading && <div className="skeleton-box" style={{ height: 100 }} />}

            {bankReconQuery.data && (
              <section className="metric-grid">
                <div className="metric-card">
                  <span className="metric-card__label">Tiền vào SePay (in)</span>
                  <span
                    className="metric-card__value"
                    style={{ fontSize: 16, color: 'var(--moly-success)' }}
                  >
                    +{formatVnd(bankReconQuery.data.totalIncomingAmount)}
                  </span>
                  <span className="metric-card__sub">{bankReconQuery.data.totalCount} giao dịch</span>
                </div>
                <div className="metric-card">
                  <span className="metric-card__label">Tiền ra SePay (out)</span>
                  <span
                    className="metric-card__value"
                    style={{ fontSize: 16, color: 'var(--moly-danger)' }}
                  >
                    −{formatVnd(bankReconQuery.data.totalOutgoingAmount)}
                  </span>
                  <span className="metric-card__sub">Chuyển khoản đi</span>
                </div>
                <div className="metric-card">
                  <span className="metric-card__label">Gợi ý khớp tự động</span>
                  <span
                    className="metric-card__value"
                    style={{ color: 'var(--moly-warning)' }}
                  >
                    {bankReconQuery.data.suggestedCount}
                  </span>
                  <span className="metric-card__sub">Chạm 1 nút để gạch nợ</span>
                </div>
                <div className="metric-card">
                  <span className="metric-card__label">Đã đối soát</span>
                  <span className="metric-card__value" style={{ color: 'var(--moly-success)' }}>
                    {bankReconQuery.data.matchedCount}
                  </span>
                  <span className="metric-card__sub">
                    Chưa khớp: {bankReconQuery.data.unmatchedCount}
                  </span>
                </div>
              </section>
            )}

            <div className="search-box">
              <input
                type="search"
                value={bankSearch}
                onChange={(e) => setBankSearch(e.target.value)}
                placeholder="Tìm nội dung CK, mã tham chiếu hoặc tên học sinh..."
                aria-label="Tìm sao kê SePay"
              />
            </div>

            <div className="chip-row">
              {(
                [
                  { key: 'all', label: 'Tất cả' },
                  { key: 'suggested', label: 'Gợi ý khớp' },
                  { key: 'in', label: 'Tiền vào (+)' },
                  { key: 'out', label: 'Tiền ra (−)' },
                  { key: 'unmatched', label: 'Chưa khớp' },
                  { key: 'matched', label: 'Đã đối soát' },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  className={`chip chip--sm ${bankFilter === f.key ? 'chip--active' : ''}`}
                  onClick={() => setBankFilter(f.key)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {!bankReconQuery.isLoading && filteredBankItems.length === 0 && (
              <div className="card empty-state">
                Chưa có giao dịch ngân hàng SePay nào khớp bộ lọc.
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {filteredBankItems.map((item) => {
                const isIn = item.transferType === 'in';
                const canApply =
                  canManageTx &&
                  item.matchStatus === 'SuggestedMatch' &&
                  Boolean(item.matchedEntityType && item.matchedEntityId);
                return (
                  <div key={item.bankTransactionId} className="card" style={{ gap: 8 }}>
                    <div className="student-card__top">
                      <div>
                        <span
                          className="student-card__money"
                          style={{
                            fontSize: 16,
                            color: isIn ? 'var(--moly-success)' : 'var(--moly-danger)',
                          }}
                        >
                          {isIn ? '+' : '−'}
                          {formatVnd(item.transferAmount)}
                        </span>
                        <div className="student-card__meta">
                          {formatDateTimeVi(item.transactionDateUtc)} · {item.gateway || 'Bank'} ·{' '}
                          {item.referenceCode}
                        </div>
                      </div>
                      <span
                        className={`pill ${
                          item.matchStatus === 'Matched'
                            ? 'pill--success'
                            : item.matchStatus === 'SuggestedMatch'
                              ? 'pill--warning'
                              : 'pill--muted'
                        }`}
                      >
                        {item.matchStatus === 'Matched'
                          ? 'Đã đối soát'
                          : item.matchStatus === 'SuggestedMatch'
                            ? `Gợi ý ${item.confidenceScore}%`
                            : 'Chưa khớp'}
                      </span>
                    </div>

                    <div
                      style={{
                        fontSize: 13,
                        color: 'var(--moly-text)',
                        wordBreak: 'break-word',
                      }}
                    >
                      {item.content || '(Không có nội dung CK)'}
                    </div>

                    {item.suggestedLabel && (
                      <div className="alert alert--info" style={{ padding: '8px 10px' }}>
                        <span>{item.suggestedLabel}</span>
                      </div>
                    )}

                    {canApply && (
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        disabled={!online || actionBusyId === item.bankTransactionId}
                        onClick={() => handleApplyBankMatch(item)}
                      >
                        {actionBusyId === item.bankTransactionId
                          ? 'Đang gạch nợ...'
                          : '✓ Áp dụng khớp & ghi sổ ngay'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* TAB 5: CSCA TEACHER COSTS, PAYOUT HISTORY & PROOF UPLOAD */}
        {tab === 'teachers' && (
          <>
            <div className="alert alert--info">
              Công giáo viên CSCA đối soát theo buổi dạy, hỗ trợ quét mã VietQR + SePay, upload bill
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
                    const teacherSessions = (
                      workspaceQuery.data?.teacherSessionDetails ?? []
                    ).filter((s) => s.employeeId === t.employeeId);
                    const isExpanded = expandedTeacherId === t.employeeId;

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
                          <div
                            style={{
                              display: 'flex',
                              gap: 4,
                              flexWrap: 'wrap',
                              justifyContent: 'flex-end',
                            }}
                          >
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

                        {teacherSessions.length > 0 && (
                          <div>
                            <button
                              type="button"
                              className="text-link-btn"
                              style={{ padding: 0, fontSize: 12.5 }}
                              onClick={() =>
                                setExpandedTeacherId(isExpanded ? null : t.employeeId)
                              }
                            >
                              {isExpanded
                                ? `Ẩn bảng kê buổi dạy (${teacherSessions.length}) ▲`
                                : `Xem chi tiết ${teacherSessions.length} buổi dạy ▼`}
                            </button>
                            {isExpanded && (
                              <div
                                style={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 6,
                                  marginTop: 8,
                                }}
                              >
                                {teacherSessions.slice(0, 12).map((sess) => (
                                  <div
                                    key={sess.snapshotId}
                                    className="kv-card"
                                    style={{ padding: '8px 10px', gap: 4 }}
                                  >
                                    <div className="student-card__top">
                                      <span style={{ fontWeight: 600, fontSize: 12.5 }}>
                                        {sess.classTitle}
                                      </span>
                                      <span
                                        style={{
                                          fontWeight: 700,
                                          fontSize: 12.5,
                                          color: 'var(--moly-brand)',
                                        }}
                                      >
                                        {formatVnd(sess.accruedAmount)}
                                      </span>
                                    </div>
                                    <div className="student-card__meta" style={{ fontSize: 11.5 }}>
                                      {formatDateVi(sess.startTime)} · {sess.durationHours}h ·{' '}
                                      {sess.status}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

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
      </main>

      {/* FINANCE AUDIT TRAIL MODAL SHEET */}
      {showAuditModal && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Nhật ký tài chính">
          <div className="sheet">
            <div className="sheet__handle" aria-hidden="true" />
            <div className="header-row">
              <h2 className="page-title" style={{ fontSize: 18 }}>
                Nhật ký thao tác ({range.label})
              </h2>
              <button
                type="button"
                className="text-link-btn"
                onClick={() => setShowAuditModal(false)}
              >
                Đóng
              </button>
            </div>
            <div className="search-box">
              <input
                type="search"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Tìm người thao tác, diễn giải hoặc chứng từ..."
              />
            </div>
            {auditQuery.isLoading ? (
              <div className="empty-state">Đang tải lịch sử thao tác...</div>
            ) : (auditQuery.data ?? []).length === 0 ? (
              <div className="empty-state">Không có bản ghi audit trong kỳ {range.label}.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {(auditQuery.data ?? []).map((entry) => (
                  <div key={entry.id} className="kv-card" style={{ gap: 4 }}>
                    <div className="student-card__top">
                      <span style={{ fontWeight: 700, fontSize: 13.5 }}>{entry.actionLabel}</span>
                      <span className="student-card__money">{formatVnd(entry.amount)}</span>
                    </div>
                    <div className="student-card__meta">{entry.description}</div>
                    <div className="student-card__bottom">
                      <span className="student-card__meta">
                        {entry.actor} · {formatDateVi(entry.occurredAt)}
                      </span>
                      <span className="pill pill--muted">
                        {entry.referenceLabel || entry.direction}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeReceivableAction && (
        <ReceivableActionSheet
          key={`${activeReceivableAction.mode}-${activeReceivableAction.receivable.id}`}
          mode={activeReceivableAction.mode}
          student={activeReceivableAction.student}
          finance={resolveReceivableFinancialState(
            activeReceivableAction.student,
            activeReceivableAction.receivable,
          )}
          online={online}
          onClose={() => setActiveReceivableAction(null)}
          onSwitchMode={(next) =>
            setActiveReceivableAction((cur) => (cur ? { ...cur, mode: next } : null))
          }
          onReceivableUpdated={async (_updated, msg) => {
            setActiveReceivableAction(null);
            setBanner({ type: 'success', text: msg });
            await invalidateFinance();
          }}
          onStudentRemoved={async () => {
            setActiveReceivableAction(null);
            await invalidateFinance();
          }}
        />
      )}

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
