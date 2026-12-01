import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BottomNav } from '../components/BottomNav';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import {
  formatBatchLabel,
  formatVnd,
  getClassCategory,
  sortClassesNewestFirst,
} from '../lib/tuition';
import { PaymentStatus, PERMISSIONS } from '../types/api';

function formatShortDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function HomePage() {
  const navigate = useNavigate();
  const { user, hasPermission } = useAuth();

  const canViewStudents = hasPermission(PERMISSIONS.EdTechCustomersView);
  const canViewClasses = hasPermission(PERMISSIONS.CscaClassesView);
  const canEnroll = hasPermission(PERMISSIONS.CscaStudentsManage);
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

  const studentsQuery = useQuery({
    queryKey: ['csca-students', ''],
    queryFn: () => bffApi.getStudents(),
    enabled: canViewStudents,
    staleTime: 20_000,
  });

  const classesQuery = useQuery({
    queryKey: ['csca-classes'],
    queryFn: () => bffApi.getClasses({ pageSize: 100 }),
    enabled: canViewClasses,
    staleTime: 20_000,
  });

  const students = studentsQuery.data ?? [];
  const classes = useMemo(
    () => sortClassesNewestFirst(classesQuery.data?.items ?? []),
    [classesQuery.data?.items],
  );

  const metrics = useMemo(() => {
    const activeStudents = students.filter((s) => s.paymentStatus !== PaymentStatus.Cancelled);
    const debtStudents = activeStudents.filter((s) => !s.isTrial && s.debtAmount > 0);
    const totalDebt = debtStudents.reduce((acc, s) => acc + s.debtAmount, 0);
    const activeClasses = classes.filter((c) => c.status === 'Active');
    const liveCount = activeClasses.filter((c) => getClassCategory(c) === 'live').length;
    const recordCount = activeClasses.filter((c) => getClassCategory(c) === 'recording').length;

    const nowMs = Date.now();
    const prioritizedDebts = [...debtStudents]
      .sort((a, b) => {
        const da = a.debtDueDate ? Date.parse(a.debtDueDate) : Number.MAX_SAFE_INTEGER;
        const db = b.debtDueDate ? Date.parse(b.debtDueDate) : Number.MAX_SAFE_INTEGER;
        if (da !== db) return da - db;
        return b.debtAmount - a.debtAmount;
      })
      .slice(0, 5)
      .map((s) => ({
        student: s,
        overdue: Boolean(s.debtDueDate && Date.parse(s.debtDueDate) < nowMs),
      }));

    return {
      studentCount: activeStudents.length,
      debtCount: debtStudents.length,
      totalDebt,
      activeClassCount: activeClasses.length,
      liveCount,
      recordCount,
      prioritizedDebts,
      recentClasses: activeClasses.slice(0, 4),
    };
  }, [students, classes]);

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar__title-wrap">
          <div className="eyebrow">MOLY · {user?.companyName || 'QUẢN LÝ'}</div>
          <h1 className="app-topbar__title">Xin chào, {user?.fullName || user?.username}</h1>
        </div>
        {canEnroll && (
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => navigate('/students/new')}
          >
            + Ghi danh
          </button>
        )}
      </header>

      <main className="page-content">
        {/* 2x2 METRICS */}
        <section className="metric-grid" aria-label="Tổng quan nhanh">
          <button type="button" className="metric-card" onClick={() => navigate('/students')}>
            <span className="metric-card__label">Học viên đang học</span>
            <span className="metric-card__value">{metrics.studentCount}</span>
            <span className="metric-card__sub">Chạm để mở danh bạ</span>
          </button>

          <button type="button" className="metric-card" onClick={() => navigate('/classes')}>
            <span className="metric-card__label">Lớp đang mở</span>
            <span className="metric-card__value">{metrics.activeClassCount}</span>
            <span className="metric-card__sub">
              {metrics.liveCount} LIVE · {metrics.recordCount} Record
            </span>
          </button>

          <button type="button" className="metric-card" onClick={() => navigate('/students')}>
            <span className="metric-card__label">Học viên còn nợ</span>
            <span className="metric-card__value" style={{ color: 'var(--moly-warning)' }}>
              {metrics.debtCount}
            </span>
            <span className="metric-card__sub">Cần theo dõi thu tiếp</span>
          </button>

          <button type="button" className="metric-card" onClick={() => navigate('/students')}>
            <span className="metric-card__label">Tổng công nợ</span>
            <span
              className="metric-card__value"
              style={{
                fontSize: 16,
                color: metrics.totalDebt > 0 ? 'var(--moly-warning)' : 'var(--moly-success)',
              }}
            >
              {formatVnd(metrics.totalDebt)}
            </span>
            <span className="metric-card__sub">Theo hồ sơ CSCA</span>
          </button>
        </section>

        {/* PRIORITIZED DEBT FOLLOW-UP */}
        {canViewStudents && (
          <section className="card">
            <div className="card-heading">
              <h2 className="card-title">Cần thu học phí / Hạn nợ</h2>
              <button type="button" className="text-link-btn" onClick={() => navigate('/students')}>
                Xem tất cả
              </button>
            </div>

            {studentsQuery.isLoading ? (
              <div className="student-card__meta">Đang tải dữ liệu công nợ...</div>
            ) : metrics.prioritizedDebts.length === 0 ? (
              <div className="student-card__meta">Không có học viên nào còn nợ học phí.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {metrics.prioritizedDebts.map(({ student: s, overdue }) => {
                  const due = formatShortDate(s.debtDueDate);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className="student-card"
                      style={{ padding: '11px 12px' }}
                      onClick={() =>
                        navigate(`/students/${s.classId}/${s.id}`, { state: { student: s } })
                      }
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
                        <span className="student-card__money" style={{ color: 'var(--moly-warning)' }}>
                          Nợ {formatVnd(s.debtAmount)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* RECENT ACTIVE CLASSES */}
        {canViewClasses && (
          <section className="card">
            <div className="card-heading">
              <h2 className="card-title">Lớp đang mở (mới nhất)</h2>
              <button type="button" className="text-link-btn" onClick={() => navigate('/classes')}>
                Xem tất cả
              </button>
            </div>

            {classesQuery.isLoading ? (
              <div className="student-card__meta">Đang tải danh sách lớp...</div>
            ) : metrics.recentClasses.length === 0 ? (
              <div className="student-card__meta">Chưa có lớp học nào đang hoạt động.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {metrics.recentClasses.map((cls) => {
                  const cat = getClassCategory(cls);
                  const batchText = formatBatchLabel(cls.batch);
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
                          {cat === 'trial' ? 'Học thử' : cat === 'recording' ? 'Record' : 'LIVE'}
                        </span>
                      </div>
                      <div className="student-card__bottom">
                        <span className="student-card__meta">
                          {cls.studentCount} học viên
                          {batchText ? ` · ${batchText}` : ''}
                        </span>
                        <span className="student-card__money" style={{ color: 'var(--moly-brand)' }}>
                          {cls.isTrial || cls.tuitionFee <= 0 ? '0 ₫' : formatVnd(cls.tuitionFee)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* STAFF, PAYROLL, OPERATIONS & LMS SYNC QUICK ENTRIES */}
        {(canViewStaff || canViewPayroll || canViewOperations || canViewSystemSync) && (
          <section className="card" style={{ gap: 10 }}>
            {canViewStaff && (
              <div className="card-heading">
                <div>
                  <h2 className="card-title">Giáo viên & nhân sự</h2>
                  <div className="student-card__meta" style={{ marginTop: 2 }}>
                    Danh bạ, đơn giá theo giờ & phân công giảng dạy CSCA
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => navigate('/staff')}
                >
                  Mở danh bạ
                </button>
              </div>
            )}
            {canViewPayroll && (
              <div
                className="card-heading"
                style={
                  canViewStaff
                    ? { borderTop: '1px solid var(--moly-border)', paddingTop: 10 }
                    : undefined
                }
              >
                <div>
                  <h2 className="card-title">Lương HR & chấm công</h2>
                  <div className="student-card__meta" style={{ marginTop: 2 }}>
                    {hasPermission(PERMISSIONS.PayrollViewAll)
                      ? 'Kỳ lương, đầu việc, duyệt/chi & chấm công tháng'
                      : 'Xem phiếu lương cá nhân đã phát hành'}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => navigate('/payroll')}
                >
                  Mở lương
                </button>
              </div>
            )}
            {canViewOperations && (
              <div
                className="card-heading"
                style={
                  canViewStaff || canViewPayroll
                    ? { borderTop: '1px solid var(--moly-border)', paddingTop: 10 }
                    : undefined
                }
              >
                <div>
                  <h2 className="card-title">EdTech, Interview & Nội bộ</h2>
                  <div className="student-card__meta" style={{ marginTop: 2 }}>
                    Khách Interview, ngân hàng câu hỏi, thuê bao & kho tài liệu
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => navigate('/operations')}
                >
                  Mở mục
                </button>
              </div>
            )}
            {canViewSystemSync && (
              <div
                className="card-heading"
                style={
                  canViewStaff || canViewPayroll || canViewOperations
                    ? { borderTop: '1px solid var(--moly-border)', paddingTop: 10 }
                    : undefined
                }
              >
                <div>
                  <h2 className="card-title">Hệ thống & đồng bộ LMS</h2>
                  <div className="student-card__meta" style={{ marginTop: 2 }}>
                    Mapping khóa học, hàng chờ Outbox, lịch sử & Dead Letter
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => navigate('/system-sync')}
                >
                  Kiểm tra
                </button>
              </div>
            )}
          </section>
        )}
      </main>
      <BottomNav />
    </>
  );
}
