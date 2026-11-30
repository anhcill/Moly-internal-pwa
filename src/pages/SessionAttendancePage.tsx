import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useOnlineStatus } from '../components/OfflineBanner';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import {
  PERMISSIONS,
  type AttendanceStatus,
  type CscaLessonAttendanceDto,
  type CscaLessonSessionDto,
} from '../types/api';

const ATTENDANCE_OPTIONS: readonly {
  value: Exclude<AttendanceStatus, 'Unmarked'>;
  label: string;
  activeClass: string;
}[] = [
  { value: 'Present', label: 'Có mặt', activeClass: 'attendance-pill--present' },
  { value: 'Late', label: 'Muộn', activeClass: 'attendance-pill--late' },
  { value: 'Absent', label: 'Vắng', activeClass: 'attendance-pill--absent' },
  { value: 'Excused', label: 'Có phép', activeClass: 'attendance-pill--excused' },
];

function formatDateVi(dateStr?: string | null): string {
  if (!dateStr) return '';
  const parts = dateStr.slice(0, 10).split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : dateStr;
}

export function SessionAttendancePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams<{ classId: string; sessionId: string }>();
  const classId = params.classId ?? '';
  const sessionId = params.sessionId ?? '';
  const queryClient = useQueryClient();
  const online = useOnlineStatus();
  const { hasPermission } = useAuth();

  const canMarkAttendance = hasPermission(PERMISSIONS.CscaStudentsManage);
  const navState = location.state as {
    classCode?: string;
    session?: CscaLessonSessionDto;
  } | null;

  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const attendanceQuery = useQuery({
    queryKey: ['csca-attendance', classId, sessionId],
    queryFn: () => bffApi.getLessonAttendance(classId, sessionId),
    enabled: Boolean(classId && sessionId),
    staleTime: 10_000,
  });

  const rows = attendanceQuery.data ?? [];

  const summary = useMemo(() => {
    const counts = { Present: 0, Late: 0, Absent: 0, Excused: 0, Unmarked: 0 };
    for (const r of rows) {
      counts[r.status] = (counts[r.status] ?? 0) + 1;
    }
    return counts;
  }, [rows]);

  const handleMark = async (
    studentId: string,
    status: Exclude<AttendanceStatus, 'Unmarked'>,
  ) => {
    if (!canMarkAttendance || !online || savingStudentId) return;
    setError(null);
    setSavingStudentId(studentId);
    try {
      const updated = await bffApi.upsertLessonAttendance(classId, sessionId, {
        studentId,
        status,
        checkInAt: status === 'Present' || status === 'Late' ? new Date().toISOString() : null,
      });
      queryClient.setQueryData<CscaLessonAttendanceDto[]>(
        ['csca-attendance', classId, sessionId],
        (prev) =>
          (prev ?? []).map((item) => (item.studentId === studentId ? updated : item)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu điểm danh.');
    } finally {
      setSavingStudentId(null);
    }
  };

  const handleMarkAllPresent = async () => {
    if (!canMarkAttendance || !online || bulkSaving) return;
    const unmarked = rows.filter((r) => r.status === 'Unmarked');
    if (unmarked.length === 0) return;

    setError(null);
    setBulkSaving(true);
    try {
      const nowIso = new Date().toISOString();
      for (const item of unmarked) {
        await bffApi.upsertLessonAttendance(classId, sessionId, {
          studentId: item.studentId,
          status: 'Present',
          checkInAt: nowIso,
        });
      }
      await queryClient.invalidateQueries({ queryKey: ['csca-attendance', classId, sessionId] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Điểm danh hàng loạt gặp lỗi.');
    } finally {
      setBulkSaving(false);
    }
  };

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar__left">
          <button
            type="button"
            className="app-topbar__back"
            onClick={() => navigate(`/classes/${classId}`)}
            aria-label="Quay lại chi tiết lớp"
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
              {navState?.classCode || 'ĐIỂM DANH'}
              {navState?.session ? ` · ${formatDateVi(navState.session.lessonDate)}` : ''}
            </div>
            <h1 className="app-topbar__title">Điểm danh buổi học</h1>
          </div>
        </div>
        <span className="pill pill--soft">{rows.length} HV</span>
      </header>

      <main className="page-content">
        <section className="card" style={{ gap: 10 }}>
          <div className="chip-row">
            <span className="pill pill--success">Có mặt: {summary.Present}</span>
            <span className="pill pill--warning">Muộn: {summary.Late}</span>
            <span className="pill pill--danger">Vắng: {summary.Absent}</span>
            <span className="pill pill--soft">Phép: {summary.Excused}</span>
            {summary.Unmarked > 0 && (
              <span className="pill pill--muted">Chưa chấm: {summary.Unmarked}</span>
            )}
          </div>

          {canMarkAttendance && summary.Unmarked > 0 && (
            <button
              type="button"
              className="btn btn--primary btn--sm btn--full"
              disabled={!online || bulkSaving}
              onClick={handleMarkAllPresent}
            >
              {bulkSaving
                ? 'Đang điểm danh...'
                : `Đánh dấu Có mặt (${summary.Unmarked} học viên chưa chấm)`}
            </button>
          )}
        </section>

        {error && (
          <div className="alert alert--danger" role="alert">
            {error}
          </div>
        )}

        {attendanceQuery.isLoading ? (
          <div className="card empty-state">Đang tải danh sách điểm danh...</div>
        ) : rows.length === 0 ? (
          <div className="card empty-state">Chưa có học viên nào trong lớp này.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {rows.map((row) => (
              <div key={row.studentId} className="card" style={{ gap: 8 }}>
                <div className="student-card__top">
                  <span className="student-card__name">{row.studentName}</span>
                  {row.studentCode && <span className="pill pill--muted">{row.studentCode}</span>}
                </div>

                <div className="attendance-pills" role="radiogroup" aria-label={`Điểm danh ${row.studentName}`}>
                  {ATTENDANCE_OPTIONS.map((opt) => {
                    const active = row.status === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`attendance-pill ${active ? opt.activeClass : ''}`}
                        disabled={
                          !canMarkAttendance || !online || savingStudentId === row.studentId || bulkSaving
                        }
                        onClick={() => handleMark(row.studentId, opt.value)}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </>
  );
}
