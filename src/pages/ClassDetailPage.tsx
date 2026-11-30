import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useOnlineStatus } from '../components/OfflineBanner';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import {
  formatBatchLabel,
  formatVnd,
  getClassCategory,
  getTodayDateInputValue,
} from '../lib/tuition';
import { PERMISSIONS, type CscaLessonSessionDto } from '../types/api';

type ClassDetailTab = 'students' | 'sessions' | 'schedules';

const DAY_LABELS: Record<number, string> = {
  0: 'Chủ nhật',
  1: 'Thứ 2',
  2: 'Thứ 3',
  3: 'Thứ 4',
  4: 'Thứ 5',
  5: 'Thứ 6',
  6: 'Thứ 7',
};

function formatTimeShort(ts?: string | null): string {
  if (!ts) return '';
  return ts.slice(0, 5);
}

function formatDateVi(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const raw = dateStr.slice(0, 10);
  const parts = raw.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return raw;
}

function getSessionStatusBadge(status: string): { label: string; cls: string } {
  switch (status) {
    case 'Completed':
      return { label: 'Hoàn thành', cls: 'pill--success' };
    case 'Cancelled':
      return { label: 'Đã hủy', cls: 'pill--danger' };
    case 'Rescheduled':
      return { label: 'Đổi lịch', cls: 'pill--warning' };
    default:
      return { label: 'Đã lên lịch', cls: 'pill--soft' };
  }
}

