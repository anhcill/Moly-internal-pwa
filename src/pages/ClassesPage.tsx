import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BottomNav } from '../components/BottomNav';
import { QuickCreateClassSheet } from '../components/QuickCreateClassSheet';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import {
  formatBatchLabel,
  formatVnd,
  getClassCategory,
  getClassCategoryLabel,
  sortClassesNewestFirst,
  type ClassCategoryKey,
} from '../lib/tuition';
import { PERMISSIONS } from '../types/api';

export function ClassesPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();

  const canCreateClass = hasPermission(PERMISSIONS.CscaClassesManage);
  const canCreateCourse = hasPermission(PERMISSIONS.CoursesManage);

  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<ClassCategoryKey>('live');
  const [showCreateSheet, setShowCreateSheet] = useState(false);

  const classesQuery = useQuery({
    queryKey: ['csca-classes'],
    queryFn: () => bffApi.getClasses({ pageSize: 100 }),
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

  const searched = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return allClasses;
    return allClasses.filter(
      (c) =>
        c.code.toLowerCase().includes(term) ||
        c.name.toLowerCase().includes(term) ||
        c.courseTitle.toLowerCase().includes(term) ||
        c.batch.toLowerCase().includes(term),
    );
  }, [allClasses, search]);

  const counts = useMemo(() => {
    const res: Record<ClassCategoryKey, number> = { live: 0, recording: 0, trial: 0 };
    for (const c of searched) res[getClassCategory(c)] += 1;
    return res;
  }, [searched]);

  const visibleClasses = useMemo(
    () => searched.filter((c) => getClassCategory(c) === activeTab),
    [searched, activeTab],
  );

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar__title-wrap">
          <div className="eyebrow">MOLY · CSCA</div>
          <div className="title-with-count">
            <h1 className="app-topbar__title">Lớp học</h1>
            <span className="pill pill--soft">{searched.length}</span>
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
            placeholder="Tìm mã lớp, tên lớp, khóa học hoặc đợt..."
            aria-label="Tìm lớp học"
          />
          {search && (
            <button type="button" className="text-link-btn" onClick={() => setSearch('')}>
              Xóa
            </button>
          )}
        </div>

        <div className="segmented-tabs" role="tablist" aria-label="Danh mục lớp học">
          {(
            [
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

        {classesQuery.isLoading && <div className="card empty-state">Đang tải danh sách lớp...</div>}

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
            Không có lớp nào trong mục {getClassCategoryLabel(activeTab)}.
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {visibleClasses.map((cls, idx) => {
            const cat = getClassCategory(cls);
            const batchText = formatBatchLabel(cls.batch);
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
                    {cat === 'trial' ? 'Học thử' : cat === 'recording' ? 'Record' : 'LIVE'}
                  </span>
                </div>

                <div className="student-card__meta">
                  {cls.courseTitle}
                  {batchText ? ` · ${batchText}` : ''}
                  {cls.schedule ? ` · ${cls.schedule}` : ''}
                  {idx === 0 ? ' · Mới nhất' : ''}
                </div>

                <div className="student-card__bottom">
                  <span className="student-card__meta">
                    {cls.studentCount} học viên
                    {!cls.isTrial && cls.debtAmount > 0 ? ` · Nợ ${formatVnd(cls.debtAmount)}` : ''}
                  </span>
                  <span className="student-card__money" style={{ color: 'var(--moly-brand)' }}>
                    {cls.isTrial || cls.tuitionFee <= 0 ? '0 ₫' : formatVnd(cls.tuitionFee)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </main>

      {showCreateSheet && (
        <QuickCreateClassSheet
          courses={coursesQuery.data?.items ?? []}
          liveClasses={allClasses.filter((c) => c.classType === 'LIVE' && !c.isTrial)}
          canCreateClass={canCreateClass}
          canCreateCourse={canCreateCourse}
          onClose={() => setShowCreateSheet(false)}
          onClassCreated={(created) => {
            queryClient.invalidateQueries({ queryKey: ['csca-classes'] });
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
