import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BottomNav } from '../components/BottomNav';
import { CashFlow12MonthChart } from '../components/charts/CashFlow12MonthChart';
import { DonutBreakdownChart, type DonutSlice } from '../components/charts/DonutBreakdownChart';
import { useOnlineStatus } from '../components/OfflineBanner';
import { ReceivableActionSheet } from '../components/ReceivableActionSheet';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { bffApi } from '../lib/apiClient';
import {
  getEffectiveSubjectCode,
  getSubjectOption,
  normalizeBatchLabel,
} from '../lib/cscaCatalog';
import {
  buildUniqueStudentProfiles,
  formatVnd,
  getClassCategory,
  resolveReceivableFinancialState,
  sortClassesNewestFirst,
} from '../lib/tuition';
import {
  PaymentStatus,
  PERMISSIONS,
  type CscaStudentDirectoryDto,
} from '../types/api';

function formatShortDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function HomePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnlineStatus();
  const { user, hasPermission } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const canViewStudents = hasPermission(PERMISSIONS.EdTechCustomersView);
  const canViewClasses = hasPermission(PERMISSIONS.CscaClassesView);
  const canEnroll = hasPermission(PERMISSIONS.CscaStudentsManage);
  const canViewFinance = hasPermission(PERMISSIONS.FinanceReportsView);
  const canManageFinance = hasPermission(PERMISSIONS.FinanceTransactionsManage);
  const canViewStaff = hasPermission(PERMISSIONS.EmployeesView);
  const canViewPayroll =
    hasPermission(PERMISSIONS.PayrollViewAll) || hasPermission(PERMISSIONS.PayrollViewPersonal);
  const canViewOperations =
    hasPermission(PERMISSIONS.InterviewCustomersView) ||
    hasPermission(PERMISSIONS.QuestionsView) ||
    hasPermission(PERMISSIONS.InternalCustomersView) ||
    hasPermission(PERMISSIONS.InternalResourcesView);
  const canViewSystemSync =
    hasPermission(PERMISSIONS.SystemSyncView) || hasPermission(PERMISSIONS.DeadLettersManage);

  const now = new Date();
  const [chartYear, setChartYear] = useState<number>(now.getFullYear());
  const [donutMode, setDonutMode] = useState<'subjects' | 'areas'>('subjects');
  const [showUtilities, setShowUtilities] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [quickCollectStudent, setQuickCollectStudent] = useState<CscaStudentDirectoryDto | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const monthRange = useMemo(() => {
    const y = now.getFullYear();
    const m = now.getMonth();
    return {
      from: new Date(Date.UTC(y, m, 1)).toISOString(),
      to: new Date(Date.UTC(y, m + 1, 0, 23, 59, 59)).toISOString(),
      label: `Tháng ${String(m + 1).padStart(2, '0')}/${y}`,
    };
  }, [now.getFullYear(), now.getMonth()]);

  const yearStartIso = useMemo(() => new Date(Date.UTC(chartYear, 0, 1)).toISOString(), [chartYear]);

  const studentsQuery = useQuery({
    queryKey: ['csca-students', ''],
    queryFn: () => bffApi.getStudents(),
    enabled: canViewStudents,
    staleTime: 20_000,
  });

  const classesQuery = useQuery({
    queryKey: ['csca-classes-all'],
    queryFn: () => bffApi.getAllClasses(),
    enabled: canViewClasses,
    staleTime: 20_000,
  });

  const financeWorkspaceQuery = useQuery({
    queryKey: ['finance-workspace-year', chartYear],
    queryFn: () => bffApi.getFinanceWorkspace({ from: yearStartIso, horizonMonths: 12 }),
    enabled: canViewFinance,
    staleTime: 20_000,
  });

  const financeMonthOverviewQuery = useQuery({
    queryKey: ['finance-overview-home-month', monthRange.from],
    queryFn: () => bffApi.getFinanceOverview({ from: monthRange.from, to: monthRange.to }),
    enabled: canViewFinance,
    staleTime: 20_000,
  });

  const receivablesQuery = useQuery({
    queryKey: ['finance-receivables'],
    queryFn: () => bffApi.getReceivables(),
    enabled: canViewFinance && canManageFinance,
    staleTime: 20_000,
  });

  const notificationsQuery = useQuery({
    queryKey: ['notifications-home'],
    queryFn: () => bffApi.getNotifications({ unreadOnly: true, limit: 5 }),
    staleTime: 30_000,
  });

  const students = studentsQuery.data ?? [];
  const classes = useMemo(
    () => sortClassesNewestFirst(classesQuery.data?.items ?? []),
    [classesQuery.data?.items],
  );

  const metrics = useMemo(() => {
    const activeEnrollments = students.filter((s) => s.paymentStatus !== PaymentStatus.Cancelled);
    const uniqueStudents = buildUniqueStudentProfiles(activeEnrollments);
    const debtEnrollments = activeEnrollments.filter((s) => !s.isTrial && s.debtAmount > 0);
    const totalDebt = debtEnrollments.reduce((acc, s) => acc + s.debtAmount, 0);
    const activeClasses = classes.filter((c) => c.status === 'Active');
    const liveCount = activeClasses.filter((c) => getClassCategory(c) === 'live').length;
    const recordCount = activeClasses.filter((c) => getClassCategory(c) === 'recording').length;
    const trialCount = activeClasses.filter((c) => getClassCategory(c) === 'trial').length;

    const nowMs = Date.now();
    let overdueCount = 0;
    const prioritizedDebts = [...debtEnrollments]
      .sort((a, b) => {
        const da = a.debtDueDate ? Date.parse(a.debtDueDate) : Number.MAX_SAFE_INTEGER;
        const db = b.debtDueDate ? Date.parse(b.debtDueDate) : Number.MAX_SAFE_INTEGER;
        if (da !== db) return da - db;
        return b.debtAmount - a.debtAmount;
      })
      .map((s) => {
        const overdue = Boolean(s.debtDueDate && Date.parse(s.debtDueDate) < nowMs);
        if (overdue) overdueCount += 1;
        return { student: s, overdue };
      })
      .slice(0, 5);

    // Subject student breakdown for Donut chart
    const subjectCounts = new Map<string, { label: string; count: number; color: string }>();
    for (const cls of activeClasses) {
      const code = getEffectiveSubjectCode(cls);
      const opt = getSubjectOption(code);
      const prev = subjectCounts.get(opt.code) ?? {
        label: opt.shortLabel,
        count: 0,
        color: opt.accentHex,
      };
      prev.count += cls.studentCount;
      subjectCounts.set(opt.code, prev);
    }

    const subjectSlices: DonutSlice[] = [...subjectCounts.values()].map((item) => ({
      label: item.label,
      value: item.count,
      color: item.color,
      formattedValue: `${item.count} lượt`,
    }));

    return {
      uniqueStudentCount: uniqueStudents.length,
      enrollmentCount: activeEnrollments.length,
      debtCount: debtEnrollments.length,
      overdueCount,
      totalDebt,
      activeClassCount: activeClasses.length,
      liveCount,
      recordCount,
      trialCount,
      prioritizedDebts,
      recentClasses: activeClasses.slice(0, 5),
      subjectSlices,
      totalActiveEnrolledInClasses: activeClasses.reduce((sum, c) => sum + c.studentCount, 0),
    };
  }, [students, classes]);

  const areaSlices = useMemo<DonutSlice[]>(() => {
    const areas = financeMonthOverviewQuery.data?.areas ?? [];
    return areas
      .filter((a) => a.totalIncome > 0)
      .map((a) => ({
        label: a.areaName,
        value: a.totalIncome,
        color: a.areaCode === 'TECHNOLOGY_EDUCATION' ? '#14b8a6' : '#f59e0b',
        formattedValue: formatVnd(a.totalIncome),
      }));
  }, [financeMonthOverviewQuery.data?.areas]);

  const handleRefreshAll = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['csca-students'] }),
        queryClient.invalidateQueries({ queryKey: ['csca-classes-all'] }),
        queryClient.invalidateQueries({ queryKey: ['finance-workspace-year'] }),
        queryClient.invalidateQueries({ queryKey: ['finance-overview-home-month'] }),
        queryClient.invalidateQueries({ queryKey: ['finance-receivables'] }),
        queryClient.invalidateQueries({ queryKey: ['notifications-home'] }),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const quickCollectReceivable = useMemo(() => {
    if (!quickCollectStudent || !receivablesQuery.data) return null;
    return (
      receivablesQuery.data.find(
        (r) => r.studentId === quickCollectStudent.id && r.classId === quickCollectStudent.classId,
      ) ?? null
    );
  }, [quickCollectStudent, receivablesQuery.data]);

  const quickCollectFinance = useMemo(
    () =>
      quickCollectStudent
        ? resolveReceivableFinancialState(quickCollectStudent, quickCollectReceivable)
        : null,
    [quickCollectStudent, quickCollectReceivable],
  );

  const monthIncome = financeMonthOverviewQuery.data?.companyTotal.totalIncome ?? 0;
  const monthExpense = financeMonthOverviewQuery.data?.companyTotal.totalExpense ?? 0;
  const monthNet = financeMonthOverviewQuery.data?.companyTotal.netCashFlow ?? 0;
  const currentCash = financeWorkspaceQuery.data?.currentCash ?? 0;
  const teacherPayable = financeWorkspaceQuery.data?.teacherPayable ?? 0;
  const studentDebtDisplay = financeWorkspaceQuery.data?.studentDebt ?? metrics.totalDebt;

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar__title-wrap">
          <div className="eyebrow">MOLY · {user?.companyName || 'ĐIỀU HÀNH'}</div>
          <h1 className="app-topbar__title">Xin chào, {user?.fullName || user?.username}</h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
            aria-label="Đổi giao diện Sáng / Tối"
          >
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={refreshing || !online}
            onClick={handleRefreshAll}
            title="Làm mới số liệu"
            aria-label="Làm mới số liệu"
          >
            {refreshing ? '…' : '↻'}
          </button>
          {canEnroll && (
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => navigate('/students/new')}
            >
              + Ghi danh
            </button>
          )}
        </div>
      </header>

      <main className="page-content">
        {feedbackBanner && (
          <div className="alert alert--success" role="status">
            <span>{feedbackBanner}</span>
          </div>
        )}

        {/* HERO MONEY GLANCE CARD */}
        {canViewFinance && (
          <section className="hero-money-card" aria-label="Tổng quan tài chính nhanh">
            <div className="header-row">
              <div>
                <div className="hero-money-card__label">Quỹ tiền hiện tại · {monthRange.label}</div>
                <div className="hero-money-card__balance">
                  {financeWorkspaceQuery.isLoading ? 'Đang tải...' : formatVnd(currentCash)}
                </div>
              </div>
              <button
                type="button"
                className="btn btn--sm"
                style={{ background: 'rgba(255,255,255,0.18)', color: '#ffffff' }}
                onClick={() => navigate('/finance')}
              >
                Chi tiết tiền →
              </button>
            </div>

            <div className="hero-money-grid">
              <button
                type="button"
                className="hero-money-stat"
                onClick={() => navigate('/finance', { state: { initialTab: 'ledger' } })}
              >
                <span className="hero-money-stat__label">Thực thu tháng</span>
                <span className="hero-money-stat__val" style={{ color: '#5eead4' }}>
                  +{formatVnd(monthIncome)}
                </span>
              </button>

              <button
                type="button"
                className="hero-money-stat"
                onClick={() => navigate('/finance', { state: { initialTab: 'ledger' } })}
              >
                <span className="hero-money-stat__label">Thực chi tháng</span>
                <span className="hero-money-stat__val" style={{ color: '#fcd34d' }}>
                  −{formatVnd(monthExpense)}
                </span>
              </button>

              <button
                type="button"
                className="hero-money-stat"
                onClick={() => navigate('/finance', { state: { initialTab: 'receivables' } })}
              >
                <span className="hero-money-stat__label">Công nợ học viên</span>
                <span className="hero-money-stat__val" style={{ color: '#fde68a' }}>
                  {formatVnd(studentDebtDisplay)}
                </span>
              </button>

              <button
                type="button"
                className="hero-money-stat"
                onClick={() => navigate('/finance', { state: { initialTab: 'teachers' } })}
              >
                <span className="hero-money-stat__label">
                  Ròng {monthNet >= 0 ? 'dương' : 'âm'} · Công GV
                </span>
                <span className="hero-money-stat__val">
                  {formatVnd(teacherPayable)}
                </span>
              </button>
            </div>
          </section>
        )}

        {/* OPERATIONAL ALERTS BANNER */}
        {(notificationsQuery.data?.unreadCount ?? 0) > 0 && (
          <section className="card" style={{ gap: 8, borderColor: 'var(--moly-warning)' }}>
            <div className="card-heading">
              <h2 className="card-title">
                Cảnh báo vận hành ({notificationsQuery.data!.unreadCount} mới)
              </h2>
              <button
                type="button"
                className="text-link-btn"
                onClick={async () => {
                  await bffApi.markAllNotificationsRead();
                  void notificationsQuery.refetch();
                }}
              >
                Đọc tất cả
              </button>
            </div>
            {(notificationsQuery.data?.items ?? []).slice(0, 3).map((n) => (
              <div key={n.id} className="student-card__meta">
                • <strong>{n.title}</strong>: {n.message}
              </div>
            ))}
          </section>
        )}

        {/* CORE 4 KPI METRICS: STUDENTS, CLASSES, DEBTS, TEACHER PAYABLE */}
        <section className="metric-grid" aria-label="Tổng quan nhanh">
          <button type="button" className="metric-card" onClick={() => navigate('/students')}>
            <span className="metric-card__label">Học viên đang học</span>
            <span className="metric-card__value">{metrics.uniqueStudentCount}</span>
            <span className="metric-card__sub">
              {metrics.enrollmentCount} lượt ghi danh lớp
            </span>
          </button>

          <button type="button" className="metric-card" onClick={() => navigate('/classes')}>
            <span className="metric-card__label">Lớp đang mở</span>
            <span className="metric-card__value">{metrics.activeClassCount}</span>
            <span className="metric-card__sub">
              {metrics.liveCount} LIVE · {metrics.recordCount} Rec · {metrics.trialCount} Thử
            </span>
          </button>

          <button
            type="button"
            className="metric-card"
            onClick={() => navigate('/students', { state: { initialFilter: 'debt' } })}
          >
            <span className="metric-card__label">Học viên còn nợ</span>
            <span className="metric-card__value" style={{ color: 'var(--moly-warning)' }}>
              {metrics.debtCount}
            </span>
            <span className="metric-card__sub">
              {metrics.overdueCount > 0 ? `${metrics.overdueCount} quá hạn đóng` : 'Chưa có quá hạn'}
            </span>
          </button>

          <button
            type="button"
            className="metric-card"
            onClick={() => navigate('/finance', { state: { initialTab: 'bank' } })}
          >
            <span className="metric-card__label">Tổng công nợ HP</span>
            <span
              className="metric-card__value"
              style={{
                fontSize: 16,
                color: studentDebtDisplay > 0 ? 'var(--moly-warning)' : 'var(--moly-success)',
              }}
            >
              {formatVnd(studentDebtDisplay)}
            </span>
            <span className="metric-card__sub">Bấm xem SePay &amp; thu nợ</span>
          </button>
        </section>

        {/* CHARTS SECTION: 12-MONTH CASHFLOW + DONUT BREAKDOWN */}
        {(canViewFinance || canViewClasses) && (
          <div className="responsive-2col">
            {canViewFinance && (
              <CashFlow12MonthChart
                year={chartYear}
                onYearChange={setChartYear}
                months={financeWorkspaceQuery.data?.months ?? []}
                loading={financeWorkspaceQuery.isLoading}
                title="Dòng tiền 12 tháng"
              />
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {canViewFinance && canViewClasses && (
                <div className="chip-row">
                  <button
                    type="button"
                    className={`chip chip--sm ${donutMode === 'subjects' ? 'chip--active' : ''}`}
                    onClick={() => setDonutMode('subjects')}
                  >
                    Cơ cấu theo môn học
                  </button>
                  <button
                    type="button"
                    className={`chip chip--sm ${donutMode === 'areas' ? 'chip--active' : ''}`}
                    onClick={() => setDonutMode('areas')}
                  >
                    Doanh thu theo mảng
                  </button>
                </div>
              )}

              {donutMode === 'areas' && canViewFinance ? (
                <DonutBreakdownChart
                  title={`Doanh thu theo mảng (${monthRange.label})`}
                  centerLabel={formatVnd(monthIncome)}
                  centerSubLabel="Tổng thu"
                  slices={areaSlices}
                  emptyText="Chưa có phát sinh thu trong tháng này."
                />
              ) : (
                <DonutBreakdownChart
                  title="Cơ cấu lượt học theo môn"
                  subtitle="Các lớp CSCA đang hoạt động"
                  centerLabel={String(metrics.totalActiveEnrolledInClasses)}
                  centerSubLabel="lượt học"
                  slices={metrics.subjectSlices}
                  emptyText="Chưa có lớp học nào đang hoạt động."
                />
              )}
            </div>
          </div>
        )}

        {/* PRIORITIZED DEBT FOLLOW-UP WITH 1-TAP COLLECT */}
        {canViewStudents && (
          <section className="card">
            <div className="card-heading">
              <h2 className="card-title">Cần thu học phí / Hạn nợ</h2>
              <button
                type="button"
                className="text-link-btn"
                onClick={() =>
                  navigate(canViewFinance ? '/finance' : '/students', {
                    state: canViewFinance
                      ? { initialTab: 'receivables' }
                      : { initialFilter: 'debt' },
                  })
                }
              >
                Xem tất cả
              </button>
            </div>

            {studentsQuery.isLoading ? (
              <div className="skeleton-box" style={{ height: 74 }} />
            ) : metrics.prioritizedDebts.length === 0 ? (
              <div className="student-card__meta">Không có học viên nào còn nợ học phí.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {metrics.prioritizedDebts.map(({ student: s, overdue }) => {
                  const due = formatShortDate(s.debtDueDate);
                  return (
                    <div
                      key={s.id}
                      role="button"
                      tabIndex={0}
                      className="student-card"
                      style={{ padding: '11px 12px' }}
                      onClick={() =>
                        navigate(`/students/${s.classId}/${s.id}`, { state: { student: s } })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          navigate(`/students/${s.classId}/${s.id}`, { state: { student: s } });
                        }
                      }}
                    >
                      <div className="student-card__top">
                        <span className="student-card__name">{s.studentName}</span>
                        {overdue ? (
                          <span className="pill pill--danger">Quá hạn {due}</span>
                        ) : (
                          <StatusBadge status={s.paymentStatus} isTrial={s.isTrial} />
                        )}
                      </div>
                      <div className="student-card__bottom">
                        <span className="student-card__meta">
                          {s.classCode}
                          {due && !overdue ? ` · Hẹn ${due}` : ''}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span
                            className="student-card__money"
                            style={{ color: 'var(--moly-warning)' }}
                          >
                            Nợ {formatVnd(s.debtAmount)}
                          </span>
                          {canManageFinance && (
                            <button
                              type="button"
                              className="chip chip--sm chip--preset-active"
                              style={{ minHeight: 28, padding: '3px 9px', fontSize: 11.5 }}
                              onClick={(e) => {
                                e.stopPropagation();
                                setQuickCollectStudent(s);
                              }}
                            >
                              Thu nhanh
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* RECENT ACTIVE CLASSES WITH SUBJECT BADGE & COLLECTION PROGRESS */}
        {canViewClasses && (
          <section className="card">
            <div className="card-heading">
              <h2 className="card-title">Lớp đang mở (mới nhất)</h2>
              <button type="button" className="text-link-btn" onClick={() => navigate('/classes')}>
                Xem tất cả
              </button>
            </div>

            {classesQuery.isLoading ? (
              <div className="skeleton-box" style={{ height: 74 }} />
            ) : metrics.recentClasses.length === 0 ? (
              <div className="student-card__meta">Chưa có lớp học nào đang hoạt động.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {metrics.recentClasses.map((cls) => {
                  const cat = getClassCategory(cls);
                  const subj = getSubjectOption(getEffectiveSubjectCode(cls));
                  const batchText = normalizeBatchLabel(cls.batch);
                  const pct =
                    !cls.isTrial && cls.expectedRevenue > 0
                      ? Math.min(100, Math.round((cls.totalRevenue / cls.expectedRevenue) * 100))
                      : 0;
                  return (
                    <button
                      key={cls.id}
                      type="button"
                      className="student-card"
                      style={{ padding: '11px 12px' }}
                      onClick={() => navigate(`/classes/${cls.id}`)}
                    >
                      <div className="student-card__top">
                        <span className="student-card__name">
                          {cls.code} · {cls.name}
                        </span>
                        <span className={`pill pill--${cat}`}>
                          {cat === 'trial'
                            ? 'Học thử'
                            : cat === 'recording'
                              ? cls.recordingContentMode === 'INDEPENDENT'
                                ? 'Rec độc lập'
                                : 'Rec kế thừa'
                              : 'LIVE'}
                        </span>
                      </div>
                      <div className="student-card__bottom">
                        <span
                          className="student-card__meta"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                        >
                          <span
                            className="subject-dot"
                            style={{ backgroundColor: subj.accentHex }}
                          />
                          {subj.shortLabel}
                          {batchText ? ` · ${batchText}` : ''} · {cls.studentCount} HV
                        </span>
                        <span className="student-card__money" style={{ color: 'var(--moly-brand)' }}>
                          {cls.isTrial || cls.tuitionFee <= 0 ? '0 ₫' : formatVnd(cls.tuitionFee)}
                        </span>
                      </div>
                      {!cls.isTrial && cls.expectedRevenue > 0 && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
                          <div className="progress-track" style={{ flex: 1 }}>
                            <div className="progress-fill" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="student-card__meta" style={{ fontSize: 11 }}>
                            Thu {pct}%
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* COLLAPSIBLE SECONDARY UTILITIES (KEEP HOME CLEAN FOR MONEY/CLASSES/STUDENTS) */}
        <section className="card" style={{ gap: 10 }}>
          <button
            type="button"
            className="card-heading"
            style={{ background: 'none', border: 'none', padding: 0, width: '100%' }}
            onClick={() => setShowUtilities((v) => !v)}
          >
            <div style={{ textAlign: 'left' }}>
              <h2 className="card-title">Tiện ích mở rộng</h2>
              <div className="student-card__meta" style={{ marginTop: 2 }}>
                CRM · Nhân sự · Lương HR · Cá nhân · Đồng bộ LMS
              </div>
            </div>
            <span className="pill pill--soft">{showUtilities ? 'Thu gọn ▲' : 'Mở rộng ▼'}</span>
          </button>

          {showUtilities && (
            <div className="row-2" style={{ paddingTop: 4 }}>
              <button
                type="button"
                className="btn btn--neutral btn--sm"
                onClick={() => navigate('/crm')}
              >
                CRM · Phễu Sale
              </button>
              <button
                type="button"
                className="btn btn--neutral btn--sm"
                onClick={() => navigate('/self-service')}
              >
                Cá nhân &amp; Duyệt đơn
              </button>
              {canViewStaff && (
                <button
                  type="button"
                  className="btn btn--neutral btn--sm"
                  onClick={() => navigate('/staff')}
                >
                  Giáo viên &amp; Nhân sự
                </button>
              )}
              {canViewPayroll && (
                <button
                  type="button"
                  className="btn btn--neutral btn--sm"
                  onClick={() => navigate('/payroll')}
                >
                  Lương HR &amp; Chấm công
                </button>
              )}
              {canViewOperations && (
                <button
                  type="button"
                  className="btn btn--neutral btn--sm"
                  onClick={() => navigate('/operations')}
                >
                  Interview &amp; Nội bộ
                </button>
              )}
              {canViewSystemSync && (
                <button
                  type="button"
                  className="btn btn--neutral btn--sm"
                  onClick={() => navigate('/system-sync')}
                >
                  Đồng bộ LMS &amp; DLQ
                </button>
              )}
            </div>
          )}
        </section>
      </main>

      {quickCollectStudent && quickCollectFinance && (
        <ReceivableActionSheet
          key={`quick-rcpt-${quickCollectStudent.id}`}
          mode="receipt"
          student={quickCollectStudent}
          finance={quickCollectFinance}
          online={online}
          onClose={() => setQuickCollectStudent(null)}
          onSwitchMode={() => setQuickCollectStudent(null)}
          onReceivableUpdated={async (_updated, msg) => {
            setQuickCollectStudent(null);
            setFeedbackBanner(msg);
            await handleRefreshAll();
          }}
          onStudentRemoved={() => setQuickCollectStudent(null)}
        />
      )}

      <BottomNav />
    </>
  );
}
