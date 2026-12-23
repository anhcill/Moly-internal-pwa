import { TuitionSnapshot, useTuitionReview } from '../components/TuitionSnapshot';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ClassStaffSheet } from '../components/ClassStaffSheet';
import { useOnlineStatus } from '../components/OfflineBanner';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import {
  buildBatchOptions,
  CLASS_SUBJECT_OPTIONS,
  getEffectiveSubjectCode,
  getSubjectOption,
  normalizeBatchLabel,
} from '../lib/cscaCatalog';
import { formatStaffRoleLabel, isMirrorRecordClass } from '../lib/staff';
import {
  formatVnd,
  getClassCategory,
  getTodayDateInputValue,
} from '../lib/tuition';
import { PERMISSIONS, type CscaLessonSessionDto, type CscaStaffDto } from '../types/api';

type ClassDetailTab = 'students' | 'sessions' | 'schedules' | 'attendance';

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
  const canViewEmployees = hasPermission(PERMISSIONS.EmployeesView);
  const canViewFinance = hasPermission(PERMISSIONS.FinanceReportsView);

  const [tab, setTab] = useState<ClassDetailTab>('students');
  const [studentSearch, setStudentSearch] = useState('');
  const [studentFilter, setStudentFilter] = useState<'all' | 'debt' | 'paid'>('all');
  const [showBreakEven, setShowBreakEven] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);
  const [staffSheetOpen, setStaffSheetOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<CscaStaffDto | null>(null);
  const [confirmRemoveStaffId, setConfirmRemoveStaffId] = useState<string | null>(null);

  // Edit / Delete class state
  const [editClassOpen, setEditClassOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editSubject, setEditSubject] = useState('ALL');
  const [editBatch, setEditBatch] = useState('');
  const [editSchedule, setEditSchedule] = useState('');
  const [editTuition, setEditTuition] = useState('0');
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editStatus, setEditStatus] = useState('Active');
  const [confirmDeleteClass, setConfirmDeleteClass] = useState(false);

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
  const [schedClassroomId, setSchedClassroomId] = useState('');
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

  const employeesQuery = useQuery({
    queryKey: ['employees', 'WORKING', 'ALL'],
    queryFn: () => bffApi.getEmployees({ status: 'WORKING', pageSize: 200 }),
    enabled: Boolean(canManageClasses && canViewEmployees),
    staleTime: 30_000,
  });

  const breakEvenQuery = useQuery({
    queryKey: ['csca-class-break-even', classId],
    queryFn: () => bffApi.getClassBreakEven(classId),
    enabled: Boolean(classId && showBreakEven && canViewFinance),
    staleTime: 30_000,
  });

  const attendanceReportQuery = useQuery({
    queryKey: ['csca-class-attendance-report', classId],
    queryFn: () => bffApi.getClassAttendanceReport(classId),
    enabled: Boolean(classId && tab === 'attendance' && !isRecording),
    staleTime: 20_000,
  });

  const classroomsQuery = useQuery({
    queryKey: ['csca-classrooms'],
    queryFn: () => bffApi.getClassrooms(),
    enabled: Boolean(canManageClasses && sheetMode === 'addSchedule'),
    staleTime: 60_000,
  });

  const detail = detailQuery.data;
  const review = useTuitionReview(Boolean(canViewFinance && detail && !detail.isTrial));
  const sessions = sessionsQuery.data ?? [];
  const employees = employeesQuery.data?.items ?? [];
  const classrooms = classroomsQuery.data ?? [];
  const mirrorRecord = detail ? isMirrorRecordClass(detail) : false;

  const editBatchOptions = useMemo(
    () => buildBatchOptions([detail?.batch], editBatch || detail?.batch),
    [detail?.batch, editBatch],
  );

  const filteredClassStudents = useMemo(() => {
    const list = detail?.students ?? [];
    const term = studentSearch.trim().toLowerCase();
    return list.filter((st) => {
      if (studentFilter === 'debt' && (detail?.isTrial || st.debtAmount <= 0)) return false;
      if (studentFilter === 'paid' && !detail?.isTrial && st.debtAmount > 0) return false;
      if (!term) return true;
      return (
        st.studentName.toLowerCase().includes(term) ||
        (st.studentCode?.toLowerCase().includes(term) ?? false) ||
        (st.phoneNumber?.toLowerCase().includes(term) ?? false) ||
        (st.email?.toLowerCase().includes(term) ?? false)
      );
    });
  }, [detail?.students, detail?.isTrial, studentSearch, studentFilter]);

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['csca-class-detail', classId] }),
      queryClient.invalidateQueries({ queryKey: ['csca-class-sessions', classId] }),
      queryClient.invalidateQueries({ queryKey: ['csca-class-break-even', classId] }),
      queryClient.invalidateQueries({ queryKey: ['csca-class-attendance-report', classId] }),
      queryClient.invalidateQueries({ queryKey: ['csca-classes'] }),
      queryClient.invalidateQueries({ queryKey: ['csca-classes-all'] }),
    ]);
  };

  const handleRemoveStaff = async (staff: CscaStaffDto) => {
    setBanner(null);
    setBusy(true);
    try {
      await bffApi.removeClassStaff(classId, staff.id);
      setConfirmRemoveStaffId(null);
      await refreshAll();
      setBanner({
        type: 'success',
        text: `Đã hủy phân công ${staff.employeeName} khỏi lớp.`,
      });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể hủy phân công nhân sự.',
      });
    } finally {
      setBusy(false);
    }
  };

  const openEditClass = () => {
    if (!detail) return;
    setEditName(detail.name);
    setEditSubject(getEffectiveSubjectCode(detail));
    setEditBatch(normalizeBatchLabel(detail.batch) || detail.batch || '');
    setEditSchedule(detail.schedule ?? '');
    setEditTuition(String(detail.tuitionFee ?? 0));
    setEditStartDate(detail.startDate ? detail.startDate.slice(0, 10) : '');
    setEditEndDate(detail.endDate ? detail.endDate.slice(0, 10) : '');
    setEditStatus(detail.status || 'Active');
    setConfirmDeleteClass(false);
    setEditClassOpen(true);
  };

  const handleSaveClassEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    if (!editName.trim()) {
      setBanner({ type: 'danger', text: 'Tên lớp học không được để trống.' });
      return;
    }
    const parsedTuition = detail.isTrial ? 0 : Math.max(0, Number(editTuition || '0'));
    setBusy(true);
    setBanner(null);
    try {
      await bffApi.updateClass(classId, {
        name: editName.trim(),
        batch: editBatch.trim(),
        schedule: editSchedule.trim(),
        tuitionFee: parsedTuition,
        startDate: editStartDate ? `${editStartDate}T00:00:00Z` : null,
        endDate: editEndDate ? `${editEndDate}T00:00:00Z` : null,
        status: editStatus,
        courseId: detail.courseId ?? null,
        isTrial: detail.isTrial,
        classType: detail.classType ?? null,
        recordingContentMode: detail.recordingContentMode ?? null,
        sourceClassId: detail.sourceClassId ?? null,
        molySubjectCode: editSubject || null,
      });
      setEditClassOpen(false);
      await refreshAll();
      setBanner({ type: 'success', text: 'Đã cập nhật thông tin lớp học.' });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể cập nhật thông tin lớp học.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteClass = async () => {
    setBusy(true);
    setBanner(null);
    try {
      await bffApi.deleteClass(classId);
      await queryClient.invalidateQueries({ queryKey: ['csca-classes'] });
      navigate('/classes', { replace: true });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể xóa lớp học này.',
      });
      setEditClassOpen(false);
    } finally {
      setBusy(false);
    }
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
        classroomId: schedClassroomId || null,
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
  const batchText = normalizeBatchLabel(detail.batch);
  const subjectOpt = getSubjectOption(getEffectiveSubjectCode(detail));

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

        {canViewFinance && !detail.isTrial && <TuitionSnapshot query={review} classId={classId} />}
        {/* CLASS SUMMARY & FINANCIAL BREAK-EVEN CARD */}
        <section className="card">
          <div className="kv-card">
            <div className="kv-row">
              <span className="kv-row__label">Môn học · Khóa học</span>
              <span className="kv-row__value" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span className="subject-dot" style={{ backgroundColor: subjectOpt.accentHex }} />
                {subjectOpt.label}
                {detail.courseTitle ? ` · ${detail.courseTitle}` : ''}
              </span>
            </div>
            {(detail.startDate || detail.endDate) && (
              <div className="kv-row">
                <span className="kv-row__label">Thời gian khóa</span>
                <span className="kv-row__value">
                  {formatDateVi(detail.startDate)} → {formatDateVi(detail.endDate)}
                </span>
              </div>
            )}
            <div className="kv-row">
              <span className="kv-row__label">Học phí niêm yết</span>
              <span className="kv-row__value">
                {detail.isTrial || detail.tuitionFee <= 0 ? '0 ₫ (Học thử)' : formatVnd(detail.tuitionFee)}
              </span>
            </div>
            {!detail.isTrial && (
              <>
                <div className="kv-row">
                  <span className="kv-row__label">Sĩ số đã đóng đủ</span>
                  <span className="kv-row__value">
                    {detail.financialSummary.paidStudents} / {detail.financialSummary.totalStudents} học viên
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-row__label">Đã thu / Dự kiến</span>
                  <span className="kv-row__value">
                    <span style={{ color: 'var(--moly-success)' }}>
                      {formatVnd(detail.financialSummary.actualRevenue)}
                    </span>{' '}
                    / {formatVnd(detail.financialSummary.expectedRevenue)}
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
                {canViewFinance && (
                  <>
                    <div className="kv-row">
                      <span className="kv-row__label">Chi phí GV (thực tế / dự kiến)</span>
                      <span className="kv-row__value">
                        {formatVnd(detail.financialSummary.totalStaffExpense)} /{' '}
                        {formatVnd(detail.financialSummary.projectedStaffExpense)}
                      </span>
                    </div>
                    <div className="kv-row">
                      <span className="kv-row__label" style={{ fontWeight: 700 }}>
                        Lợi nhuận ròng lớp
                      </span>
                      <span
                        className="kv-row__value"
                        style={{
                          color:
                            detail.financialSummary.netProfit >= 0
                              ? 'var(--moly-success)'
                              : 'var(--moly-danger)',
                        }}
                      >
                        {formatVnd(detail.financialSummary.netProfit)}
                        {detail.financialSummary.profitMarginPercent != null
                          ? ` (${detail.financialSummary.profitMarginPercent.toFixed(1)}%)`
                          : ''}
                      </span>
                    </div>
                  </>
                )}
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

          {canViewFinance && !detail.isTrial && (
            <div>
              <button
                type="button"
                className="text-link-btn"
                style={{ padding: '2px 0', fontSize: 13 }}
                onClick={() => setShowBreakEven((v) => !v)}
              >
                {showBreakEven
                  ? 'Ẩn phân tích hòa vốn (Break-Even) ▲'
                  : 'Xem phân tích hòa vốn & hiệu quả lớp ▼'}
              </button>

              {showBreakEven && (
                <div className="kv-card" style={{ marginTop: 8 }}>
                  {breakEvenQuery.isLoading ? (
                    <div className="student-card__meta">Đang tính điểm hòa vốn...</div>
                  ) : !breakEvenQuery.data ? (
                    <div className="student-card__meta">
                      Chưa đủ dữ liệu chi phí để phân tích hòa vốn lớp này.
                    </div>
                  ) : (
                    <>
                      <div className="kv-row">
                        <span className="kv-row__label">Sĩ số hòa vốn</span>
                        <span className="kv-row__value">
                          {breakEvenQuery.data.breakEvenStudents != null
                            ? `${Math.ceil(breakEvenQuery.data.breakEvenStudents)} học viên`
                            : 'Chưa xác định'}
                          {breakEvenQuery.data.studentsAboveBreakEven != null
                            ? breakEvenQuery.data.studentsAboveBreakEven >= 0
                              ? ` (vượt +${breakEvenQuery.data.studentsAboveBreakEven} HV)`
                              : ` (thiếu ${Math.abs(breakEvenQuery.data.studentsAboveBreakEven)} HV)`
                            : ''}
                        </span>
                      </div>
                      <div className="kv-row">
                        <span className="kv-row__label">Tiến độ buổi dạy</span>
                        <span className="kv-row__value">
                          {breakEvenQuery.data.completedSessionsCount}/
                          {breakEvenQuery.data.totalSessionsCount} buổi (
                          {breakEvenQuery.data.completedHours}h / {breakEvenQuery.data.plannedHours}h)
                        </span>
                      </div>
                      <div className="kv-row">
                        <span className="kv-row__label">Lợi nhuận thực / dự kiến</span>
                        <span
                          className="kv-row__value"
                          style={{
                            color:
                              breakEvenQuery.data.actualProfit >= 0
                                ? 'var(--moly-success)'
                                : 'var(--moly-danger)',
                          }}
                        >
                          {formatVnd(breakEvenQuery.data.actualProfit)} /{' '}
                          {formatVnd(breakEvenQuery.data.projectedProfit)}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            {canManageStudents && (
              <button
                type="button"
                className="btn btn--primary"
                style={{ flex: 1 }}
                onClick={() =>
                  navigate('/students/new', {
                    state: { defaultClassId: detail.id },
                  })
                }
              >
                + Ghi danh học viên
              </button>
            )}
            {canManageClasses && (
              <button
                type="button"
                className="btn btn--secondary"
                disabled={!online}
                onClick={openEditClass}
              >
                Sửa lớp
              </button>
            )}
          </div>
        </section>

        {/* CLASS STAFF / TEACHERS CARD */}
        <section className="card" aria-label="Giảng viên và nhân sự lớp">
          <div className="card-heading">
            <div>
              <h2 className="card-title">Giảng viên & nhân sự lớp ({detail.staff.length})</h2>
            </div>
            {canManageClasses && canViewEmployees && !mirrorRecord && (
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={!online}
                onClick={() => {
                  setEditingStaff(null);
                  setStaffSheetOpen(true);
                }}
              >
                + Phân công
              </button>
            )}
          </div>

          {mirrorRecord ? (
            <div className="alert alert--info" style={{ margin: 0 }}>
              Lớp Record này kế thừa giảng viên từ lớp LIVE nguồn nên không phân công riêng.
            </div>
          ) : detail.staff.length === 0 ? (
            <div className="card__hint">Chưa phân công giáo viên hoặc trợ giảng cho lớp này.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {detail.staff.map((st) => (
                <div
                  key={st.id}
                  style={{
                    border: '1px solid var(--moly-border)',
                    borderRadius: 12,
                    padding: '10px 12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    background: 'var(--moly-card-subtle)',
                  }}
                >
                  <div className="header-row">
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>{st.employeeName}</div>
                      <div className="card__hint" style={{ marginTop: 1 }}>
                        {st.employeeCode}
                        {st.compensationRate > 0 ? ` · ${formatVnd(st.compensationRate)}/h` : ' · Theo đơn giá hồ sơ'}
                      </div>
                    </div>
                    <span className="pill pill--soft">{formatStaffRoleLabel(st.roleInClass)}</span>
                  </div>
                  {st.notes && (
                    <div style={{ fontSize: 12.5, color: 'var(--moly-muted)' }}>{st.notes}</div>
                  )}
                  {canManageClasses && (
                    <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        style={{ flex: 1, minHeight: 34 }}
                        disabled={!online || busy}
                        onClick={() => {
                          setEditingStaff(st);
                          setStaffSheetOpen(true);
                        }}
                      >
                        Sửa
                      </button>
                      {confirmRemoveStaffId === st.id ? (
                        <>
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            style={{ minHeight: 34 }}
                            onClick={() => setConfirmRemoveStaffId(null)}
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            className="btn btn--danger btn--sm"
                            style={{ minHeight: 34 }}
                            disabled={busy}
                            onClick={() => handleRemoveStaff(st)}
                          >
                            Xác nhận gỡ
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          style={{ flex: 1, minHeight: 34, color: 'var(--moly-danger)' }}
                          disabled={!online || busy}
                          onClick={() => setConfirmRemoveStaffId(st.id)}
                        >
                          Gỡ khỏi lớp
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* SUB-TABS */}
        {!isRecording ? (
          <div className="segmented-tabs segmented-tabs--4" role="tablist" aria-label="Mục chi tiết lớp">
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
              aria-selected={tab === 'attendance'}
              className={`segmented-tabs__item ${tab === 'attendance' ? 'segmented-tabs__item--active' : ''}`}
              onClick={() => setTab('attendance')}
            >
              <span>Chuyên cần</span>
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

        {/* TAB 1: STUDENTS WITH SEARCH & QUICK DEBT FILTER */}
        {(tab === 'students' || isRecording) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {detail.students.length > 0 && (
              <>
                <div className="search-box">
                  <input
                    type="search"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Tìm học viên trong lớp theo tên, mã, SĐT..."
                    aria-label="Tìm học viên trong lớp"
                  />
                </div>
                {!detail.isTrial && (
                  <div className="chip-row">
                    {(
                      [
                        { key: 'all', label: `Tất cả (${detail.students.length})` },
                        {
                          key: 'debt',
                          label: `Còn nợ (${detail.students.filter((s) => s.debtAmount > 0).length})`,
                        },
                        {
                          key: 'paid',
                          label: `Đã đóng đủ (${detail.students.filter((s) => s.debtAmount <= 0).length})`,
                        },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        className={`chip chip--sm ${studentFilter === f.key ? 'chip--active' : ''}`}
                        onClick={() => setStudentFilter(f.key)}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}

            {filteredClassStudents.length === 0 ? (
              <div className="card empty-state">
                {detail.students.length === 0
                  ? 'Lớp này chưa có học viên nào.'
                  : 'Không có học viên nào khớp bộ lọc.'}
              </div>
            ) : (
              filteredClassStudents.map((st) => (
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
                    <span className="student-card__name">
                      {st.studentName}
                      {st.studentCode ? (
                        <span className="student-card__meta" style={{ marginLeft: 6 }}>
                          {st.studentCode}
                        </span>
                      ) : null}
                    </span>
                    <StatusBadge status={st.paymentStatus} isTrial={detail.isTrial} />
                  </div>
                  <div className="student-card__bottom">
                    <span className="student-card__meta">
                      {[
                        st.phoneNumber,
                        st.discountAmount > 0 ? `Giảm ${formatVnd(st.discountAmount)}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || st.email || 'Chưa có liên hệ'}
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

        {/* TAB 4: CLASS ATTENDANCE REPORT (SYNCED FROM WEB CSCA) */}
        {!isRecording && tab === 'attendance' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {attendanceReportQuery.isLoading ? (
              <div className="skeleton-box" style={{ height: 100 }} />
            ) : !attendanceReportQuery.data ? (
              <div className="card empty-state">
                Chưa có báo cáo điểm danh tổng hợp cho lớp này.
              </div>
            ) : (
              <>
                <section className="metric-grid">
                  <div className="metric-card">
                    <span className="metric-card__label">Tỷ lệ chuyên cần</span>
                    <span className="metric-card__value" style={{ color: 'var(--moly-success)' }}>
                      {attendanceReportQuery.data.attendanceRatePercent.toFixed(1)}%
                    </span>
                    <span className="metric-card__sub">
                      {attendanceReportQuery.data.totalSessions} buổi đã điểm danh
                    </span>
                  </div>
                  <div className="metric-card">
                    <span className="metric-card__label">Có mặt / Muộn</span>
                    <span className="metric-card__value">
                      {attendanceReportQuery.data.presentCount} / {attendanceReportQuery.data.lateCount}
                    </span>
                    <span className="metric-card__sub">
                      Vắng: {attendanceReportQuery.data.absentCount} · Phép:{' '}
                      {attendanceReportQuery.data.excusedCount}
                    </span>
                  </div>
                </section>

                <section className="card">
                  <h2 className="card-title">
                    Chuyên cần theo học viên ({attendanceReportQuery.data.students.length})
                  </h2>
                  {attendanceReportQuery.data.students.length === 0 ? (
                    <div className="student-card__meta">Chưa có lượt điểm danh nào.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {attendanceReportQuery.data.students.map((st) => (
                        <div key={st.studentId} className="kv-card" style={{ gap: 5 }}>
                          <div className="student-card__top">
                            <span style={{ fontWeight: 700, fontSize: 13.5 }}>{st.studentName}</span>
                            <span
                              className={`pill ${
                                st.attendanceRatePercent >= 80
                                  ? 'pill--success'
                                  : st.attendanceRatePercent >= 60
                                    ? 'pill--warning'
                                    : 'pill--danger'
                              }`}
                            >
                              {st.attendanceRatePercent.toFixed(0)}%
                            </span>
                          </div>
                          <div className="student-card__meta">
                            Có mặt {st.presentCount} · Muộn {st.lateCount} · Vắng {st.absentCount} ·
                            Phép {st.excusedCount} ({st.totalRecords} buổi)
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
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
                {classrooms.length > 0 && (
                  <label className="field">
                    <span className="field__label">Chọn phòng học (danh mục)</span>
                    <select
                      className="field__select"
                      value={schedClassroomId}
                      onChange={(e) => setSchedClassroomId(e.target.value)}
                    >
                      <option value="">-- Không chọn (Online / tự nhập) --</option>
                      {classrooms.map((rm) => (
                        <option key={rm.id} value={rm.id}>
                          {rm.code} · {rm.name}
                          {rm.capacity ? ` (${rm.capacity} chỗ)` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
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

      <ClassStaffSheet
        key={editingStaff?.id ?? (staffSheetOpen ? 'assign-new' : 'closed')}
        open={staffSheetOpen}
        classId={classId}
        classLabel={`${detail.code} · ${detail.name}`}
        editingStaff={editingStaff}
        existingStaff={detail.staff}
        employees={employees}
        onClose={() => {
          setStaffSheetOpen(false);
          setEditingStaff(null);
        }}
        onSaved={async (saved, isEdit) => {
          setStaffSheetOpen(false);
          setEditingStaff(null);
          await refreshAll();
          setBanner({
            type: 'success',
            text: isEdit
              ? `Đã cập nhật phân công ${saved.employeeName}.`
              : `Đã phân công ${saved.employeeName} vào lớp.`,
          });
        }}
      />

      {editClassOpen && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Sửa thông tin lớp học">
          <div className="sheet" style={{ maxHeight: '88dvh', overflowY: 'auto' }}>
            <div className="sheet__handle" aria-hidden="true" />
            <div className="header-row">
              <div>
                <div className="eyebrow">{detail.code}</div>
                <h2 className="sheet__title" style={{ margin: '2px 0 0' }}>
                  Sửa thông tin lớp học
                </h2>
              </div>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setEditClassOpen(false)}
              >
                Đóng
              </button>
            </div>
            <form
              onSubmit={handleSaveClassEdit}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <label className="field">
                <span className="field__label">Tên lớp học *</span>
                <input
                  className="field__input"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field__label">Môn học</span>
                <select
                  className="field__select"
                  value={editSubject}
                  onChange={(e) => setEditSubject(e.target.value)}
                >
                  {CLASS_SUBJECT_OPTIONS.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="row-2">
                <label className="field">
                  <span className="field__label">Đợt tuyển sinh (Tháng/Năm)</span>
                  <select
                    className="field__select"
                    value={editBatch}
                    onChange={(e) => setEditBatch(e.target.value)}
                  >
                    <option value="">-- Chưa gán đợt --</option>
                    {editBatchOptions.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="field__label">Trạng thái</span>
                  <select
                    className="field__input"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                  >
                    <option value="Active">Đang mở</option>
                    <option value="Completed">Đã kết thúc</option>
                    <option value="Cancelled">Đã hủy</option>
                  </select>
                </label>
              </div>
              {!detail.isTrial && (
                <label className="field">
                  <span className="field__label">Học phí niêm yết (VNĐ)</span>
                  <input
                    className="field__input"
                    type="number"
                    min={0}
                    step={10000}
                    value={editTuition}
                    onChange={(e) => setEditTuition(e.target.value)}
                  />
                </label>
              )}
              <label className="field">
                <span className="field__label">Mô tả lịch học</span>
                <input
                  className="field__input"
                  value={editSchedule}
                  onChange={(e) => setEditSchedule(e.target.value)}
                />
              </label>
              <div className="row-2">
                <label className="field">
                  <span className="field__label">Ngày bắt đầu</span>
                  <input
                    className="field__input"
                    type="date"
                    value={editStartDate}
                    onChange={(e) => setEditStartDate(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field__label">Ngày kết thúc</span>
                  <input
                    className="field__input"
                    type="date"
                    value={editEndDate}
                    onChange={(e) => setEditEndDate(e.target.value)}
                  />
                </label>
              </div>
              <button type="submit" className="btn btn--primary btn--full" disabled={busy}>
                {busy ? 'Đang lưu...' : 'Lưu thông tin lớp'}
              </button>

              {!confirmDeleteClass ? (
                <button
                  type="button"
                  className="btn btn--ghost btn--full"
                  style={{ color: 'var(--moly-danger)' }}
                  onClick={() => setConfirmDeleteClass(true)}
                >
                  Xóa lớp học này
                </button>
              ) : (
                <div className="alert alert--danger" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <span>
                    Xác nhận xóa lớp <strong>{detail.code} · {detail.name}</strong>? (Nếu lớp đang có học viên hoặc giao dịch, backend sẽ chặn để bảo vệ dữ liệu.)
                  </span>
                  <div className="row-2">
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => setConfirmDeleteClass(false)}
                    >
                      Thôi
                    </button>
                    <button
                      type="button"
                      className="btn btn--danger btn--sm"
                      disabled={busy}
                      onClick={handleDeleteClass}
                    >
                      {busy ? 'Đang xóa...' : 'Xác nhận xóa'}
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      )}
    </>
  );
}
