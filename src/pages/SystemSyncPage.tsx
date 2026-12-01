import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BottomNav } from '../components/BottomNav';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import { PERMISSIONS, type LmsCourseMappingDto } from '../types/api';

type SyncTab = 'mappings' | 'outbox' | 'runs' | 'dead-letters';

export default function SystemSyncPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();

  const canViewSync = hasPermission(PERMISSIONS.SystemSyncView);
  const canTriggerSync = hasPermission(PERMISSIONS.SystemSyncTrigger);
  const canManageDeadLetters = hasPermission(PERMISSIONS.DeadLettersManage);

  const [tab, setTab] = useState<SyncTab>('mappings');
  const [outboxFilter, setOutboxFilter] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);

  // Mapping edit sheet
  const [editingMapping, setEditingMapping] = useState<LmsCourseMappingDto | null>(null);
  const [extCourseId, setExtCourseId] = useState('');
  const [lmsCourseId, setLmsCourseId] = useState('');
  const [lmsSlug, setLmsSlug] = useState('');
  const [enableAccess, setEnableAccess] = useState(true);

  const overviewQuery = useQuery({
    queryKey: ['lms-overview'],
    queryFn: () => bffApi.getLmsOverview(),
    enabled: canViewSync,
    staleTime: 15_000,
  });

  const mappingsQuery = useQuery({
    queryKey: ['lms-course-mappings'],
    queryFn: () => bffApi.getLmsCourseMappings(),
    enabled: canViewSync && tab === 'mappings',
    staleTime: 15_000,
  });

  const outboxQuery = useQuery({
    queryKey: ['lms-outbox', outboxFilter],
    queryFn: () => bffApi.getLmsOutbox(outboxFilter || undefined),
    enabled: canViewSync && tab === 'outbox',
    staleTime: 10_000,
  });

  const runsQuery = useQuery({
    queryKey: ['sync-runs'],
    queryFn: () => bffApi.getSyncRuns(),
    enabled: canViewSync && tab === 'runs',
    staleTime: 15_000,
  });

  const deadLettersQuery = useQuery({
    queryKey: ['dead-letters'],
    queryFn: () => bffApi.getDeadLetters(false),
    enabled: canManageDeadLetters && tab === 'dead-letters',
    staleTime: 15_000,
  });

  const refreshSync = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['lms-overview'] }),
      queryClient.invalidateQueries({ queryKey: ['lms-course-mappings'] }),
      queryClient.invalidateQueries({ queryKey: ['lms-outbox'] }),
      queryClient.invalidateQueries({ queryKey: ['sync-runs'] }),
      queryClient.invalidateQueries({ queryKey: ['dead-letters'] }),
    ]);
  };

  const openEditMapping = (m: LmsCourseMappingDto) => {
    setEditingMapping(m);
    setExtCourseId(m.externalCourseId ?? '');
    setLmsCourseId(m.lmsCourseId != null ? String(m.lmsCourseId) : '');
    setLmsSlug(m.lmsCourseSlug ?? m.courseSlug ?? '');
    setEnableAccess(m.status !== 'Disabled');
  };

  const handleSaveMapping = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMapping) return;
    setBusy(true);
    setBanner(null);
    try {
      await bffApi.upsertLmsCourseMapping(editingMapping.courseId, {
        externalCourseId: extCourseId.trim() || null,
        lmsCourseId: lmsCourseId.trim() ? Number(lmsCourseId.trim()) : null,
        lmsCourseSlug: lmsSlug.trim() || null,
        enableAccess,
      });
      setEditingMapping(null);
      setBanner({ type: 'success', text: 'Đã cập nhật mapping khóa học LMS.' });
      await refreshSync();
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể lưu mapping LMS.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDispatchOutbox = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await bffApi.dispatchLmsOutbox(20);
      setBanner({ type: 'success', text: res.message });
      await refreshSync();
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể gửi hàng chờ LMS.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRetryOutbox = async (id: string) => {
    setBusy(true);
    setBanner(null);
    try {
      await bffApi.retryLmsOutbox(id);
      setBanner({ type: 'success', text: 'Đã đưa bản ghi outbox trở lại hàng chờ.' });
      await refreshSync();
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể retry outbox.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRetryDeadLetter = async (id: string) => {
    setBusy(true);
    setBanner(null);
    try {
      await bffApi.retryDeadLetter(id);
      setBanner({ type: 'success', text: 'Đã retry bản ghi Dead Letter.' });
      await refreshSync();
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể retry Dead Letter.',
      });
    } finally {
      setBusy(false);
    }
  };

  const ov = overviewQuery.data;
  const mappings = mappingsQuery.data?.items ?? [];
  const outboxItems = outboxQuery.data?.items ?? [];
  const runs = runsQuery.data?.items ?? [];
  const deadLetters = deadLettersQuery.data?.items ?? [];

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar__left">
          <button
            type="button"
            className="app-topbar__back"
            onClick={() => navigate(-1)}
            aria-label="Quay lại"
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
            <div className="eyebrow">09 · HỆ THỐNG & ĐỒNG BỘ LMS</div>
            <h1 className="app-topbar__title">Đồng bộ CSCA Course LMS</h1>
          </div>
        </div>
        {canTriggerSync && (
          <button
            type="button"
            className="btn btn--primary btn--sm"
            disabled={busy}
            onClick={handleDispatchOutbox}
          >
            {busy ? '...' : 'Gửi Outbox'}
          </button>
        )}
      </header>

      <main className="page-content">
        {!canViewSync && !canManageDeadLetters ? (
          <div className="alert alert--warning">
            Tài khoản hiện tại chưa được cấp quyền theo dõi đồng bộ hệ thống (`Permissions.SystemSync.View`).
          </div>
        ) : (
          <>
            {banner && (
              <div className={`alert alert--${banner.type}`} role="status">
                {banner.text}
              </div>
            )}

            {ov && (
              <section className="metric-grid" aria-label="Sức khỏe đồng bộ LMS">
                <div className="metric-card">
                  <span className="metric-card__label">Khóa đã map LMS</span>
                  <span className="metric-card__value">
                    {ov.mappedCourses}/{ov.totalCourses}
                  </span>
                  <span className="metric-card__sub">{ov.readyCourseMappings} sẵn sàng</span>
                </div>
                <div className="metric-card">
                  <span className="metric-card__label">Quyền học Active</span>
                  <span className="metric-card__value" style={{ color: 'var(--moly-success)' }}>
                    {ov.activeGrants}
                  </span>
                  <span className="metric-card__sub">{ov.activeAccounts} tài khoản LMS</span>
                </div>
                <div className="metric-card">
                  <span className="metric-card__label">Outbox chờ</span>
                  <span className="metric-card__value" style={{ color: 'var(--moly-brand)' }}>
                    {ov.pendingOutbox}
                  </span>
                </div>
                <div className="metric-card">
                  <span className="metric-card__label">Lỗi / Dead Letter</span>
                  <span
                    className="metric-card__value"
                    style={{
                      color:
                        ov.failedOutbox + ov.deadLetterOutbox > 0
                          ? 'var(--moly-danger)'
                          : 'var(--moly-success)',
                    }}
                  >
                    {ov.failedOutbox} / {ov.deadLetterOutbox}
                  </span>
                </div>
              </section>
            )}

            <div className="segmented-tabs" role="tablist" aria-label="Phân mục đồng bộ LMS">
              {canViewSync && (
                <>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'mappings'}
                    className={`segmented-tabs__item ${tab === 'mappings' ? 'segmented-tabs__item--active' : ''}`}
                    onClick={() => setTab('mappings')}
                  >
                    Mapping
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'outbox'}
                    className={`segmented-tabs__item ${tab === 'outbox' ? 'segmented-tabs__item--active' : ''}`}
                    onClick={() => setTab('outbox')}
                  >
                    Outbox
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'runs'}
                    className={`segmented-tabs__item ${tab === 'runs' ? 'segmented-tabs__item--active' : ''}`}
                    onClick={() => setTab('runs')}
                  >
                    Lịch sử
                  </button>
                </>
              )}
              {canManageDeadLetters && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'dead-letters'}
                  className={`segmented-tabs__item ${tab === 'dead-letters' ? 'segmented-tabs__item--active' : ''}`}
                  onClick={() => setTab('dead-letters')}
                >
                  Dead Letter
                </button>
              )}
            </div>

            {/* TAB 1: MAPPINGS */}
            {tab === 'mappings' && canViewSync && (
              mappingsQuery.isLoading ? (
                <div className="card empty-state">Đang tải mapping khóa học LMS...</div>
              ) : mappings.length === 0 ? (
                <div className="card empty-state">Chưa có khóa học nào để liên kết LMS.</div>
              ) : (
                <div className="list-stack">
                  {mappings.map((m) => (
                    <div key={m.courseId} className="card" style={{ padding: '12px 14px', gap: 6 }}>
                      <div className="header-row">
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14.5 }}>{m.courseTitle}</div>
                          <div className="card__hint" style={{ marginTop: 2 }}>
                            {m.classCount} lớp · {m.lmsCourseSlug || m.externalCourseId || 'Chưa map LMS'}
                          </div>
                        </div>
                        <span
                          className={`pill ${m.status === 'Ready' || m.status === 'Synced' ? 'pill--success' : m.lastSyncError ? 'pill--danger' : 'pill--neutral'}`}
                        >
                          {m.status || 'Chưa bật'}
                        </span>
                      </div>
                      {m.lastSyncError && (
                        <div style={{ fontSize: 12, color: 'var(--moly-danger)' }}>{m.lastSyncError}</div>
                      )}
                      {canTriggerSync && (
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            onClick={() => openEditMapping(m)}
                          >
                            Cấu hình mapping
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )
            )}

            {/* TAB 2: OUTBOX */}
            {tab === 'outbox' && canViewSync && (
              <>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[
                    { val: '', label: 'Tất cả' },
                    { val: 'Pending', label: 'Đang chờ' },
                    { val: 'Failed', label: 'Thất bại' },
                    { val: 'DeadLetter', label: 'Dead Letter' },
                  ].map((f) => (
                    <button
                      key={f.val}
                      type="button"
                      className={`chip ${outboxFilter === f.val ? 'chip--active' : ''}`}
                      onClick={() => setOutboxFilter(f.val)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {outboxQuery.isLoading ? (
                  <div className="card empty-state">Đang tải hàng chờ Outbox LMS...</div>
                ) : outboxItems.length === 0 ? (
                  <div className="card empty-state">Hàng chờ Outbox LMS đang sạch.</div>
                ) : (
                  <div className="list-stack">
                    {outboxItems.map((item) => (
                      <div key={item.id} className="card" style={{ padding: '12px 14px', gap: 6 }}>
                        <div className="header-row">
                          <span style={{ fontWeight: 700, fontSize: 13.5 }}>{item.eventType}</span>
                          <span
                            className={`pill ${item.status === 'Published' ? 'pill--success' : item.status === 'Failed' || item.status === 'DeadLetter' ? 'pill--danger' : 'pill--warning'}`}
                          >
                            {item.status}
                          </span>
                        </div>
                        <div className="card__hint">
                          {item.aggregateType} · Thử {item.attemptCount} lần · {item.createdAt.slice(0, 16).replace('T', ' ')}
                        </div>
                        {item.lastError && (
                          <div style={{ fontSize: 12, color: 'var(--moly-danger)' }}>{item.lastError}</div>
                        )}
                        {canTriggerSync && item.status !== 'Published' && (
                          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="btn btn--secondary btn--sm"
                              disabled={busy}
                              onClick={() => handleRetryOutbox(item.id)}
                            >
                              Thử lại
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* TAB 3: SYNC RUNS */}
            {tab === 'runs' && canViewSync && (
              runsQuery.isLoading ? (
                <div className="card empty-state">Đang tải lịch sử đồng bộ...</div>
              ) : runs.length === 0 ? (
                <div className="card empty-state">Chưa có đợt chạy đồng bộ nào.</div>
              ) : (
                <div className="list-stack">
                  {runs.map((run) => (
                    <div key={run.id} className="card" style={{ padding: '12px 14px', gap: 4 }}>
                      <div className="header-row">
                        <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                          {run.sourceSystem} · {run.entityType}
                        </span>
                        <span
                          className={`pill ${run.status === 'Success' ? 'pill--success' : 'pill--danger'}`}
                        >
                          {run.status}
                        </span>
                      </div>
                      <div className="card__hint">
                        Đọc {run.recordsRead} · Ghi {run.recordsWritten} · Bỏ qua {run.recordsSkipped} · Lỗi {run.recordsFailed}
                      </div>
                      {run.errorMessage && (
                        <div style={{ fontSize: 12, color: 'var(--moly-danger)' }}>{run.errorMessage}</div>
                      )}
                    </div>
                  ))}
                </div>
              )
            )}

            {/* TAB 4: DEAD LETTERS */}
            {tab === 'dead-letters' && canManageDeadLetters && (
              deadLettersQuery.isLoading ? (
                <div className="card empty-state">Đang tải danh sách Dead Letter...</div>
              ) : deadLetters.length === 0 ? (
                <div className="card empty-state">Không có bản ghi Dead Letter nào chưa xử lý.</div>
              ) : (
                <div className="list-stack">
                  {deadLetters.map((dl) => (
                    <div key={dl.id} className="card" style={{ padding: '12px 14px', gap: 6 }}>
                      <div className="header-row">
                        <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                          {dl.sourceSystem} · {dl.entityType}
                        </span>
                        <span className="pill pill--danger">Thử {dl.retryCount}x</span>
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--moly-danger)' }}>{dl.errorMessage}</div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          disabled={busy}
                          onClick={() => handleRetryDeadLetter(dl.id)}
                        >
                          Retry
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}
          </>
        )}
      </main>

      {/* Upsert LMS Course Mapping Sheet */}
      {editingMapping && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Cấu hình mapping LMS">
          <div className="sheet">
            <div className="sheet__handle" />
            <div className="header-row">
              <div>
                <h2 className="sheet__title" style={{ margin: 0 }}>
                  Mapping khóa học LMS
                </h2>
                <div className="card__hint" style={{ marginTop: 2 }}>
                  {editingMapping.courseTitle}
                </div>
              </div>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditingMapping(null)}>
                Đóng
              </button>
            </div>
            <form onSubmit={handleSaveMapping} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <label className="field">
                <span className="field__label">LMS Course ID (số)</span>
                <input
                  className="field__input"
                  type="number"
                  value={lmsCourseId}
                  onChange={(e) => setLmsCourseId(e.target.value)}
                  placeholder="Để trống nếu tự tạo"
                />
              </label>
              <label className="field">
                <span className="field__label">LMS Course Slug</span>
                <input
                  className="field__input"
                  value={lmsSlug}
                  onChange={(e) => setLmsSlug(e.target.value)}
                  placeholder="VD: csca-toan-2026"
                />
              </label>
              <label className="field">
                <span className="field__label">External Course ID</span>
                <input
                  className="field__input"
                  value={extCourseId}
                  onChange={(e) => setExtCourseId(e.target.value)}
                />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
                <input
                  type="checkbox"
                  checked={enableAccess}
                  onChange={(e) => setEnableAccess(e.target.checked)}
                />
                <span>Bật đồng bộ & cấp quyền học viên sang LMS</span>
              </label>
              <button type="submit" className="btn btn--primary btn--full" disabled={busy}>
                {busy ? 'Đang lưu...' : 'Lưu mapping LMS'}
              </button>
            </form>
          </div>
        </div>
      )}

      <BottomNav />
    </>
  );
}
