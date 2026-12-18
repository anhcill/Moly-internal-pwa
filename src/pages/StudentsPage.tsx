import { useDeferredValue, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BottomNav } from '../components/BottomNav';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import {
  buildBatchOptions,
  CLASS_SUBJECT_OPTIONS,
  getEffectiveSubjectCode,
  normalizeBatchLabel,
} from '../lib/cscaCatalog';
import { buildUniqueStudentProfiles, formatVnd } from '../lib/tuition';
import { PaymentStatus, PERMISSIONS, type CscaStudentDirectoryDto } from '../types/api';

type FilterTab = 'all' | 'overdue' | 'debt' | 'paid' | 'pending' | 'trial' | 'cancelled';
type ViewMode = 'grouped' | 'enrollments';
type SortMode = 'dueAsc' | 'debtDesc' | 'newest' | 'nameAsc';

const FILTER_TABS: readonly { key: FilterTab; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'overdue', label: 'Quá hạn' },
  { key: 'debt', label: 'Còn nợ' },
  { key: 'paid', label: 'Đã đóng' },
  { key: 'pending', label: 'Chưa đóng' },
  { key: 'trial', label: 'Học thử' },
  { key: 'cancelled', label: 'Đã hủy' },
];

function formatShortDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export function StudentsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { hasPermission } = useAuth();
  const canEnroll = hasPermission(PERMISSIONS.CscaStudentsManage);
  const canViewClasses = hasPermission(PERMISSIONS.CscaClassesView);

  const navState = location.state as { initialFilter?: FilterTab } | null;

  const [searchInput, setSearchInput] = useState('');
  const deferredSearch = useDeferredValue(searchInput.trim());
  const [filter, setFilter] = useState<FilterTab>(navState?.initialFilter ?? 'all');
  const [viewMode, setViewMode] = useState<ViewMode>('grouped');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [classIdFilter, setClassIdFilter] = useState<string>('');
  const [subjectFilter, setSubjectFilter] = useState<string>('');
  const [batchFilter, setBatchFilter] = useState<string>('');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [visibleCount, setVisibleCount] = useState(30);

  const studentsQuery = useQuery({
    queryKey: ['csca-students', deferredSearch],
    queryFn: () => bffApi.getStudents(deferredSearch || undefined),
    staleTime: 20_000,
  });

  const classesQuery = useQuery({
    queryKey: ['csca-classes-all'],
    queryFn: () => bffApi.getAllClasses(),
    enabled: canViewClasses,
    staleTime: 30_000,
  });

  const classesById = useMemo(() => {
    const map = new Map<string, (typeof classes)[number]>();
    const classes = classesQuery.data?.items ?? [];
    for (const c of classes) map.set(c.id, c);
    return map;
  }, [classesQuery.data?.items]);

  const batchOptions = useMemo(() => {
    const used = new Set<string>();
    for (const c of classesQuery.data?.items ?? []) {
      const norm = normalizeBatchLabel(c.batch);
      if (norm) used.add(norm);
    }
    return buildBatchOptions([...used]).filter((b) => used.has(b));
  }, [classesQuery.data?.items]);

  const filteredEnrollments = useMemo(() => {
    const items = studentsQuery.data ?? [];
    const nowMs = Date.now();
    const matched = items.filter((s) => {
      if (classIdFilter && s.classId !== classIdFilter) return false;
      const cls = classesById.get(s.classId);
      if (subjectFilter) {
        const effSubj = cls ? getEffectiveSubjectCode(cls) : '';
        if (effSubj !== subjectFilter) return false;
      }
      if (batchFilter) {
        const clsBatch = cls ? normalizeBatchLabel(cls.batch) : '';
        if (clsBatch !== batchFilter) return false;
      }

      const isOverdue =
        !s.isTrial &&
        s.debtAmount > 0 &&
        s.paymentStatus !== PaymentStatus.Cancelled &&
        Boolean(s.debtDueDate && Date.parse(s.debtDueDate) < nowMs);

      switch (filter) {
        case 'overdue':
          return isOverdue;
        case 'debt':
          return !s.isTrial && s.debtAmount > 0 && s.paymentStatus !== PaymentStatus.Cancelled;
        case 'paid':
          return !s.isTrial && s.paymentStatus === PaymentStatus.Paid;
        case 'pending':
          return !s.isTrial && s.paymentStatus === PaymentStatus.Pending;
        case 'trial':
          return s.isTrial;
        case 'cancelled':
          return (
            s.paymentStatus === PaymentStatus.Cancelled ||
            s.paymentStatus === PaymentStatus.Refunded
          );
        default:
          return true;
      }
    });

    return [...matched].sort((a, b) => {
      if (sortMode === 'dueAsc') {
        const da = a.debtDueDate ? Date.parse(a.debtDueDate) : Number.MAX_SAFE_INTEGER;
        const db = b.debtDueDate ? Date.parse(b.debtDueDate) : Number.MAX_SAFE_INTEGER;
        if (da !== db) return da - db;
        return b.debtAmount - a.debtAmount;
      }
      if (sortMode === 'debtDesc') {
        if (b.debtAmount !== a.debtAmount) return b.debtAmount - a.debtAmount;
        return a.studentName.localeCompare(b.studentName, 'vi');
      }
      if (sortMode === 'nameAsc') {
        return a.studentName.localeCompare(b.studentName, 'vi');
      }
      // newest
      return Date.parse(b.joinedAt || '') - Date.parse(a.joinedAt || '');
    });
  }, [studentsQuery.data, filter, classIdFilter, subjectFilter, batchFilter, sortMode, classesById]);

  // Grouped unique student profiles (1 person -> N classes with combined totals)
  const groupedProfiles = useMemo(() => {
    const profiles = buildUniqueStudentProfiles(filteredEnrollments);
    const byKey = new Map<string, CscaStudentDirectoryDto[]>();

    for (const p of profiles) {
      const code = p.studentCode.trim().toUpperCase();
      const rows = filteredEnrollments.filter((row) =>
        code
          ? row.studentCode?.trim().toUpperCase() === code
          : row.id === p.representative.id ||
            (p.enrolledClassIds.includes(row.classId) && row.studentName === p.studentName),
      );
      byKey.set(p.key, rows.length > 0 ? rows : [p.representative]);
    }

    const nowMs = Date.now();
    return profiles
      .map((profile) => {
        const rows = byKey.get(profile.key) ?? [profile.representative];
        let totalPayable = 0;
        let totalPaid = 0;
        let totalDebt = 0;
        let hasOverdue = false;
        let earliestDueMs = Number.MAX_SAFE_INTEGER;
        let latestJoinedMs = 0;

        for (const r of rows) {
          const jms = Date.parse(r.joinedAt || '');
          if (Number.isFinite(jms) && jms > latestJoinedMs) latestJoinedMs = jms;
          if (r.isTrial || r.paymentStatus === PaymentStatus.Cancelled) continue;
          totalPayable += r.payableAmount;
          totalPaid += r.paidAmount;
          totalDebt += r.debtAmount;
          if (r.debtAmount > 0 && r.debtDueDate) {
            const dms = Date.parse(r.debtDueDate);
            if (Number.isFinite(dms)) {
              if (dms < earliestDueMs) earliestDueMs = dms;
              if (dms < nowMs) hasOverdue = true;
            }
          }
        }

        const primaryRow =
          rows.find((r) => !r.isTrial && r.debtAmount > 0) ?? rows[0] ?? profile.representative;

        return {
          profile,
          rows,
          primaryRow,
          totalPayable,
          totalPaid,
          totalDebt,
          hasOverdue,
          earliestDueMs,
          latestJoinedMs,
        };
      })
      .sort((a, b) => {
        if (sortMode === 'dueAsc') {
          if (a.earliestDueMs !== b.earliestDueMs) return a.earliestDueMs - b.earliestDueMs;
          return b.totalDebt - a.totalDebt;
        }
        if (sortMode === 'debtDesc') {
          if (b.totalDebt !== a.totalDebt) return b.totalDebt - a.totalDebt;
          return a.profile.studentName.localeCompare(b.profile.studentName, 'vi');
        }
        if (sortMode === 'nameAsc') {
          return a.profile.studentName.localeCompare(b.profile.studentName, 'vi');
        }
        return b.latestJoinedMs - a.latestJoinedMs;
      });
  }, [filteredEnrollments, sortMode]);

  const totals = useMemo(() => {
    let paid = 0;
    let debt = 0;
    for (const s of filteredEnrollments) {
      if (s.isTrial || s.paymentStatus === PaymentStatus.Cancelled) continue;
      paid += s.paidAmount;
      debt += s.debtAmount;
    }
    return {
      uniqueCount: groupedProfiles.length,
      enrollmentCount: filteredEnrollments.length,
      paid,
      debt,
    };
  }, [filteredEnrollments, groupedProfiles.length]);

  const activeAdvancedCount =
    Number(Boolean(classIdFilter)) +
    Number(Boolean(subjectFilter)) +
    Number(Boolean(batchFilter)) +
    Number(sortMode !== 'newest');

  const visibleEnrollments = filteredEnrollments.slice(0, visibleCount);
  const visibleProfiles = groupedProfiles.slice(0, visibleCount);

  const handleOpenStudent = (student: CscaStudentDirectoryDto) => {
    navigate(`/students/${student.classId}/${student.id}`, {
      state: { student },
    });
  };

  const handleEnrollAnotherClass = (
    e: React.MouseEvent,
    student: CscaStudentDirectoryDto,
  ) => {
    e.stopPropagation();
    navigate('/students/new', {
      state: { prefillStudent: student },
    });
  };

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar__title-wrap">
          <div className="eyebrow">MOLY · CSCA</div>
          <div className="title-with-count">
            <h1 className="app-topbar__title">Học viên</h1>
            <span className="pill pill--soft">
              {viewMode === 'grouped' ? totals.uniqueCount : totals.enrollmentCount}
            </span>
          </div>
        </div>

        {canEnroll && (
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => navigate('/students/new')}
          >
            + Thêm
          </button>
        )}
      </header>

      <main className="page-content">
        <div style={{ display: 'flex', gap: 8 }}>
          <div className="search-box" style={{ flex: 1 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="11" cy="11" r="7" stroke="#526B7A" strokeWidth="2" />
              <path d="m20 20-3.5-3.5" stroke="#526B7A" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setVisibleCount(30);
              }}
              placeholder="Tìm tên, mã CSCA, SĐT, email hoặc lớp..."
              aria-label="Tìm học viên"
            />
            {searchInput && (
              <button
                type="button"
                className="text-link-btn"
                onClick={() => setSearchInput('')}
                aria-label="Xóa từ khóa tìm kiếm"
              >
                Xóa
              </button>
            )}
          </div>
          <button
            type="button"
            className={`btn btn--sm ${activeAdvancedCount > 0 ? 'btn--primary' : 'btn--neutral'}`}
            style={{ minHeight: 46, borderRadius: 14, padding: '0 12px' }}
            onClick={() => setShowAdvanced((v) => !v)}
          >
            Lọc{activeAdvancedCount > 0 ? ` (${activeAdvancedCount})` : ''}
          </button>
        </div>

        {/* VIEW MODE TOGGLE: GROUPED UNIQUE STUDENTS VS PER ENROLLMENT */}
        <div className="segmented-tabs" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <button
            type="button"
            className={`segmented-tabs__item ${viewMode === 'grouped' ? 'segmented-tabs__item--active' : ''}`}
            onClick={() => {
              setViewMode('grouped');
              setVisibleCount(30);
            }}
          >
            <span>Theo học viên</span>
            <span className="segmented-tabs__count">{totals.uniqueCount}</span>
          </button>
          <button
            type="button"
            className={`segmented-tabs__item ${viewMode === 'enrollments' ? 'segmented-tabs__item--active' : ''}`}
            onClick={() => {
              setViewMode('enrollments');
              setVisibleCount(30);
            }}
          >
            <span>Theo lượt lớp</span>
            <span className="segmented-tabs__count">{totals.enrollmentCount}</span>
          </button>
        </div>

        {/* STATUS CHIPS */}
        <div className="chip-row" role="tablist" aria-label="Lọc trạng thái học viên">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={filter === tab.key}
              className={`chip chip--sm ${filter === tab.key ? 'chip--active' : ''}`}
              onClick={() => {
                setFilter(tab.key);
                setVisibleCount(30);
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* ADVANCED FILTER DRAWER */}
        {showAdvanced && (
          <section className="card" style={{ gap: 10 }}>
            <div className="card-heading">
              <span className="card-title">Lọc nâng cao &amp; sắp xếp</span>
              {activeAdvancedCount > 0 && (
                <button
                  type="button"
                  className="text-link-btn"
                  style={{ padding: 0, fontSize: 12 }}
                  onClick={() => {
                    setClassIdFilter('');
                    setSubjectFilter('');
                    setBatchFilter('');
                    setSortMode('newest');
                  }}
                >
                  Đặt lại
                </button>
              )}
            </div>
            <div className="row-2">
              <select
                className="field__select"
                style={{ minHeight: 38, fontSize: 13.5, padding: '6px 10px' }}
                aria-label="Lọc theo môn học"
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
              >
                <option value="">Tất cả môn học</option>
                {CLASS_SUBJECT_OPTIONS.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.label}
                  </option>
                ))}
              </select>

              <select
                className="field__select"
                style={{ minHeight: 38, fontSize: 13.5, padding: '6px 10px' }}
                aria-label="Lọc theo đợt"
                value={batchFilter}
                onChange={(e) => setBatchFilter(e.target.value)}
              >
                <option value="">Tất cả đợt</option>
                {batchOptions.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
            <div className="row-2">
              <select
                className="field__select"
                style={{ minHeight: 38, fontSize: 13.5, padding: '6px 10px' }}
                aria-label="Lọc theo lớp học"
                value={classIdFilter}
                onChange={(e) => setClassIdFilter(e.target.value)}
              >
                <option value="">Tất cả lớp học</option>
                {(classesQuery.data?.items ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </select>

              <select
                className="field__select"
                style={{ minHeight: 38, fontSize: 13.5, padding: '6px 10px' }}
                aria-label="Sắp xếp học viên"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
              >
                <option value="newest">Mới ghi danh</option>
                <option value="dueAsc">Hạn nợ gần nhất</option>
                <option value="debtDesc">Nợ nhiều nhất</option>
                <option value="nameAsc">Tên A → Z</option>
              </select>
            </div>
          </section>
        )}

        {/* SUMMARY STRIP */}
        <div className="summary-strip">
          <div className="summary-strip__item">
            <span>Học viên:</span>
            <strong>
              {totals.uniqueCount} ({totals.enrollmentCount} lớp)
            </strong>
          </div>
          <div className="summary-strip__item">
            <span>Đã thu:</span>
            <strong style={{ color: 'var(--moly-success)' }}>{formatVnd(totals.paid)}</strong>
          </div>
          <div className="summary-strip__item">
            <span>Còn nợ:</span>
            <strong style={{ color: 'var(--moly-warning)' }}>{formatVnd(totals.debt)}</strong>
          </div>
        </div>

        {studentsQuery.isLoading && <div className="skeleton-box" style={{ height: 110 }} />}

        {studentsQuery.isError && (
          <div className="alert alert--danger" role="alert">
            <span>
              {studentsQuery.error instanceof Error
                ? studentsQuery.error.message
                : 'Không thể tải danh sách học viên.'}
            </span>
            <button
              type="button"
              className="btn btn--neutral btn--sm"
              onClick={() => studentsQuery.refetch()}
            >
              Thử lại
            </button>
          </div>
        )}

        {!studentsQuery.isLoading &&
          !studentsQuery.isError &&
          filteredEnrollments.length === 0 && (
            <div className="card empty-state">
              <div style={{ fontWeight: 600, color: 'var(--moly-text)' }}>
                Không có học viên phù hợp
              </div>
              <div style={{ marginTop: 4, fontSize: 12.5 }}>
                Thử đổi bộ lọc hoặc bấm &ldquo;+ Thêm&rdquo; để ghi danh mới.
              </div>
            </div>
          )}

        {/* VIEW 1: GROUPED BY UNIQUE STUDENT */}
        {viewMode === 'grouped' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {visibleProfiles.map((item) => {
              const { profile, rows, primaryRow, totalPaid, totalDebt, hasOverdue } = item;
              return (
                <div
                  key={profile.key}
                  role="button"
                  tabIndex={0}
                  className="student-card"
                  onClick={() => handleOpenStudent(primaryRow)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleOpenStudent(primaryRow);
                    }
                  }}
                >
                  <div className="student-card__top">
                    <span className="student-card__name">{profile.studentName}</span>
                    {hasOverdue ? (
                      <span className="pill pill--danger">Quá hạn nợ</span>
                    ) : totalDebt > 0 ? (
                      <span className="pill pill--warning">Còn nợ</span>
                    ) : rows.every((r) => r.isTrial) ? (
                      <span className="pill pill--trial">Học thử</span>
                    ) : (
                      <span className="pill pill--success">Đã đóng đủ</span>
                    )}
                  </div>

                  <div className="student-card__meta">
                    {profile.studentCode || 'Chưa có mã'}
                    {profile.phoneNumber ? ` · ${profile.phoneNumber}` : ''}
                    {profile.email ? ` · ${profile.email}` : ''}
                  </div>

                  {/* ENROLLED CLASS CHIPS */}
                  <div className="chip-row" style={{ gap: 6, paddingTop: 2 }}>
                    {rows.map((r) => (
                      <span
                        key={r.id}
                        className={`pill ${
                          r.isTrial
                            ? 'pill--trial'
                            : r.debtAmount > 0
                              ? 'pill--warning'
                              : 'pill--soft'
                        }`}
                        style={{ padding: '2px 8px', fontSize: 11 }}
                      >
                        {r.classCode}
                        {r.debtAmount > 0 && !r.isTrial ? ` (nợ)` : ''}
                      </span>
                    ))}
                  </div>

                  <div className="student-card__bottom">
                    <span className="student-card__meta">
                      {rows.length} lớp · Đã thu {formatVnd(totalPaid)}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span
                        className="student-card__money"
                        style={{
                          color:
                            totalDebt > 0
                              ? hasOverdue
                                ? 'var(--moly-danger)'
                                : 'var(--moly-warning)'
                              : 'var(--moly-success)',
                        }}
                      >
                        {totalDebt > 0 ? `Nợ ${formatVnd(totalDebt)}` : formatVnd(totalPaid)}
                      </span>
                      {canEnroll && (
                        <button
                          type="button"
                          className="chip chip--sm chip--preset-active"
                          style={{ minHeight: 28, padding: '3px 9px', fontSize: 11.5 }}
                          onClick={(e) => handleEnrollAnotherClass(e, primaryRow)}
                        >
                          + Lớp
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* VIEW 2: FLAT PER-ENROLLMENT LIST */}
        {viewMode === 'enrollments' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {visibleEnrollments.map((s) => {
              const dueStr = formatShortDate(s.debtDueDate);
              const hasDebt = !s.isTrial && s.debtAmount > 0;
              const isOverdue =
                hasDebt && Boolean(s.debtDueDate && Date.parse(s.debtDueDate) < Date.now());
              const moneyColor = s.isTrial
                ? 'var(--moly-muted)'
                : hasDebt
                  ? isOverdue || s.paymentStatus === PaymentStatus.Pending
                    ? 'var(--moly-danger)'
                    : 'var(--moly-warning)'
                  : 'var(--moly-success)';

              return (
                <div
                  key={s.id}
                  role="button"
                  tabIndex={0}
                  className="student-card"
                  onClick={() => handleOpenStudent(s)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleOpenStudent(s);
                    }
                  }}
                >
                  <div className="student-card__top">
                    <span className="student-card__name">{s.studentName}</span>
                    {isOverdue ? (
                      <span className="pill pill--danger">Quá hạn {dueStr}</span>
                    ) : (
                      <StatusBadge status={s.paymentStatus} isTrial={s.isTrial} />
                    )}
                  </div>

                  <div className="student-card__meta">
                    {s.studentCode || 'Chưa có mã'} · {s.classCode}
                    {s.className ? ` · ${s.className}` : ''}
                  </div>

                  <div className="student-card__bottom">
                    <span className="student-card__meta">
                      {s.isTrial
                        ? 'Lớp học thử miễn phí'
                        : hasDebt
                          ? `Đã đóng ${formatVnd(s.paidAmount)}${dueStr ? ` · Hẹn ${dueStr}` : ''}`
                          : `Phải thu ${formatVnd(s.payableAmount)}`}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="student-card__money" style={{ color: moneyColor }}>
                        {s.isTrial
                          ? '0 ₫'
                          : hasDebt
                            ? `Nợ ${formatVnd(s.debtAmount)}`
                            : formatVnd(s.paidAmount)}
                      </span>
                      {canEnroll && (
                        <button
                          type="button"
                          className="chip chip--sm chip--preset-active"
                          style={{ minHeight: 28, padding: '3px 9px', fontSize: 11.5 }}
                          onClick={(e) => handleEnrollAnotherClass(e, s)}
                        >
                          + Lớp
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {(viewMode === 'grouped' ? groupedProfiles.length : filteredEnrollments.length) >
          visibleCount && (
          <button
            type="button"
            className="btn btn--neutral btn--full"
            onClick={() => setVisibleCount((c) => c + 30)}
          >
            Xem thêm (
            {(viewMode === 'grouped' ? groupedProfiles.length : filteredEnrollments.length) -
              visibleCount}{' '}
            hồ sơ)
          </button>
        )}
      </main>
      <BottomNav />
    </>
  );
}