export function ClassDetailPage() {
  const navigate = useNavigate();
  const params = useParams<{ id: string }>();
  const classId = params.id ?? '';
  const queryClient = useQueryClient();
  const online = useOnlineStatus();
  const { hasPermission } = useAuth();

  const canManageClasses = hasPermission(PERMISSIONS.CscaClassesManage);
  const canManageStudents = hasPermission(PERMISSIONS.CscaStudentsManage);

  const [tab, setTab] = useState<ClassDetailTab>('students');
  const [banner, setBanner] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);

  // Sheet states
  const [sheetMode, setSheetMode] = useState<
    null | 'addSchedule' | 'addSession' | 'generateSessions' | 'cancelSession'
  >(null);
  const [targetSession, setTargetSession] = useState<CscaLessonSessionDto | null>(null);
  const [busy, setBusy] = useState(false);

  // Add schedule form
  const [dayOfWeek, setDayOfWeek] = useState(2);
  const [schedStart, setSchedStart] = useState('19:30');
  const [schedEnd, setSchedEnd] = useState('21:30');
  const [schedRoom, setSchedRoom] = useState('');
  const [schedUrl, setSchedUrl] = useState('');

  // Add session form
  const today = useMemo(() => getTodayDateInputValue(), []);
  const [sessDate, setSessDate] = useState(today);
  const [sessStart, setSessStart] = useState('19:30');
  const [sessEnd, setSessEnd] = useState('21:30');
  const [sessNotes, setSessNotes] = useState('');

  // Generate sessions form
  const [genFrom, setGenFrom] = useState(today);
  const [genTo, setGenTo] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });

  // Cancel session form
  const [cancelReason, setCancelReason] = useState('');
  const [shiftCurriculum, setShiftCurriculum] = useState(true);
  const [extendCourse, setExtendCourse] = useState(true);

  const detailQuery = useQuery({
    queryKey: ['csca-class-detail', classId],
    queryFn: () => bffApi.getClassById(classId),
    enabled: Boolean(classId),
    staleTime: 15_000,
  });

  const isRecording = detailQuery.data?.classType?.toUpperCase() === 'RECORDING';

  const sessionsQuery = useQuery({
    queryKey: ['csca-class-sessions', classId],
    queryFn: () => bffApi.getLessonSessions(classId),
    enabled: Boolean(classId && detailQuery.data && !isRecording),
    staleTime: 15_000,
  });

  const detail = detailQuery.data;
  const sessions = sessionsQuery.data ?? [];

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['csca-class-detail', classId] }),
      queryClient.invalidateQueries({ queryKey: ['csca-class-sessions', classId] }),
      queryClient.invalidateQueries({ queryKey: ['csca-classes'] }),
    ]);
  };

  const handleAddSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setBusy(true);
    try {
      await bffApi.addSchedule(classId, {
        dayOfWeek,
        startTime: `${schedStart}:00`,
        endTime: `${schedEnd}:00`,
        room: schedRoom.trim() || null,
        meetingUrl: schedUrl.trim() || null,
      });
      await refreshAll();
      setSheetMode(null);
      setBanner({ type: 'success', text: 'Đã thêm lịch học tuần mới.' });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể thêm lịch tuần.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveSchedule = async (scheduleId: string) => {
    setBanner(null);
    setBusy(true);
    try {
      await bffApi.removeSchedule(classId, scheduleId);
      await refreshAll();
      setBanner({ type: 'success', text: 'Đã xóa lịch học tuần.' });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể xóa lịch tuần.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAddSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setBusy(true);
    try {
      await bffApi.createLessonSession(classId, {
        lessonDate: sessDate,
        startTime: `${sessStart}:00`,
        endTime: `${sessEnd}:00`,
        notes: sessNotes.trim() || null,
        status: 'Scheduled',
        sessionKind: 'Regular',
      });
      await refreshAll();
      setSheetMode(null);
      setSessNotes('');
      setBanner({ type: 'success', text: `Đã tạo buổi học ngày ${formatDateVi(sessDate)}.` });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể tạo buổi học.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateSessions = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setBusy(true);
    try {
      const res = await bffApi.generateLessonSessions(classId, {
        fromDate: genFrom,
        toDate: genTo,
      });
      await refreshAll();
      setSheetMode(null);
      setBanner({ type: 'success', text: res.message });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể sinh buổi học từ lịch tuần.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCancelSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetSession) return;
    if (!cancelReason.trim()) {
      setBanner({ type: 'danger', text: 'Vui lòng nhập lý do hủy buổi học.' });
      return;
    }
    setBanner(null);
    setBusy(true);
    try {
      await bffApi.cancelLessonSession(classId, targetSession.id, {
        reason: cancelReason.trim(),
        shiftCurriculum,
        extendCourse,
      });
      await refreshAll();
      setSheetMode(null);
      setTargetSession(null);
      setCancelReason('');
      setBanner({
        type: 'success',
        text: 'Đã hủy buổi học, loại khỏi lương và cập nhật tiến độ giáo trình.',
      });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể hủy buổi học.',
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
            <button
              type="button"
              className="app-topbar__back"
              onClick={() => navigate('/classes')}
              aria-label="Quay lại"
            >
              ←
            </button>
            <h1 className="app-topbar__title">Chi tiết lớp</h1>
          </div>
        </header>
        <main className="page-content">
          <div className="card empty-state">Đang tải thông tin lớp học...</div>
        </main>
      </>
    );
  }

  if (!detail) {
    return (
      <>
        <header className="app-topbar">
          <div className="app-topbar__left">
            <button
              type="button"
              className="app-topbar__back"
              onClick={() => navigate('/classes')}
              aria-label="Quay lại"
            >
              ←
            </button>
            <h1 className="app-topbar__title">Không tìm thấy lớp</h1>
          </div>
        </header>
        <main className="page-content">
          <div className="card empty-state">Không tìm thấy lớp học này.</div>
        </main>
      </>
    );
  }

  const cat = getClassCategory(detail);
  const batchText = formatBatchLabel(detail.batch);

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar__left">
          <button
            type="button"
            className="app-topbar__back"
            onClick={() => navigate('/classes')}
            aria-label="Quay lại danh sách lớp"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M15 18l-6-6 6-6"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <div className="app-topbar__title-wrap">
            <div className="eyebrow">
              {detail.code}
              {batchText ? ` · ${batchText}` : ''}
            </div>
            <h1 className="app-topbar__title">{detail.name}</h1>
          </div>
        </div>
        <span className={`pill pill--${cat}`}>
          {cat === 'trial' ? 'Học thử' : cat === 'recording' ? 'Record' : 'LIVE'}
        </span>
      </header>

      <main className="page-content">
        {banner && (
          <div
            className={`alert ${banner.type === 'success' ? 'alert--success' : 'alert--danger'}`}
            role="status"
          >
            {banner.text}
          </div>
        )}

        {/* CLASS SUMMARY CARD */}
        <section className="card">
          <div className="kv-card">
            <div className="kv-row">
              <span className="kv-row__label">Khóa học</span>
              <span className="kv-row__value">{detail.courseTitle || '—'}</span>
            </div>
            <div className="kv-row">
              <span className="kv-row__label">Học phí niêm yết</span>
              <span className="kv-row__value">
                {detail.isTrial || detail.tuitionFee <= 0 ? '0 ₫ (Học thử)' : formatVnd(detail.tuitionFee)}
              </span>
            </div>
            {!detail.isTrial && (
              <>
                <div className="kv-row">
                  <span className="kv-row__label">Đã thu / Dự kiến</span>
                  <span className="kv-row__value">
                    {formatVnd(detail.financialSummary.actualRevenue)} /{' '}
                    {formatVnd(detail.financialSummary.expectedRevenue)}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-row__label">Công nợ lớp</span>
                  <span
                    className="kv-row__value"
                    style={{
                      color:
                        detail.financialSummary.debtAmount > 0
                          ? 'var(--moly-warning)'
                          : 'var(--moly-success)',
                    }}
                  >
                    {formatVnd(detail.financialSummary.debtAmount)}
                  </span>
                </div>
              </>
            )}
            {detail.staff.length > 0 && (
              <div className="kv-row">
                <span className="kv-row__label">Giảng viên / Trợ giảng</span>
                <span className="kv-row__value">
                  {detail.staff.map((st) => st.employeeName).join(', ')}
                </span>
              </div>
            )}
            {isRecording && (
              <div className="kv-row">
                <span className="kv-row__label">Nguồn học liệu Record</span>
                <span className="kv-row__value">
                  {detail.recordingContentMode === 'INDEPENDENT'
                    ? detail.curriculumSourceClassCode
                      ? `Độc lập (dùng lại giáo trình ${detail.curriculumSourceClassCode})`
                      : 'Video độc lập'
                    : detail.sourceClassCode
                      ? `Kế thừa LIVE ${detail.sourceClassCode}`
                      : 'Record'}
                </span>
              </div>
            )}
          </div>

          {canManageStudents && (
            <button
              type="button"
              className="btn btn--primary btn--full"
              onClick={() =>
                navigate('/students/new', {
                  state: { defaultClassId: detail.id },
                })
              }
            >
              + Ghi danh học viên vào lớp này
            </button>
          )}
        </section>

        {/* SUB-TABS */}
        {!isRecording ? (
          <div className="segmented-tabs" role="tablist" aria-label="Mục chi tiết lớp">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'students'}
              className={`segmented-tabs__item ${tab === 'students' ? 'segmented-tabs__item--active' : ''}`}
              onClick={() => setTab('students')}
            >
              <span>Học viên</span>
              <span className="segmented-tabs__count">{detail.students.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'sessions'}
              className={`segmented-tabs__item ${tab === 'sessions' ? 'segmented-tabs__item--active' : ''}`}
              onClick={() => setTab('sessions')}
            >
              <span>Buổi học</span>
              <span className="segmented-tabs__count">{sessions.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'schedules'}
              className={`segmented-tabs__item ${tab === 'schedules' ? 'segmented-tabs__item--active' : ''}`}
              onClick={() => setTab('schedules')}
            >
              <span>Lịch tuần</span>
              <span className="segmented-tabs__count">{detail.schedules.length}</span>
            </button>
          </div>
        ) : (
          <div className="alert alert--info">
            Lớp Record không có lịch học tuần, buổi học hoặc điểm danh riêng.
          </div>
        )}

        {/* TAB 1: STUDENTS */}
        {(tab === 'students' || isRecording) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {detail.students.length === 0 ? (
              <div className="card empty-state">Lớp này chưa có học viên nào.</div>
            ) : (
              detail.students.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  className="student-card"
                  onClick={() =>
                    navigate(`/students/${detail.id}/${st.id}`, {
                      state: {
                        student: {
                          ...st,
                          courseTitle: detail.courseTitle,
                          classCode: detail.code,
                          className: detail.name,
                          tuitionFee: detail.tuitionFee,
                          isTrial: detail.isTrial,
                        },
                      },
                    })
                  }
                >
                  <div className="student-card__top">
                    <span className="student-card__name">{st.studentName}</span>
                    <StatusBadge status={st.paymentStatus} isTrial={detail.isTrial} />
                  </div>
                  <div className="student-card__bottom">
                    <span className="student-card__meta">
                      {[st.phoneNumber, st.email].filter(Boolean).join(' · ') || 'Chưa có liên hệ'}
                    </span>
                    <span
                      className="student-card__money"
                      style={{
                        color:
                          !detail.isTrial && st.debtAmount > 0
                            ? 'var(--moly-warning)'
                            : 'var(--moly-success)',
                      }}
                    >
                      {detail.isTrial
                        ? '0 ₫'
                        : st.debtAmount > 0
                          ? `Nợ ${formatVnd(st.debtAmount)}`
                          : formatVnd(st.paidAmount)}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        )}

        {/* TAB 2: SESSIONS & ATTENDANCE */}
        {!isRecording && tab === 'sessions' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {canManageClasses && (
              <div className="row-2">
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  disabled={!online}
                  onClick={() => setSheetMode('addSession')}
                >
                  + Tạo buổi học
                </button>
                <button
                  type="button"
                  className="btn btn--neutral btn--sm"
                  disabled={!online}
                  onClick={() => setSheetMode('generateSessions')}
                >
                  Sinh từ lịch tuần
                </button>
              </div>
            )}

            {sessionsQuery.isLoading ? (
              <div className="card empty-state">Đang tải danh sách buổi học...</div>
            ) : sessions.length === 0 ? (
              <div className="card empty-state">
                Chưa có buổi học nào. Tạo lịch tuần rồi bấm &ldquo;Sinh từ lịch tuần&rdquo; hoặc tạo buổi lẻ.
              </div>
            ) : (
              sessions.map((sess) => {
                const badge = getSessionStatusBadge(sess.status);
                const isCancelled = sess.status === 'Cancelled';
                const isCompleted = sess.status === 'Completed';
                return (
                  <div key={sess.id} className="card" style={{ gap: 8 }}>
                    <div className="student-card__top">
                      <span className="student-card__name">
                        {formatDateVi(sess.lessonDate)} · {formatTimeShort(sess.startTime)} –{' '}
                        {formatTimeShort(sess.endTime)}
                      </span>
                      <span className={`pill ${badge.cls}`}>{badge.label}</span>
                    </div>

                    <div className="student-card__meta">
                      {sess.classroomName ? `Phòng ${sess.classroomName}` : 'Học trực tuyến'}
                      {sess.sessionKind !== 'Regular' ? ` · ${sess.sessionKind}` : ''}
                      {sess.notes ? ` · ${sess.notes}` : ''}
                    </div>

                    {isCancelled && sess.cancelReason && (
                      <div className="student-card__meta" style={{ color: 'var(--moly-danger)' }}>
                        Lý do hủy: {sess.cancelReason}
                      </div>
                    )}

                    {!isCancelled && (
                      <div className="row-2" style={{ marginTop: 2 }}>
                        <button
                          type="button"
                          className="btn btn--primary btn--sm"
                          onClick={() =>
                            navigate(`/classes/${detail.id}/sessions/${sess.id}/attendance`, {
                              state: { classCode: detail.code, session: sess },
                            })
                          }
                        >
                          Điểm danh
                        </button>
                        {canManageClasses && !isCompleted && (
                          <button
                            type="button"
                            className="btn btn--danger btn--sm"
                            disabled={!online}
                            onClick={() => {
                              setTargetSession(sess);
                              setCancelReason('');
                              setSheetMode('cancelSession');
                            }}
                          >
                            Hủy buổi
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 3: WEEKLY SCHEDULES */}
        {!isRecording && tab === 'schedules' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {canManageClasses && (
              <button
                type="button"
                className="btn btn--primary btn--sm btn--full"
                disabled={!online}
                onClick={() => setSheetMode('addSchedule')}
              >
                + Thêm khung lịch tuần
              </button>
            )}

            {detail.schedules.length === 0 ? (
              <div className="card empty-state">Lớp chưa thiết lập lịch tuần cố định.</div>
            ) : (
              detail.schedules.map((sc) => (
                <div key={sc.id} className="card" style={{ gap: 6 }}>
                  <div className="student-card__top">
                    <span className="student-card__name">
                      {DAY_LABELS[sc.dayOfWeek] ?? `Thứ ${sc.dayOfWeek}`} ·{' '}
                      {formatTimeShort(sc.startTime)} – {formatTimeShort(sc.endTime)}
                    </span>
                    {canManageClasses && (
                      <button
                        type="button"
                        className="text-link-btn"
                        style={{ color: 'var(--moly-danger)' }}
                        disabled={busy || !online}
                        onClick={() => handleRemoveSchedule(sc.id)}
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                  <div className="student-card__meta">
                    {[sc.classroomName || sc.room || 'Trực tuyến', sc.notes]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </main>

      {/* BOTTOM SHEETS FOR SCHEDULE / SESSION ACTIONS */}
      {sheetMode && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true">
          <div className="sheet">
            <div className="sheet__handle" aria-hidden="true" />
            <div className="header-row">
              <h2 className="page-title" style={{ fontSize: 19 }}>
                {sheetMode === 'addSchedule'
                  ? 'Thêm lịch học tuần'
                  : sheetMode === 'addSession'
                    ? 'Tạo buổi học mới'
                    : sheetMode === 'generateSessions'
                      ? 'Sinh buổi từ lịch tuần'
                      : 'Hủy buổi học'}
              </h2>
              <button
                type="button"
                className="text-link-btn"
                disabled={busy}
                onClick={() => setSheetMode(null)}
              >
                Đóng
              </button>
            </div>

            {sheetMode === 'addSchedule' && (
              <form onSubmit={handleAddSchedule} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label className="field">
                  <span className="field__label">Thứ trong tuần *</span>
                  <select
                    className="field__select"
                    value={dayOfWeek}
                    onChange={(e) => setDayOfWeek(Number(e.target.value))}
                  >
                    {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                      <option key={d} value={d}>
                        {DAY_LABELS[d]}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="row-2">
                  <label className="field">
                    <span className="field__label">Giờ bắt đầu *</span>
                    <input
                      className="field__input"
                      type="time"
                      value={schedStart}
                      onChange={(e) => setSchedStart(e.target.value)}
                      required
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">Giờ kết thúc *</span>
                    <input
                      className="field__input"
                      type="time"
                      value={schedEnd}
                      onChange={(e) => setSchedEnd(e.target.value)}
                      required
                    />
                  </label>
                </div>
                <label className="field">
                  <span className="field__label">Phòng / Ghi chú</span>
                  <input
                    className="field__input"
                    value={schedRoom}
                    onChange={(e) => setSchedRoom(e.target.value)}
                    placeholder="Để trống nếu học online"
                  />
                </label>
                <label className="field">
                  <span className="field__label">Link phòng học online (nếu có)</span>
                  <input
                    className="field__input"
                    type="url"
                    value={schedUrl}
                    onChange={(e) => setSchedUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </label>
                <button type="submit" className="btn btn--primary btn--full" disabled={busy}>
                  {busy ? 'Đang lưu...' : 'Lưu lịch tuần'}
                </button>
              </form>
            )}

            {sheetMode === 'addSession' && (
              <form onSubmit={handleAddSession} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label className="field">
                  <span className="field__label">Ngày học *</span>
                  <input
                    className="field__input"
                    type="date"
                    value={sessDate}
                    onChange={(e) => setSessDate(e.target.value)}
                    required
                  />
                </label>
                <div className="row-2">
                  <label className="field">
                    <span className="field__label">Giờ bắt đầu *</span>
                    <input
                      className="field__input"
                      type="time"
                      value={sessStart}
                      onChange={(e) => setSessStart(e.target.value)}
                      required
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">Giờ kết thúc *</span>
                    <input
                      className="field__input"
                      type="time"
                      value={sessEnd}
                      onChange={(e) => setSessEnd(e.target.value)}
                      required
                    />
                  </label>
                </div>
                <label className="field">
                  <span className="field__label">Ghi chú buổi học</span>
                  <input
                    className="field__input"
                    value={sessNotes}
                    onChange={(e) => setSessNotes(e.target.value)}
                    placeholder="Nội dung buổi học (nếu có)"
                  />
                </label>
                <button type="submit" className="btn btn--primary btn--full" disabled={busy}>
                  {busy ? 'Đang tạo...' : 'Tạo buổi học'}
                </button>
              </form>
            )}

            {sheetMode === 'generateSessions' && (
              <form
                onSubmit={handleGenerateSessions}
                style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
              >
                <div className="row-2">
                  <label className="field">
                    <span className="field__label">Từ ngày *</span>
                    <input
                      className="field__input"
                      type="date"
                      value={genFrom}
                      onChange={(e) => setGenFrom(e.target.value)}
                      required
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">Đến ngày *</span>
                    <input
                      className="field__input"
                      type="date"
                      value={genTo}
                      onChange={(e) => setGenTo(e.target.value)}
                      required
                    />
                  </label>
                </div>
                <div className="alert alert--info">
                  Hệ thống sinh tự động các buổi học theo lịch tuần đã thiết lập (tối đa 366 ngày).
                  Nếu lịch do LMS quản lý, API sẽ từ chối để tránh xung đột.
                </div>
                <button type="submit" className="btn btn--primary btn--full" disabled={busy}>
                  {busy ? 'Đang sinh buổi...' : 'Sinh buổi học'}
                </button>
              </form>
            )}

            {sheetMode === 'cancelSession' && targetSession && (
              <form
                onSubmit={handleCancelSession}
                style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
              >
                <div className="kv-card">
                  <div className="kv-row">
                    <span className="kv-row__label">Buổi bị hủy</span>
                    <span className="kv-row__value">
                      {formatDateVi(targetSession.lessonDate)} ·{' '}
                      {formatTimeShort(targetSession.startTime)} –{' '}
                      {formatTimeShort(targetSession.endTime)}
                    </span>
                  </div>
                </div>
                <label className="field">
                  <span className="field__label">Lý do hủy buổi *</span>
                  <input
                    className="field__input"
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Nhập lý do hủy buổi"
                    required
                  />
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
                  <input
                    type="checkbox"
                    checked={shiftCurriculum}
                    onChange={(e) => setShiftCurriculum(e.target.checked)}
                  />
                  <span>Dồn tiến độ giáo trình sang buổi kế tiếp</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
                  <input
                    type="checkbox"
                    checked={extendCourse}
                    onChange={(e) => setExtendCourse(e.target.checked)}
                  />
                  <span>Tự động kéo dài ngày kết thúc lớp</span>
                </label>
                <button type="submit" className="btn btn--danger btn--full" disabled={busy}>
                  {busy ? 'Đang hủy buổi...' : 'Xác nhận hủy buổi'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
