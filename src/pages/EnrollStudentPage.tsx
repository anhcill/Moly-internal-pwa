import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ConfirmEnrollSheet, type ConfirmEnrollSummary } from '../components/ConfirmEnrollSheet';
import { useOnlineStatus } from '../components/OfflineBanner';
import { QuickCreateClassSheet } from '../components/QuickCreateClassSheet';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { ApiClientError, bffApi } from '../lib/apiClient';
import {
  buildUniqueStudentProfiles,
  calculateTuitionSummary,
  findPotentialDuplicates,
  formatBatchLabel,
  formatMoneyInput,
  formatVnd,
  getClassCategory,
  getClassCategoryLabel,
  parseMoneyInput,
  PAYMENT_STATUS_LIST,
  resolveAutomaticPaymentStatus,
  sortClassesNewestFirst,
  validateStudentForm,
  type ClassCategoryKey,
  type UniqueStudentProfile,
} from '../lib/tuition';
import {
  PaymentStatus,
  PERMISSIONS,
  type CourseDto,
  type CscaClassDto,
  type CscaStudentDirectoryDto,
  type CscaStudentDto,
  type PaymentStatusValue,
} from '../types/api';

function toDateInputValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function EnrollStudentPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams<{ classId?: string; studentId?: string }>();
  const queryClient = useQueryClient();
  const online = useOnlineStatus();
  const { hasPermission } = useAuth();

  const isEditing = Boolean(params.classId && params.studentId);
  const canManageStudents = hasPermission(PERMISSIONS.CscaStudentsManage);
  const canCreateClass = hasPermission(PERMISSIONS.CscaClassesManage);
  const canCreateCourse = hasPermission(PERMISSIONS.CoursesManage);

  const navState = location.state as {
    student?: CscaStudentDirectoryDto;
    prefillStudent?: CscaStudentDirectoryDto;
    convertFromTrial?: boolean;
    defaultClassId?: string;
  } | null;
  const isConvertingFromTrial = Boolean(!isEditing && navState?.convertFromTrial && navState?.prefillStudent);

  // Fetch classes, courses, and student directory for duplicate matching
  const classesQuery = useQuery({
    queryKey: ['csca-classes-all'],
    queryFn: () => bffApi.getAllClasses(),
    staleTime: 30_000,
  });

  const coursesQuery = useQuery({
    queryKey: ['edtech-courses'],
    queryFn: () => bffApi.getCourses(),
    enabled: canCreateClass || canCreateCourse,
    staleTime: 60_000,
  });

  const directoryQuery = useQuery({
    queryKey: ['csca-students', ''],
    queryFn: () => bffApi.getStudents(),
    staleTime: 30_000,
  });

  const classes = useMemo(() => {
    const sorted = sortClassesNewestFirst(classesQuery.data?.items ?? []);
    if (isConvertingFromTrial) {
      return sorted.filter((c) => getClassCategory(c) !== 'trial');
    }
    return sorted;
  }, [classesQuery.data?.items, isConvertingFromTrial]);
  const courses = coursesQuery.data?.items ?? [];
  const directory = directoryQuery.data ?? [];
  const uniqueProfiles = useMemo(() => buildUniqueStudentProfiles(directory), [directory]);

  const editingRecord = useMemo(() => {
    if (!isEditing) return null;
    if (navState?.student && navState.student.id === params.studentId) {
      return navState.student;
    }
    return directory.find((s) => s.id === params.studentId && s.classId === params.classId) ?? null;
  }, [isEditing, navState, params.studentId, params.classId, directory]);

  // Form state
  const [selectedClassId, setSelectedClassId] = useState<string>(
    params.classId ?? navState?.defaultClassId ?? '',
  );
  const [studentCode, setStudentCode] = useState<string>('');
  const [studentName, setStudentName] = useState<string>('');
  const [phoneNumber, setPhoneNumber] = useState<string>('');
  const [ageText, setAgeText] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [hometown, setHometown] = useState<string>('');
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [discountNote, setDiscountNote] = useState<string>('');
  const [paidAmount, setPaidAmount] = useState<number>(0);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatusValue>(PaymentStatus.Pending);
  const [debtDueDate, setDebtDueDate] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [initializedEdit, setInitializedEdit] = useState(false);
  const [initializedPrefill, setInitializedPrefill] = useState(false);

  // Modals & submit state
  const [showClassPicker, setShowClassPicker] = useState(false);
  const [classSearch, setClassSearch] = useState('');
  const [classCategoryTab, setClassCategoryTab] = useState<ClassCategoryKey>('live');
  const [showStudentPicker, setShowStudentPicker] = useState(false);
  const [studentPickerSearch, setStudentPickerSearch] = useState('');
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isTimeoutError, setIsTimeoutError] = useState(false);
  const [savedResult, setSavedResult] = useState<{
    student: CscaStudentDto;
    cls: CscaClassDto;
  } | null>(null);
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);

  // Hydrate edit record once
  useEffect(() => {
    if (isEditing && editingRecord && !initializedEdit) {
      setSelectedClassId(editingRecord.classId);
      setStudentCode(editingRecord.studentCode || '');
      setStudentName(editingRecord.studentName || '');
      setPhoneNumber(editingRecord.phoneNumber || '');
      setAgeText(editingRecord.age != null ? String(editingRecord.age) : '');
      setEmail(editingRecord.email || '');
      setHometown(editingRecord.hometown || '');
      setDiscountAmount(editingRecord.discountAmount || 0);
      setDiscountNote(editingRecord.discountNote || '');
      setPaidAmount(editingRecord.paidAmount || 0);
      setPaymentStatus(editingRecord.paymentStatus);
      setDebtDueDate(toDateInputValue(editingRecord.debtDueDate));
      setNotes(editingRecord.notes || '');
      setInitializedEdit(true);
    }
  }, [isEditing, editingRecord, initializedEdit]);

  // Prefill existing student when navigating from "+ Lớp" on StudentsPage or Edit screen
  useEffect(() => {
    if (!isEditing && !initializedPrefill && navState?.prefillStudent) {
      const pre = navState.prefillStudent;
      setStudentCode(pre.studentCode || '');
      setStudentName(pre.studentName || '');
      setPhoneNumber(pre.phoneNumber || '');
      setAgeText(pre.age != null ? String(pre.age) : '');
      setEmail(pre.email || '');
      setHometown(pre.hometown || '');
      setInitializedPrefill(true);
    }
  }, [isEditing, initializedPrefill, navState]);

  const linkedProfile = useMemo<UniqueStudentProfile | null>(() => {
    if (isEditing) return null;
    const code = studentCode.trim().toUpperCase();
    if (!code) return null;
    return uniqueProfiles.find((p) => p.studentCode.trim().toUpperCase() === code) ?? null;
  }, [isEditing, studentCode, uniqueProfiles]);

  const alreadyEnrolledClassIds = useMemo(
    () => new Set(linkedProfile?.enrolledClassIds ?? []),
    [linkedProfile],
  );

  // Default to first active class (skipping classes already enrolled by prefilled student)
  useEffect(() => {
    if (!isEditing && classes.length > 0) {
      const currentIsBlocked = selectedClassId && alreadyEnrolledClassIds.has(selectedClassId);
      if (!selectedClassId || currentIsBlocked) {
        const candidate =
          classes.find((c) => c.status === 'Active' && !alreadyEnrolledClassIds.has(c.id)) ??
          classes.find((c) => !alreadyEnrolledClassIds.has(c.id)) ??
          classes[0];
        if (candidate) setSelectedClassId(candidate.id);
      }
    }
  }, [isEditing, selectedClassId, classes, alreadyEnrolledClassIds]);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) ?? null,
    [classes, selectedClassId],
  );

  const tuitionSummary = useMemo(
    () =>
      calculateTuitionSummary(
        selectedClass?.tuitionFee ?? 0,
        Boolean(selectedClass?.isTrial),
        discountAmount,
        paidAmount,
      ),
    [selectedClass, discountAmount, paidAmount],
  );

  const duplicates = useMemo(
    () =>
      findPotentialDuplicates(directory, {
        classId: selectedClassId,
        editingStudentId: isEditing ? params.studentId : null,
        studentCode,
        email,
        phoneNumber,
        studentName,
      }),
    [directory, selectedClassId, isEditing, params.studentId, studentCode, email, phoneNumber, studentName],
  );

  const blockingDuplicate = duplicates.find((d) => d.blocksSameClass) ?? null;

  const validationErrors = useMemo(
    () =>
      validateStudentForm({
        classId: selectedClassId,
        studentName,
        ageText,
        email,
        tuitionFee: selectedClass?.tuitionFee ?? 0,
        isTrial: Boolean(selectedClass?.isTrial),
        discountAmount,
        paidAmount,
        paymentStatus,
      }),
    [
      selectedClassId,
      studentName,
      ageText,
      email,
      selectedClass,
      discountAmount,
      paidAmount,
      paymentStatus,
    ],
  );

  const hasValidationErrors = Object.keys(validationErrors).length > 0;

  const handleSelectClass = (cls: CscaClassDto) => {
    setSelectedClassId(cls.id);
    setShowClassPicker(false);
    if (cls.isTrial || cls.tuitionFee <= 0) {
      setDiscountAmount(0);
      setPaidAmount(0);
      setPaymentStatus(PaymentStatus.Pending);
    } else {
      const clampedDiscount = Math.min(discountAmount, cls.tuitionFee);
      const nextPayable = Math.max(0, cls.tuitionFee - clampedDiscount);
      const clampedPaid = Math.min(paidAmount, nextPayable);
      setDiscountAmount(clampedDiscount);
      setPaidAmount(clampedPaid);
      setPaymentStatus((cur) => resolveAutomaticPaymentStatus(nextPayable, clampedPaid, cur));
    }
  };

  const handlePaidChange = (nextPaid: number) => {
    const safePaid = Math.max(0, nextPaid);
    setPaidAmount(safePaid);
    setPaymentStatus((cur) =>
      resolveAutomaticPaymentStatus(tuitionSummary.payableAmount, safePaid, cur),
    );
  };

  const handleDiscountChange = (nextDiscount: number) => {
    const safeDiscount = Math.max(0, nextDiscount);
    setDiscountAmount(safeDiscount);
    const nextPayable = selectedClass?.isTrial
      ? 0
      : Math.max(0, (selectedClass?.tuitionFee ?? 0) - safeDiscount);
    setPaymentStatus((cur) => resolveAutomaticPaymentStatus(nextPayable, paidAmount, cur));
  };

  const applyQuickPreset = (ratio: 0 | 0.5 | 1) => {
    if (!selectedClass || selectedClass.isTrial) return;
    const targetPaid =
      ratio === 0
        ? 0
        : ratio === 1
          ? tuitionSummary.payableAmount
          : Math.round(tuitionSummary.payableAmount / 2);
    setPaidAmount(targetPaid);
    setPaymentStatus((cur) => {
      const base =
        cur === PaymentStatus.Failed ||
        cur === PaymentStatus.Refunded ||
        cur === PaymentStatus.Cancelled
          ? PaymentStatus.Pending
          : cur;
      return resolveAutomaticPaymentStatus(tuitionSummary.payableAmount, targetPaid, base);
    });
  };

  const handlePrefillExisting = (existing: {
    studentCode?: string | null;
    studentName: string;
    phoneNumber?: string | null;
    age?: number | null;
    email?: string | null;
    hometown?: string | null;
    enrolledClassIds?: string[];
  }) => {
    setStudentCode(existing.studentCode || '');
    setStudentName(existing.studentName || '');
    setPhoneNumber(existing.phoneNumber || '');
    setAgeText(existing.age != null ? String(existing.age) : '');
    setEmail(existing.email || '');
    setHometown(existing.hometown || '');
    setShowStudentPicker(false);

    const enrolledSet = new Set(existing.enrolledClassIds ?? []);
    if (selectedClassId && enrolledSet.has(selectedClassId)) {
      const nextAvailable = classes.find((c) => !enrolledSet.has(c.id));
      if (nextAvailable) {
        handleSelectClass(nextAvailable);
      }
    }
  };

  const filteredStudentProfiles = useMemo(() => {
    const term = studentPickerSearch.trim().toLowerCase();
    if (!term) return uniqueProfiles;
    return uniqueProfiles.filter(
      (p) =>
        p.studentName.toLowerCase().includes(term) ||
        p.studentCode.toLowerCase().includes(term) ||
        (p.phoneNumber?.toLowerCase().includes(term) ?? false) ||
        (p.email?.toLowerCase().includes(term) ?? false),
    );
  }, [uniqueProfiles, studentPickerSearch]);

  const handleOpenConfirm = () => {
    setAttemptedSubmit(true);
    setSubmitError(null);
    setIsTimeoutError(false);
    if (hasValidationErrors || blockingDuplicate || !selectedClass) {
      return;
    }
    setShowConfirm(true);
  };

  const handleConfirmSubmit = async () => {
    if (!selectedClass || submitting) return;
    if (!online) {
      setSubmitError('Đang ngoại tuyến. Vui lòng kết nối mạng rồi xác nhận lại.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    setIsTimeoutError(false);

    const parsedAge = ageText.trim() ? Number.parseInt(ageText.trim(), 10) : null;
    const dueIso = debtDueDate ? `${debtDueDate}T00:00:00Z` : null;

    try {
      let result: CscaStudentDto;
      if (isEditing && params.studentId) {
        result = await bffApi.updateStudent(selectedClass.id, params.studentId, {
          studentCode: studentCode.trim() || null,
          studentName: studentName.trim(),
          email: email.trim() || null,
          phoneNumber: phoneNumber.trim() || null,
          age: parsedAge,
          hometown: hometown.trim() || null,
          discountAmount: tuitionSummary.discountAmount,
          discountNote: discountNote.trim() || null,
          paidAmount: tuitionSummary.paidAmount,
          paymentStatus,
          debtDueDate: dueIso,
          notes: notes.trim() || null,
        });
      } else {
        result = await bffApi.enrollStudent(selectedClass.id, {
          studentCode: studentCode.trim() || null,
          studentName: studentName.trim(),
          email: email.trim() || null,
          phoneNumber: phoneNumber.trim() || null,
          age: parsedAge,
          hometown: hometown.trim() || null,
          discountAmount: tuitionSummary.discountAmount,
          discountNote: discountNote.trim() || null,
          paidAmount: tuitionSummary.paidAmount,
          paymentStatus,
          debtDueDate: dueIso,
          notes: notes.trim() || null,
        });
      }

      await queryClient.invalidateQueries({ queryKey: ['csca-students'] });
      await queryClient.invalidateQueries({ queryKey: ['csca-classes'] });
      setShowConfirm(false);
      setSavedResult({ student: result, cls: selectedClass });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSubmitError(err.message);
        setIsTimeoutError(err.isTimeout || err.isNetworkError);
      } else {
        setSubmitError('Không thể lưu ghi danh. Vui lòng thử lại.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetKeepClass = () => {
    setSavedResult(null);
    setStudentCode('');
    setStudentName('');
    setPhoneNumber('');
    setAgeText('');
    setEmail('');
    setHometown('');
    setDiscountAmount(0);
    setDiscountNote('');
    setPaidAmount(0);
    setPaymentStatus(PaymentStatus.Pending);
    setDebtDueDate('');
    setNotes('');
    setAttemptedSubmit(false);
  };

  const handleClassCreated = (created: CscaClassDto) => {
    queryClient.invalidateQueries({ queryKey: ['csca-classes'] });
    handleSelectClass(created);
  };

  const handleCourseCreated = (_created: CourseDto) => {
    queryClient.invalidateQueries({ queryKey: ['edtech-courses'] });
  };

  const searchedClasses = useMemo(() => {
    const term = classSearch.trim().toLowerCase();
    if (!term) return classes;
    return classes.filter(
      (c) =>
        c.code.toLowerCase().includes(term) ||
        c.name.toLowerCase().includes(term) ||
        c.batch.toLowerCase().includes(term) ||
        c.courseTitle.toLowerCase().includes(term),
    );
  }, [classes, classSearch]);

  const classCounts = useMemo(() => {
    const counts: Record<ClassCategoryKey, number> = { live: 0, recording: 0, trial: 0 };
    for (const c of searchedClasses) {
      counts[getClassCategory(c)] += 1;
    }
    return counts;
  }, [searchedClasses]);

  const activeTabClasses = useMemo(
    () => searchedClasses.filter((c) => getClassCategory(c) === classCategoryTab),
    [searchedClasses, classCategoryTab],
  );

  const openClassPicker = () => {
    if (selectedClass) {
      setClassCategoryTab(getClassCategory(selectedClass));
    } else if (classCounts.live > 0) {
      setClassCategoryTab('live');
    } else if (classCounts.recording > 0) {
      setClassCategoryTab('recording');
    } else {
      setClassCategoryTab('trial');
    }
    setShowClassPicker(true);
  };

  if (savedResult) {
    return (
      <main className="page-content">
        <div className="eyebrow">MOLY · GHI DANH</div>
        <h1 className="page-title">{isEditing ? 'Đã cập nhật hồ sơ' : 'Ghi danh thành công'}</h1>

        <section className="card">
          <div className="header-row">
            <div>
              <div style={{ fontSize: 16, fontWeight: 700 }}>{savedResult.student.studentName}</div>
              <div className="student-card__meta">
                {savedResult.student.studentCode} · {savedResult.cls.code}
                {savedResult.cls.batch ? ` (${savedResult.cls.batch})` : ''}
              </div>
            </div>
            <StatusBadge
              status={savedResult.student.paymentStatus}
              isTrial={savedResult.cls.isTrial}
            />
          </div>

          <div className="kv-card">
            <div className="kv-row">
              <span className="kv-row__label">Phải thu</span>
              <span className="kv-row__value">{formatVnd(savedResult.student.payableAmount)}</span>
            </div>
            <div className="kv-row">
              <span className="kv-row__label">Đã đóng</span>
              <span className="kv-row__value" style={{ color: 'var(--moly-success)' }}>
                {formatVnd(savedResult.student.paidAmount)}
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-row__label">Còn nợ</span>
              <span
                className="kv-row__value"
                style={{
                  color:
                    savedResult.student.debtAmount > 0
                      ? 'var(--moly-warning)'
                      : 'var(--moly-success)',
                }}
              >
                {formatVnd(savedResult.student.debtAmount)}
              </span>
            </div>
          </div>

          <div className="alert alert--success">
            Đã đồng bộ hồ sơ học viên, công nợ và hàng đợi LMS qua InternalManagement API.
          </div>
        </section>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {!isEditing && (
            <button type="button" className="btn btn--primary btn--full" onClick={handleResetKeepClass}>
              + Thêm học viên tiếp theo (giữ lớp {savedResult.cls.code})
            </button>
          )}
          <button
            type="button"
            className="btn btn--neutral btn--full"
            onClick={() => navigate('/students')}
          >
            Về danh sách học viên
          </button>
        </div>
      </main>
    );
  }

  const confirmSummary: ConfirmEnrollSummary | null = selectedClass
    ? {
        isEditing,
        studentCodeDisplay: studentCode.trim() || 'Tự động sinh (CSCA-xxx)',
        studentName: studentName.trim(),
        age: ageText.trim() ? Number.parseInt(ageText.trim(), 10) : null,
        hometown: hometown.trim() || null,
        phoneNumber: phoneNumber.trim() || null,
        email: email.trim() || null,
        selectedClass,
        baseFee: tuitionSummary.baseFee,
        discountAmount: tuitionSummary.discountAmount,
        discountNote: discountNote.trim() || null,
        payableAmount: tuitionSummary.payableAmount,
        paidAmount: tuitionSummary.paidAmount,
        debtAmount: tuitionSummary.debtAmount,
        paymentStatus,
        debtDueDate: debtDueDate || null,
        notes: notes.trim() || null,
      }
    : null;

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar__left">
          <button
            type="button"
            className="app-topbar__back"
            onClick={() =>
              isEditing && params.classId && params.studentId
                ? navigate(`/students/${params.classId}/${params.studentId}`)
                : navigate('/students')
            }
            aria-label="Quay lại"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M15 18l-6-6 6-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <div className="app-topbar__title-wrap">
            <div className="eyebrow">MOLY · GHI DANH</div>
            <h1 className="app-topbar__title">
              {isEditing
                ? 'Sửa học viên'
                : isConvertingFromTrial
                  ? 'Chuyển lớp chính thức'
                  : 'Ghi danh học viên'}
            </h1>
          </div>
        </div>
        <span className="pill pill--soft">
          {studentCode.trim() ? studentCode.trim() : 'Mã tự sinh'}
        </span>
      </header>

      <main className="page-content page-content--with-footer">

        {isConvertingFromTrial && navState?.prefillStudent && (
          <div className="alert alert--info" role="status">
            <strong>Chuyển từ học thử ({navState.prefillStudent.classCode}) → lớp chính thức</strong>
            <span>
              Giữ nguyên hồ sơ &amp; mã {navState.prefillStudent.studentCode || 'học viên'}; chỉ hiện
              các lớp có phí (LIVE / Record) và không xóa lịch sử học thử.
            </span>
          </div>
        )}

        {!canManageStudents && (
          <div className="alert alert--warning">
            Tài khoản hiện tại chỉ có quyền xem. Thao tác lưu sẽ bị API từ chối (403).
          </div>
        )}

        {isEditing && editingRecord && canManageStudents && (
          <button
            type="button"
            className="btn btn--neutral btn--full"
            onClick={() =>
              navigate('/students/new', {
                state: { prefillStudent: editingRecord },
              })
            }
          >
            + Ghi danh thêm lớp mới cho {editingRecord.studentName}
          </button>
        )}

        {/* CARD 1: LỚP ĐĂNG KÝ */}
        <section className="card">
          <div className="card-heading">
            <h2 className="card-title">1. Lớp đăng ký</h2>
            {!isEditing && (canCreateClass || canCreateCourse) && (
              <button
                type="button"
                className="text-link-btn"
                onClick={() => setShowQuickCreate(true)}
              >
                + Tạo lớp / khóa
              </button>
            )}
          </div>

          {classesQuery.isLoading ? (
            <div className="student-card__meta">Đang tải danh sách lớp...</div>
          ) : selectedClass ? (
            <button
              type="button"
              className="class-summary-box"
              disabled={isEditing}
              onClick={openClassPicker}
            >
              <div className="class-summary-box__top">
                <span className="class-summary-box__name">
                  {selectedClass.code} · {selectedClass.name}
                </span>
                <span className={`pill pill--${getClassCategory(selectedClass)}`}>
                  {getClassCategory(selectedClass) === 'trial'
                    ? 'Học thử'
                    : getClassCategory(selectedClass) === 'recording'
                      ? 'Record'
                      : 'LIVE'}
                </span>
              </div>
              <div className="class-summary-box__meta">
                {selectedClass.batch ? `${formatBatchLabel(selectedClass.batch)} · ` : ''}
                Học phí {selectedClass.isTrial ? '0 ₫' : formatVnd(selectedClass.tuitionFee)}
                {!isEditing ? ' · Đổi lớp' : ''}
              </div>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn--neutral btn--full"
              onClick={openClassPicker}
            >
              Chọn lớp học đăng ký *
            </button>
          )}
          {attemptedSubmit && validationErrors.classId && (
            <span className="field__error">{validationErrors.classId}</span>
          )}
        </section>

        {/* CARD 2: HỒ SƠ HỌC VIÊN */}
        <section className="card">
          <div className="card-heading">
            <h2 className="card-title">2. Hồ sơ học viên</h2>
            {!isEditing && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {studentCode && (
                  <button
                    type="button"
                    className="text-link-btn"
                    style={{ color: 'var(--moly-muted)' }}
                    onClick={() => {
                      setStudentCode('');
                      setStudentName('');
                      setPhoneNumber('');
                      setAgeText('');
                      setEmail('');
                      setHometown('');
                    }}
                  >
                    Tạo mới
                  </button>
                )}
                <button
                  type="button"
                  className="text-link-btn"
                  onClick={() => {
                    setStudentPickerSearch('');
                    setShowStudentPicker(true);
                  }}
                >
                  Chọn học viên cũ
                </button>
              </div>
            )}
          </div>

          {linkedProfile && (
            <div className="alert alert--info" role="status">
              <div style={{ fontWeight: 700 }}>
                Đang dùng hồ sơ cũ ({linkedProfile.studentCode}) · Đã học{' '}
                {linkedProfile.enrolledClasses.length} lớp
              </div>
              <div className="chip-row">
                {linkedProfile.enrolledClasses.map((ec) => (
                  <span key={ec.classId} className="pill" style={{ background: '#ffffff', color: 'var(--moly-brand)' }}>
                    {ec.classCode}
                  </span>
                ))}
              </div>
            </div>
          )}

          <label className="field">
            <span className="field__label">Họ và tên *</span>
            <input
              className="field__input"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="Nhập họ và tên"
              required
            />
            {attemptedSubmit && validationErrors.studentName && (
              <span className="field__error">{validationErrors.studentName}</span>
            )}
          </label>

          <div className="row-phone-age">
            <label className="field">
              <span className="field__label">Số điện thoại</span>
              <input
                className="field__input"
                type="tel"
                inputMode="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="Nhập SĐT"
              />
            </label>
            <label className="field">
              <span className="field__label">Tuổi</span>
              <input
                className="field__input"
                inputMode="numeric"
                value={ageText}
                onChange={(e) => setAgeText(e.target.value.replace(/\D/g, '').slice(0, 3))}
                placeholder=""
              />
            </label>
          </div>
          {attemptedSubmit && validationErrors.age && (
            <span className="field__error">{validationErrors.age}</span>
          )}

          <div className="row-email-home">
            <label className="field">
              <span className="field__label">Email</span>
              <input
                className="field__input"
                type="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Nhập email"
              />
            </label>
            <label className="field">
              <span className="field__label">Quê quán</span>
              <input
                className="field__input"
                value={hometown}
                onChange={(e) => setHometown(e.target.value)}
                placeholder="Tỉnh / TP"
              />
            </label>
          </div>
          {attemptedSubmit && validationErrors.email && (
            <span className="field__error">{validationErrors.email}</span>
          )}

          {duplicates.length > 0 && !(linkedProfile && !blockingDuplicate) && (
            <div
              className={`alert ${blockingDuplicate ? 'alert--danger' : 'alert--warning'}`}
              role="status"
            >
              {duplicates.map((dup) => (
                <div key={`${dup.student.id}-${dup.reason}`} className="dup-item">
                  <div>
                    <div style={{ fontWeight: 700 }}>
                      {dup.blocksSameClass
                        ? `Học viên đã có trong lớp này: ${dup.student.studentName}`
                        : `Tìm thấy hồ sơ cũ (${dup.student.studentCode || 'CSCA'})`}
                    </div>
                    <div style={{ fontSize: 11.5, opacity: 0.9 }}>
                      {dup.student.studentName} · {dup.student.classCode}
                      {dup.reason === 'same_class_code'
                        ? ' · Trùng mã học viên trong lớp — hãy đổi lớp khác'
                        : dup.reason === 'email' || dup.reason === 'same_class_email'
                          ? ' · Trùng email'
                          : dup.reason === 'phone' || dup.reason === 'same_class_phone'
                            ? ' · Trùng SĐT'
                            : ' · Trùng tên (chọn thủ công)'}
                    </div>
                  </div>
                  {!dup.blocksSameClass && !isEditing && (
                    <button
                      type="button"
                      className="btn btn--neutral btn--sm"
                      onClick={() => {
                        const matched = uniqueProfiles.find(
                          (p) =>
                            p.studentCode &&
                            dup.student.studentCode &&
                            p.studentCode === dup.student.studentCode,
                        );
                        handlePrefillExisting(matched ?? dup.student);
                      }}
                    >
                      Điền sẵn
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* CARD 3: HỌC PHÍ & TRẠNG THÁI */}
        <section className="card">
          <div className="card-heading">
            <h2 className="card-title">3. Học phí & thanh toán</h2>
            <span className="student-card__meta">
              Gốc: {selectedClass?.isTrial ? '0 ₫' : formatVnd(tuitionSummary.baseFee)}
            </span>
          </div>

          {linkedProfile && !selectedClass?.isTrial && (
            <div className="student-card__meta" style={{ color: 'var(--moly-brand)' }}>
              Đang đăng ký lớp thứ {linkedProfile.enrolledClasses.length + 1} — có thể nhập ưu đãi
              học nhiều khóa ở ô Giảm giá.
            </div>
          )}

          {!selectedClass?.isTrial && (
            <div className="preset-grid" aria-label="Chọn nhanh mức đóng">
              <button
                type="button"
                className={`chip chip--tile ${paidAmount === 0 ? 'chip--preset-active' : ''}`}
                onClick={() => applyQuickPreset(0)}
              >
                0 ₫
              </button>
              <button
                type="button"
                className={`chip chip--tile ${
                  tuitionSummary.payableAmount > 0 &&
                  paidAmount === Math.round(tuitionSummary.payableAmount / 2)
                    ? 'chip--preset-active'
                    : ''
                }`}
                onClick={() => applyQuickPreset(0.5)}
              >
                Đóng 50%
              </button>
              <button
                type="button"
                className={`chip chip--tile ${
                  tuitionSummary.payableAmount > 0 && paidAmount === tuitionSummary.payableAmount
                    ? 'chip--preset-active'
                    : ''
                }`}
                onClick={() => applyQuickPreset(1)}
              >
                Đóng 100%
              </button>
            </div>
          )}

          <div className="row-2">
            <label className="field">
              <span className="field__label">Đã đóng (VNĐ)</span>
              <input
                className="field__input"
                inputMode="numeric"
                disabled={selectedClass?.isTrial}
                value={formatMoneyInput(paidAmount)}
                onChange={(e) => handlePaidChange(parseMoneyInput(e.target.value))}
              />
            </label>
            <label className="field">
              <span className="field__label">Giảm giá (VNĐ)</span>
              <input
                className="field__input"
                inputMode="numeric"
                disabled={selectedClass?.isTrial}
                value={formatMoneyInput(discountAmount)}
                onChange={(e) => handleDiscountChange(parseMoneyInput(e.target.value))}
              />
            </label>
          </div>
          {attemptedSubmit && (validationErrors.paidAmount || validationErrors.discountAmount) && (
            <span className="field__error">
              {validationErrors.paidAmount || validationErrors.discountAmount}
            </span>
          )}

          <div className="field">
            <span className="field__label">Trạng thái học phí (6 mức Internal)</span>
            <div className="status-grid" role="radiogroup" aria-label="Trạng thái học phí">
              {PAYMENT_STATUS_LIST.map((st) => (
                <button
                  key={st.value}
                  type="button"
                  role="radio"
                  aria-checked={paymentStatus === st.value}
                  className={`chip chip--tile ${paymentStatus === st.value ? 'chip--active' : ''}`}
                  onClick={() => setPaymentStatus(st.value)}
                >
                  {st.shortLabel}
                </button>
              ))}
            </div>
            {attemptedSubmit && validationErrors.paymentStatus && (
              <span className="field__error">{validationErrors.paymentStatus}</span>
            )}
          </div>

          <div className="row-due-note">
            <label className="field">
              <span className="field__label">Hẹn trả nợ</span>
              <input
                className="field__input"
                type="date"
                value={debtDueDate}
                onChange={(e) => setDebtDueDate(e.target.value)}
              />
            </label>
            <label className="field">
              <span className="field__label">Lý do giảm giá</span>
              <input
                className="field__input"
                value={discountNote}
                onChange={(e) => setDiscountNote(e.target.value)}
                placeholder="Nhập lý do (nếu có)"
              />
            </label>
          </div>

          <label className="field">
            <span className="field__label">Ghi chú thêm</span>
            <input
              className="field__input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ghi chú thêm (nếu có)"
            />
          </label>
        </section>
      </main>

      {/* STICKY BOTTOM SUMMARY & CTA */}
      <div className="sticky-footer">
        <div className="sticky-footer__bar">
          <div>
            <div className="student-card__meta">
              Phải thu {formatVnd(tuitionSummary.payableAmount)}
            </div>
            <div
              style={{
                fontSize: 16,
                fontWeight: 700,
                color: tuitionSummary.debtAmount > 0 ? 'var(--moly-warning)' : 'var(--moly-success)',
              }}
            >
              {tuitionSummary.debtAmount > 0
                ? `Còn nợ: ${formatVnd(tuitionSummary.debtAmount)}`
                : 'Không còn nợ'}
            </div>
          </div>

          <button
            type="button"
            className="btn btn--primary"
            disabled={!online || Boolean(blockingDuplicate) || !canManageStudents}
            onClick={handleOpenConfirm}
          >
            Xem & lưu
          </button>
        </div>
      </div>

      {/* CLASS PICKER SHEET */}
      {showClassPicker && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Chọn lớp học">
          <div className="sheet">
            <div className="sheet-sticky-head">
              <div className="sheet__handle" aria-hidden="true" />
              <div className="header-row">
                <h2 className="page-title" style={{ fontSize: 19 }}>
                  Chọn lớp học
                </h2>
                <button
                  type="button"
                  className="text-link-btn"
                  onClick={() => setShowClassPicker(false)}
                >
                  Đóng
                </button>
              </div>

              <div className="search-box">
                <input
                  type="search"
                  value={classSearch}
                  onChange={(e) => setClassSearch(e.target.value)}
                  placeholder="Tìm mã lớp, tên lớp hoặc đợt..."
                />
              </div>

              <div
                className="segmented-tabs"
                style={isConvertingFromTrial ? { gridTemplateColumns: 'repeat(2, 1fr)' } : undefined}
                role="tablist"
                aria-label="Phân loại lớp học"
              >
                {(isConvertingFromTrial
                  ? ([
                      { key: 'live', label: 'LIVE', count: classCounts.live },
                      { key: 'recording', label: 'Record', count: classCounts.recording },
                    ] as const)
                  : ([
                      { key: 'live', label: 'LIVE', count: classCounts.live },
                      { key: 'recording', label: 'Record', count: classCounts.recording },
                      { key: 'trial', label: 'Học thử', count: classCounts.trial },
                    ] as const)
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={classCategoryTab === tab.key}
                    className={`segmented-tabs__item ${
                      classCategoryTab === tab.key ? 'segmented-tabs__item--active' : ''
                    }`}
                    onClick={() => setClassCategoryTab(tab.key)}
                  >
                    <span>{tab.label}</span>
                    <span className="segmented-tabs__count">{tab.count}</span>
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="class-group-header">
                <span>{getClassCategoryLabel(classCategoryTab)}</span>
                <span>Mới nhất trước</span>
              </div>
              {activeTabClasses.map((cls, idx) => {
                const cat = getClassCategory(cls);
                const batchText = formatBatchLabel(cls.batch);
                const alreadyInClass = alreadyEnrolledClassIds.has(cls.id);
                return (
                  <button
                    key={cls.id}
                    type="button"
                    className="student-card"
                    disabled={alreadyInClass}
                    style={{
                      borderColor: cls.id === selectedClassId ? 'var(--moly-action)' : undefined,
                      background: cls.id === selectedClassId ? 'var(--moly-soft)' : undefined,
                    }}
                    onClick={() => handleSelectClass(cls)}
                  >
                    <div className="student-card__top">
                      <span className="student-card__name">
                        {cls.code} · {cls.name}
                      </span>
                      {alreadyInClass ? (
                        <span className="pill pill--danger">Đã ghi danh</span>
                      ) : (
                        <span className={`pill pill--${cat}`}>
                          {cat === 'trial' ? 'Học thử' : cat === 'recording' ? 'Record' : 'LIVE'}
                        </span>
                      )}
                    </div>
                    <div className="student-card__bottom">
                      <span className="student-card__meta">
                        {cls.courseTitle}
                        {batchText ? ` · ${batchText}` : ''}
                        {idx === 0 ? ' · Mới nhất' : ''}
                      </span>
                      <span className="student-card__money" style={{ color: 'var(--moly-brand)' }}>
                        {cls.isTrial || cls.tuitionFee <= 0 ? '0 ₫' : formatVnd(cls.tuitionFee)}
                      </span>
                    </div>
                  </button>
                );
              })}
              {activeTabClasses.length === 0 && (
                <div className="empty-state">
                  Không có lớp phù hợp trong mục {getClassCategoryLabel(classCategoryTab)}.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* EXISTING STUDENT PICKER SHEET (RE-ENROLL MULTI-CLASS) */}
      {showStudentPicker && (
        <div
          className="sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Chọn học viên cũ"
        >
          <div className="sheet">
            <div className="sheet-sticky-head">
              <div className="sheet__handle" aria-hidden="true" />
              <div className="header-row">
                <h2 className="page-title" style={{ fontSize: 19 }}>
                  Chọn học viên cũ
                </h2>
                <button
                  type="button"
                  className="text-link-btn"
                  onClick={() => setShowStudentPicker(false)}
                >
                  Đóng
                </button>
              </div>
              <div className="search-box">
                <input
                  type="search"
                  value={studentPickerSearch}
                  onChange={(e) => setStudentPickerSearch(e.target.value)}
                  placeholder="Tìm tên, mã CSCA, SĐT hoặc email..."
                />
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {filteredStudentProfiles.slice(0, 40).map((profile) => (
                <button
                  key={profile.key}
                  type="button"
                  className="student-card"
                  onClick={() => handlePrefillExisting(profile)}
                >
                  <div className="student-card__top">
                    <span className="student-card__name">{profile.studentName}</span>
                    <span className="pill pill--soft">
                      {profile.studentCode || 'Chưa có mã'}
                    </span>
                  </div>
                  <div className="student-card__meta">
                    {[profile.phoneNumber, profile.email, profile.hometown]
                      .filter(Boolean)
                      .join(' · ') || 'Chưa cập nhật liên hệ'}
                  </div>
                  <div className="chip-row" style={{ marginTop: 2 }}>
                    {profile.enrolledClasses.map((ec) => (
                      <span key={ec.classId} className="pill pill--muted">
                        Đã học: {ec.classCode}
                      </span>
                    ))}
                  </div>
                </button>
              ))}
              {filteredStudentProfiles.length === 0 && (
                <div className="empty-state">Không tìm thấy hồ sơ học viên phù hợp.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* QUICK CREATE CLASS / COURSE SHEET */}
      {showQuickCreate && (
        <QuickCreateClassSheet
          courses={courses}
          liveClasses={classes.filter((c) => c.classType === 'LIVE' && !c.isTrial)}
          existingClasses={classes}
          canCreateClass={canCreateClass}
          canCreateCourse={canCreateCourse}
          onClose={() => setShowQuickCreate(false)}
          onClassCreated={handleClassCreated}
          onCourseCreated={handleCourseCreated}
        />
      )}

      {/* CONFIRMATION BOTTOM SHEET (02-V2-C) */}
      {showConfirm && confirmSummary && (
        <ConfirmEnrollSheet
          summary={confirmSummary}
          isSubmitting={submitting}
          errorMessage={submitError}
          isTimeoutError={isTimeoutError}
          onCancel={() => setShowConfirm(false)}
          onConfirm={handleConfirmSubmit}
          onInspectList={() => navigate('/students')}
        />
      )}
    </>
  );
}
