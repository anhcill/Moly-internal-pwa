import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BottomNav } from '../components/BottomNav';
import { QuickCreateClassSheet } from '../components/QuickCreateClassSheet';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import {
  buildBatchOptions,
  CLASS_SUBJECT_OPTIONS,
  getEffectiveSubjectCode,
  getSubjectOption,
  normalizeBatchLabel,
} from '../lib/cscaCatalog';
import {
  formatVnd,
  getClassCategory,
  getClassCategoryLabel,
  sortClassesNewestFirst,
  type ClassCategoryKey,
} from '../lib/tuition';
import { PERMISSIONS } from '../types/api';

type ClassTabKey = 'all' | ClassCategoryKey;

function formatShortDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function ClassesPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();

  const canCreateClass = hasPermission(PERMISSIONS.CscaClassesManage);
  const canCreateCourse = hasPermission(PERMISSIONS.CoursesManage);
  const canViewFinance = hasPermission(PERMISSIONS.FinanceReportsView);

  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<ClassTabKey>('live');
  const [subjectFilter, setSubjectFilter] = useState<string>('');
  const [batchFilter, setBatchFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('Active');
  const [showCreateSheet, setShowCreateSheet] = useState(false);

  const classesQuery = useQuery({
    queryKey: ['csca-classes-all'],
    queryFn: () => bffApi.getAllClasses(),
    staleTime: 20_000,
  });

  const coursesQuery = useQuery({
    queryKey: ['edtech-courses'],
    queryFn: () => bffApi.getCourses(),
    enabled: canCreateClass || canCreateCourse,
    staleTime: 60_000,
  });

  const allClasses = useMemo(
    () => sortClassesNewestFirst(classesQuery.data?.items ?? []),
    [classesQuery.data?.items],
  );

  const batchOptions = useMemo(() => {
    const used = new Set<string>();
    for (const c of allClasses) {
      const normalized = normalizeBatchLabel(c.batch);
      if (normalized) used.add(normalized);
    }
    return buildBatchOptions([...used]).filter((b) => used.has(b));
  }, [allClasses]);

  const baseFiltered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return allClasses.filter((c) => {
      if (statusFilter && c.status !== statusFilter) return false;
      if (batchFilter && normalizeBatchLabel(c.batch) !== batchFilter) return false;
      if (subjectFilter && getEffectiveSubjectCode(c) !== subjectFilter) return false;
      if (!term) return true;
      const subj = getSubjectOption(getEffectiveSubjectCode(c));
      return (
        c.code.toLowerCase().includes(term) ||
        c.name.toLowerCase().includes(term) ||
        c.courseTitle.toLowerCase().includes(term) ||
        c.batch.toLowerCase().includes(term) ||
        subj.label.toLowerCase().includes(term)
      );
    });
  }, [allClasses, search, statusFilter, batchFilter, subjectFilter]);

  const counts = useMemo(() => {
    const res = { all: baseFiltered.length, live: 0, recording: 0, trial: 0 };
    for (const c of baseFiltered) res[getClassCategory(c)] += 1;
    return res;
  }, [baseFiltered]);

  const visibleClasses = useMemo(
    () =>
      activeTab === 'all'
        ? baseFiltered
        : baseFiltered.filter((c) => getClassCategory(c) === activeTab),
    [baseFiltered, activeTab],
  );

  const summary = useMemo(() => {
    let students = 0;
    let collected = 0;
    let debt = 0;
    for (const c of visibleClasses) {
      students += c.studentCount;
      if (!c.isTrial) {
        collected += c.totalRevenue;
        debt += c.debtAmount;
      }
    }
    return { count: visibleClasses.length, students, collected, debt };
  }, [visibleClasses]);

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar__title-wrap">
          <div className="eyebrow">MOLY · CSCA</div>
          <div className="title-with-count">
            <h1 className="app-topbar__title">Lớp học</h1>
            <span className="pill pill--soft">{visibleClasses.length}</span>
          </div>
        </div>
        {(canCreateClass || canCreateCourse) && (
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => setShowCreateSheet(true)}
          >
            + Tạo lớp
          </button>
        )}
      </header>

      <main className="page-content">
        <div className="search-box">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="11" cy="11" r="7" stroke="#526B7A" strokeWidth="2" />
            <path d="m20 20-3.5-3.5" stroke="#526B7A" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm mã lớp, tên lớp, môn học, khóa hoặc đợt..."
            aria-label="Tìm lớp học"
          />
          {search && (
            <button type="button" className="text-link-btn" onClick={() => setSearch('')}>
              Xóa
            </button>
          )}
        </div>

        {/* ROW 1: CLASS TYPE SEGMENTED TABS */}
        <div className="segmented-tabs segmented-tabs--4" role="tablist" aria-label="Danh mục lớp học">
          {(
            [
              { key: 'all', label: 'Tất cả', count: counts.all },
              { key: 'live', label: 'LIVE', count: counts.live },
              { key: 'recording', label: 'Record', count: counts.recording },
              { key: 'trial', label: 'Học thử', count: counts.trial },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              className={`segmented-tabs__item ${
                activeTab === tab.key ? 'segmented-tabs__item--active' : ''
              }`}
              onClick={() => setActiveTab(tab.key)}
            >
              <span>{tab.label}</span>
              <span className="segmented-tabs__count">{tab.count}</span>
            </button>
          ))}
        </div>

        {/* ROW 2: SUBJECT FILTER CHIPS (5 CANONICAL SUBJECTS + GENERAL) */}
        <div className="chip-row" aria-label="Lọc theo môn học">
          <button
            type="button"
            className={`chip chip--sm ${subjectFilter === '' ? 'chip--active' : ''}`}
            onClick={() => setSubjectFilter('')}
          >
            Tất cả môn
          </button>
          {CLASS_SUBJECT_OPTIONS.map((subj) => {
            const active = subjectFilter === subj.code;
            return (
              <button
                key={subj.code}
                type="button"
                className={`chip chip--sm ${active ? 'chip--active' : ''}`}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                onClick={() => setSubjectFilter(active ? '' : subj.code)}
              >
                <span
                  className="subject-dot"
                  style={{ backgroundColor: active ? '#ffffff' : subj.accentHex }}
                />
                <span>{subj.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* ROW 3: BATCH & STATUS FILTERS */}
        <div className="row-2">
          <select
            className="field__select"
            style={{ minHeight: 38, fontSize: 13.5, padding: '6px 10px' }}
            aria-label="Lọc theo đợt tuyển sinh"
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
          >
            <option value="">Tất cả đợt (Tháng/Năm)</option>
            {batchOptions.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <select
            className="field__select"
            style={{ minHeight: 38, fontSize: 13.5, padding: '6px 10px' }}
            aria-label="Lọc theo trạng thái lớp"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="Active">Đang mở</option>
            <option value="Completed">Đã kết thúc</option>
            <option value="">Tất cả trạng thái</option>
          </select>
        </div>

        {/* SUMMARY STRIP */}
        <div className="summary-strip">
          <div className="summary-strip__item">
            <span>Lớp:</span>
            <strong>{summary.count}</strong>
          </div>
          <div className="summary-strip__item">
            <span>Học viên:</span>
            <strong>{summary.students}</strong>
          </div>
          {canViewFinance && (
            <>
              <div className="summary-strip__item">
                <span>Đã thu:</span>
                <strong style={{ color: 'var(--moly-success)' }}>{formatVnd(summary.collected)}</strong>
              </div>
              <div className="summary-strip__item">
                <span>Còn nợ:</span>
                <strong style={{ color: 'var(--moly-warning)' }}>{formatVnd(summary.debt)}</strong>
              </div>
            </>
          )}
        </div>

        {classesQuery.isLoading && <div className="skeleton-box" style={{ height: 110 }} />}

        {classesQuery.isError && (
          <div className="alert alert--danger" role="alert">
            <span>
              {classesQuery.error instanceof Error
                ? classesQuery.error.message
                : 'Không thể tải danh sách lớp học.'}
            </span>
            <button
              type="button"
              className="btn btn--neutral btn--sm"
              onClick={() => classesQuery.refetch()}
            >
              Thử lại
            </button>
          </div>
        )}

        {!classesQuery.isLoading && !classesQuery.isError && visibleClasses.length === 0 && (
          <div className="card empty-state">
            Không có lớp nào phù hợp trong mục{' '}
            {activeTab === 'all' ? 'Tất cả' : getClassCategoryLabel(activeTab)}.
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {visibleClasses.map((cls) => {
            const cat = getClassCategory(cls);
            const subj = getSubjectOption(getEffectiveSubjectCode(cls));
            const batchText = normalizeBatchLabel(cls.batch);
            const startShort = formatShortDate(cls.startDate);
            const endShort = formatShortDate(cls.endDate);
            const pct =
              !cls.isTrial && cls.expectedRevenue > 0
                ? Math.min(100, Math.round((cls.totalRevenue / cls.expectedRevenue) * 100))
                : 0;
            const recordLabel =
              cls.recordingContentMode === 'INDEPENDENT'
                ? 'Rec độc lập'
                : cls.sourceClassCode
                  ? `Rec · ${cls.sourceClassCode}`
                  : 'Rec kế thừa';

            return (
              <button
                key={cls.id}
                type="button"
                className="student-card"
                onClick={() => navigate(`/classes/${cls.id}`)}
              >
                <div className="student-card__top">
                  <span className="student-card__name">
                    {cls.code} · {cls.name}
                  </span>
                  <span className={`pill pill--${cat}`}>
                    {cat === 'trial' ? 'Học thử' : cat === 'recording' ? recordLabel : 'LIVE'}
                  </span>
                </div>

                <div
                  className="student-card__meta"
                  style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}
                >
                  <span
                    className="pill"
                    style={{
                      padding: '2px 8px',
                      fontSize: 11,
                      background: subj.darkBg,
                      color: subj.accentHex,
                    }}
                  >
                    <span className="subject-dot" style={{ backgroundColor: subj.accentHex }} />
                    {subj.shortLabel}
                  </span>
                  {batchText && <span>{batchText}</span>}
                  {startShort && (
                    <span>
                      · {startShort}
                      {endShort ? ` → ${endShort}` : ''}
                    </span>
                  )}
                  {cls.status !== 'Active' && (
                    <span className="pill pill--muted" style={{ padding: '1px 7px', fontSize: 10.5 }}>
                      {cls.status === 'Completed' ? 'Đã xong' : cls.status}
                    </span>
                  )}
                </div>

                {cls.schedule && (
                  <div className="student-card__meta">Lịch: {cls.schedule}</div>
                )}

                <div className="student-card__bottom">
                  <span className="student-card__meta">
                    {cls.studentCount} HV
                    {!cls.isTrial && cls.debtAmount > 0 ? ` · Nợ ${formatVnd(cls.debtAmount)}` : ''}
                    {canViewFinance && !cls.isTrial && cls.netProfit != null
                      ? ` · Lãi ${formatVnd(cls.netProfit)}`
                      : ''}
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
                      Thu {formatVnd(cls.totalRevenue)} ({pct}%)
                    </span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </main>

      {showCreateSheet && (
        <QuickCreateClassSheet
          courses={coursesQuery.data?.items ?? []}
          liveClasses={allClasses.filter((c) => c.classType === 'LIVE' && !c.isTrial)}
          existingClasses={allClasses}
          canCreateClass={canCreateClass}
          canCreateCourse={canCreateCourse}
          onClose={() => setShowCreateSheet(false)}
          onClassCreated={(created) => {
            queryClient.invalidateQueries({ queryKey: ['csca-classes'] });
            queryClient.invalidateQueries({ queryKey: ['csca-classes-all'] });
            setActiveTab(getClassCategory(created));
            navigate(`/classes/${created.id}`);
          }}
          onCourseCreated={() => {
            queryClient.invalidateQueries({ queryKey: ['edtech-courses'] });
          }}
        />
      )}

      <BottomNav />
    </>
  );
}
