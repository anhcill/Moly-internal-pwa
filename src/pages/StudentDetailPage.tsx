import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useOnlineStatus } from '../components/OfflineBanner';
import {
  ReceivableActionSheet,
  type ReceivableActionMode,
} from '../components/ReceivableActionSheet';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import {
  buildUniqueStudentProfiles,
  formatVnd,
  resolveReceivableFinancialState,
} from '../lib/tuition';
import {
  PaymentStatus,
  PERMISSIONS,
  type CscaStudentDirectoryDto,
  type StudentReceivableDto,
} from '../types/api';

function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function toZaloPhone(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 9) return null;
  if (digits.startsWith('84')) return `0${digits.slice(2)}`;
  return digits;
}

export function StudentDetailPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams<{ classId: string; studentId: string }>();
  const queryClient = useQueryClient();
  const online = useOnlineStatus();
  const { hasPermission } = useAuth();

  const canManageStudents = hasPermission(PERMISSIONS.CscaStudentsManage);
  const canViewFinance = hasPermission(PERMISSIONS.FinanceReportsView);
  const canViewTx = hasPermission(PERMISSIONS.FinanceTransactionsView);
  const canManageFinance = hasPermission(PERMISSIONS.FinanceTransactionsManage);
  const canViewClasses = hasPermission(PERMISSIONS.CscaClassesView);

  const navState = location.state as { student?: CscaStudentDirectoryDto } | null;

  const [activeAction, setActiveAction] = useState<ReceivableActionMode | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [grantingVip, setGrantingVip] = useState(false);

  const directoryQuery = useQuery({
    queryKey: ['csca-students', ''],
    queryFn: () => bffApi.getStudents(),
    staleTime: 15_000,
  });

  const receivablesQuery = useQuery({
    queryKey: ['finance-receivables'],
    queryFn: () => bffApi.getReceivables(),
    enabled: canViewFinance,
    staleTime: 15_000,
  });

  const directory = directoryQuery.data ?? [];

  const student = useMemo(() => {
    const fresh = directory.find(
      (s) => s.id === params.studentId && s.classId === params.classId,
    );
    if (fresh) return fresh;
    if (navState?.student && navState.student.id === params.studentId) {
      return navState.student;
    }
    return null;
  }, [directory, params.studentId, params.classId, navState]);

  const receivable = useMemo(() => {
    if (!student || !receivablesQuery.data) return null;
    return (
      receivablesQuery.data.find(
        (r) => r.studentId === student.id && r.classId === student.classId,
      ) ?? null
    );
  }, [student, receivablesQuery.data]);

  const attendanceReportQuery = useQuery({
    queryKey: ['csca-class-attendance-report', student?.classId ?? ''],
    queryFn: () => bffApi.getClassAttendanceReport(student!.classId),
    enabled: Boolean(student?.classId && canViewClasses),
    staleTime: 30_000,
  });

  const molyVipQuery = useQuery({
    queryKey: ['moly-vip-student', student?.email?.trim().toLowerCase() ?? ''],
    queryFn: () =>
      bffApi.getMolyVipLiveStudents({
        search: student!.email!.trim(),
        classType: 'ALL',
        paymentFilter: 'All',
        includeTrial: true,
      }),
    enabled: Boolean(student?.email?.trim() && canViewClasses),
    staleTime: 30_000,
  });

  const studentTransactionsQuery = useQuery({
    queryKey: ['student-tx-history', student?.id ?? ''],
    queryFn: () => bffApi.getFinanceTransactions({ pageIndex: 1, pageSize: 100 }),
    enabled: Boolean(student && canViewTx && !student.isTrial),
    staleTime: 30_000,
  });

  const otherEnrollments = useMemo(() => {
    if (!student) return [];
    const profiles = buildUniqueStudentProfiles(directory);
    const code = student.studentCode?.trim().toUpperCase();
    const matched = profiles.find((p) =>
      code ? p.studentCode.trim().toUpperCase() === code : p.representative.id === student.id,
    );
    if (!matched) return [];
    return directory.filter(
      (row) =>
        row.id !== student.id &&
        ((code && row.studentCode?.trim().toUpperCase() === code) ||
          (matched.enrolledClassIds.includes(row.classId) &&
            row.studentName === matched.studentName)),
    );
  }, [student, directory]);

  const multiClassTotals = useMemo(() => {
    if (!student || otherEnrollments.length === 0) return null;
    const all = [student, ...otherEnrollments];
    let payable = 0;
    let paid = 0;
    let debt = 0;
    for (const row of all) {
      if (row.isTrial || row.paymentStatus === PaymentStatus.Cancelled) continue;
      payable += row.payableAmount;
      paid += row.paidAmount;
      debt += row.debtAmount;
    }
    return { classCount: all.length, payable, paid, debt };
  }, [student, otherEnrollments]);

  const attendanceForStudent = useMemo(() => {
    if (!student || !attendanceReportQuery.data) return null;
    return (
      attendanceReportQuery.data.students.find((s) => s.studentId === student.id) ?? null
    );
  }, [student, attendanceReportQuery.data]);

  const molyVipInfo = useMemo(() => {
    if (!student?.email?.trim() || !molyVipQuery.data) return null;
    const emailLower = student.email.trim().toLowerCase();
    return (
      molyVipQuery.data.students.find((s) => s.email.trim().toLowerCase() === emailLower) ?? null
    );
  }, [student?.email, molyVipQuery.data]);

  const studentPaymentHistory = useMemo(() => {
    if (!student || !studentTransactionsQuery.data?.items) return [];
    const nameNeedle = student.studentName.trim().toLowerCase();
    const codeNeedle = student.studentCode?.trim().toLowerCase() || '';
    return studentTransactionsQuery.data.items
      .filter((tx) => {
        if (receivable && tx.referenceId === receivable.id) return true;
        if (tx.referenceId === student.id) return true;
        const hay = `${tx.description} ${tx.referenceTitle ?? ''}`.toLowerCase();
        if (codeNeedle && hay.includes(codeNeedle)) return true;
        return nameNeedle.length >= 4 && hay.includes(nameNeedle);
      })
      .slice(0, 10);
  }, [student, receivable, studentTransactionsQuery.data?.items]);

  if (directoryQuery.isLoading && !student) {
    return (
      <>
        <header className="app-topbar">
          <div className="app-topbar__left">
            <button
              type="button"
              className="app-topbar__back"
              onClick={() => navigate('/students')}
              aria-label="Quay lại"
            >
              ←
            </button>
            <h1 className="app-topbar__title">Chi tiết học viên</h1>
          </div>
        </header>
        <main className="page-content">
          <div className="card empty-state">Đang tải hồ sơ học viên...</div>
        </main>
      </>
    );
  }

  if (!student) {
    return (
      <>
        <header className="app-topbar">
          <div className="app-topbar__left">
            <button
              type="button"
              className="app-topbar__back"
              onClick={() => navigate('/students')}
              aria-label="Quay lại"
            >
              ←
            </button>
            <h1 className="app-topbar__title">Không tìm thấy</h1>
          </div>
        </header>
        <main className="page-content">
          <div className="card empty-state">
            Không tìm thấy hồ sơ học viên trong lớp này (có thể đã bị xóa).
            <div style={{ marginTop: 12 }}>
              <button type="button" className="btn btn--primary" onClick={() => navigate('/students')}>
                Về danh sách học viên
              </button>
            </div>
          </div>
        </main>
      </>
    );
  }

  const finance = resolveReceivableFinancialState(student, receivable);
  const zaloPhone = toZaloPhone(student.phoneNumber);

  const handleCopyReminder = async () => {
    const duePart = finance.dueDate ? ` (hạn đóng ${formatDate(finance.dueDate)})` : '';
    const text =
      finance.outstandingAmount > 0
        ? `Chào bạn ${student.studentName}, MOLY CSCA nhắc nhẹ học phí lớp ${student.classCode} (${student.className}): còn ${formatVnd(finance.outstandingAmount)}${duePart}. Cảm ơn bạn nhiều nhé!`
        : `Chào bạn ${student.studentName}, xác nhận học phí lớp ${student.classCode} (${student.className}) đã hoàn tất (${formatVnd(finance.netPaidAmount)}). Chúc bạn học tốt cùng MOLY!`;

    try {
      await navigator.clipboard.writeText(text);
      setFeedbackBanner('Đã copy mẫu tin nhắn Zalo / nhắc học phí vào bộ nhớ tạm.');
    } catch {
      setFeedbackBanner(text);
    }
  };

  const handleGrantMolyVip = async () => {
    if (!student.email?.trim() || grantingVip || !online) return;
    setGrantingVip(true);
    try {
      const res = await bffApi.grantMolyVip({
        targets: [
          {
            email: student.email.trim(),
            studentName: student.studentName,
            sourceClassCodes: student.classCode,
          },
        ],
        subjectMode: 'MissingOnly',
        tier: 'vip',
        useClassEndDate: true,
        allowPending: true,
        sendEmail: true,
        reason: `Duyệt nhanh trên PWA cho lớp ${student.classCode}`,
      });
      await queryClient.invalidateQueries({ queryKey: ['moly-vip-student'] });
      const first = res.results[0];
      setFeedbackBanner(
        first?.message ||
          `Đã xử lý cấp VIP Moly (${res.grantedCount} cấp ngay, ${res.pendingCount} chờ kích hoạt).`,
      );
    } catch (err) {
      setFeedbackBanner(
        err instanceof Error ? err.message : 'Không thể cấp VIP Moly cho học viên.',
      );
    } finally {
      setGrantingVip(false);
    }
  };

  const handleReceivableUpdated = async (_updated: StudentReceivableDto, message: string) => {
    setActiveAction(null);
    setFeedbackBanner(message);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['csca-students'] }),
      queryClient.invalidateQueries({ queryKey: ['finance-receivables'] }),
      queryClient.invalidateQueries({ queryKey: ['student-tx-history'] }),
      queryClient.invalidateQueries({ queryKey: ['csca-classes'] }),
      queryClient.invalidateQueries({ queryKey: ['csca-classes-all'] }),
    ]);
  };

  const handleStudentRemoved = async () => {
    setActiveAction(null);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['csca-students'] }),
      queryClient.invalidateQueries({ queryKey: ['finance-receivables'] }),
      queryClient.invalidateQueries({ queryKey: ['csca-classes'] }),
      queryClient.invalidateQueries({ queryKey: ['csca-classes-all'] }),
    ]);
    navigate('/students', { replace: true });
  };

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar__left">
          <button
            type="button"
            className="app-topbar__back"
            onClick={() => navigate('/students')}
            aria-label="Quay lại danh sách học viên"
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
              {student.studentCode || 'CHƯA CÓ MÃ'} · {student.classCode}
            </div>
            <h1 className="app-topbar__title">{student.studentName}</h1>
          </div>
        </div>
        <StatusBadge status={student.paymentStatus} isTrial={student.isTrial} />
      </header>

      <main className="page-content">
        {feedbackBanner && (
          <div className="alert alert--success" role="status">
            <span>{feedbackBanner}</span>
          </div>
        )}

        {/* 1-TAP MOBILE QUICK CONTACT & DEBT REMINDER BAR */}
        <div className="chip-row">
          {student.phoneNumber && (
            <a
              href={`tel:${student.phoneNumber}`}
              className="btn btn--secondary btn--sm"
              style={{ textDecoration: 'none' }}
            >
              📞 Gọi điện
            </a>
          )}
          {zaloPhone && (
            <a
              href={`https://zalo.me/${zaloPhone}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn--secondary btn--sm"
              style={{ textDecoration: 'none' }}
            >
              💬 Mở Zalo
            </a>
          )}
          {!student.isTrial && (
            <button
              type="button"
              className="btn btn--neutral btn--sm"
              onClick={handleCopyReminder}
            >
              📋 Copy nhắc học phí
            </button>
          )}
        </div>

        {/* TRIAL -> OFFICIAL CONVERSION CALLOUT */}
        {student.isTrial && canManageStudents && (
          <section
            className="card"
            style={{ background: 'var(--moly-soft)', borderColor: 'var(--moly-border)' }}
          >
            <div className="card-heading">
              <h2 className="card-title">Học viên lớp học thử (0 ₫)</h2>
              <span className="pill pill--trial">Học thử</span>
            </div>
            <p className="student-card__meta" style={{ margin: 0 }}>
              Chuyển sang lớp chính thức có phí sẽ tạo ghi danh mới, giữ nguyên mã{' '}
              <strong>{student.studentCode || 'hồ sơ'}</strong> và không xóa lịch sử học thử.
            </p>
            <button
              type="button"
              className="btn btn--primary btn--full"
              onClick={() =>
                navigate('/students/new', {
                  state: { prefillStudent: student, convertFromTrial: true },
                })
              }
            >
              Chuyển sang lớp chính thức
            </button>
          </section>
        )}

        {/* CARD 1: PROFILE & CLASS */}
        <section className="card">
          <div className="card-heading">
            <h2 className="card-title">Hồ sơ &amp; lớp học</h2>
            {canManageStudents && (
              <button
                type="button"
                className="text-link-btn"
                onClick={() =>
                  navigate(`/students/${student.classId}/${student.id}/edit`, {
                    state: { student },
                  })
                }
              >
                Sửa hồ sơ / giảm giá
              </button>
            )}
          </div>

          <div className="kv-card">
            <div className="kv-row">
              <span className="kv-row__label">Lớp học</span>
              <button
                type="button"
                className="text-link-btn"
                style={{ padding: 0, textAlign: 'right' }}
                onClick={() => navigate(`/classes/${student.classId}`)}
              >
                {student.classCode} · {student.className} →
              </button>
            </div>
            <div className="kv-row">
              <span className="kv-row__label">Khóa học</span>
              <span className="kv-row__value">{student.courseTitle || '—'}</span>
            </div>
            <div className="kv-row">
              <span className="kv-row__label">Tuổi · Quê quán</span>
              <span className="kv-row__value">
                {[student.age ? `${student.age} tuổi` : null, student.hometown]
                  .filter(Boolean)
                  .join(' · ') || '—'}
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-row__label">Điện thoại</span>
              <span className="kv-row__value">
                {student.phoneNumber ? (
                  <a href={`tel:${student.phoneNumber}`} style={{ color: 'var(--moly-action)' }}>
                    {student.phoneNumber}
                  </a>
                ) : (
                  '—'
                )}
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-row__label">Email</span>
              <span className="kv-row__value">
                {student.email ? (
                  <a href={`mailto:${student.email}`} style={{ color: 'var(--moly-action)' }}>
                    {student.email}
                  </a>
                ) : (
                  '—'
                )}
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-row__label">Ngày ghi danh</span>
              <span className="kv-row__value">{formatDate(student.joinedAt)}</span>
            </div>
            {student.notes && (
              <div className="kv-row">
                <span className="kv-row__label">Ghi chú</span>
                <span className="kv-row__value">{student.notes}</span>
              </div>
            )}
          </div>

          {canManageStudents && (
            <button
              type="button"
              className="btn btn--neutral btn--full"
              onClick={() =>
                navigate('/students/new', {
                  state: { prefillStudent: student },
                })
              }
            >
              + Ghi danh thêm lớp khác
            </button>
          )}
        </section>

        {/* CARD 2: TUITION & RECEIVABLE LEDGER */}
        <section className="card">
          <div className="card-heading">
            <h2 className="card-title">Học phí &amp; công nợ</h2>
            <span className="pill pill--muted">
              {finance.hasPersistedReceivable ? 'Đã mở sổ công nợ' : 'Ghi danh ban đầu'}
            </span>
          </div>

          <div className="kv-card">
            <div className="kv-row">
              <span className="kv-row__label">Học phí gốc</span>
              <span className="kv-row__value">
                {student.isTrial ? '0 ₫ (Học thử)' : formatVnd(student.tuitionFee)}
              </span>
            </div>
            {student.discountAmount > 0 && (
              <div className="kv-row">
                <span className="kv-row__label">Giảm giá</span>
                <span className="kv-row__value">
                  -{formatVnd(student.discountAmount)}
                  {student.discountNote ? ` (${student.discountNote})` : ''}
                </span>
              </div>
            )}
            <div className="kv-row">
              <span className="kv-row__label">Phải thu</span>
              <span className="kv-row__value">{formatVnd(finance.payableAmount)}</span>
            </div>
            <div className="kv-row">
              <span className="kv-row__label">Đã thu ròng</span>
              <span className="kv-row__value" style={{ color: 'var(--moly-success)' }}>
                {formatVnd(finance.netPaidAmount)}
              </span>
            </div>
            {finance.refundedAmount > 0 && (
              <div className="kv-row">
                <span className="kv-row__label">Tổng đã hoàn</span>
                <span className="kv-row__value" style={{ color: 'var(--moly-danger)' }}>
                  {formatVnd(finance.refundedAmount)}
                </span>
              </div>
            )}
            <div className="kv-row">
              <span className="kv-row__label">Còn nợ</span>
              <span
                className="kv-row__value"
                style={{
                  color:
                    finance.outstandingAmount > 0
                      ? 'var(--moly-warning)'
                      : 'var(--moly-success)',
                  fontSize: 15,
                }}
              >
                {formatVnd(finance.outstandingAmount)}
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-row__label">Hẹn trả nợ</span>
              <span className="kv-row__value">{formatDate(finance.dueDate)}</span>
            </div>
          </div>

          {!student.isTrial && (
            <div className="student-card__meta">
              {finance.hasPersistedReceivable
                ? 'Đã có sổ công nợ: thu thêm, hoàn tiền, hẹn nợ và hủy thực hiện qua phiếu tài chính bên dưới.'
                : 'Khoản đóng ban đầu gắn trực tiếp trên hồ sơ ghi danh (không tạo mã phiếu thu giả). Phiếu thu/hoàn bổ sung sẽ tự tạo sổ công nợ.'}
            </div>
          )}
        </section>

        {/* CARD 3: FINANCIAL ACTIONS */}
        {!student.isTrial && canManageFinance && !finance.isCancelled && (
          <section className="card">
            <h2 className="card-title">Thao tác tài chính</h2>
            <div className="row-2">
              <button
                type="button"
                className="btn btn--primary btn--sm"
                disabled={!finance.canRecordReceipt || !online}
                onClick={() => setActiveAction('receipt')}
              >
                Thu thêm
              </button>
              <button
                type="button"
                className="btn btn--neutral btn--sm"
                disabled={!finance.canRecordRefund || !online}
                onClick={() => setActiveAction('refund')}
              >
                Hoàn tiền
              </button>
              <button
                type="button"
                className="btn btn--neutral btn--sm"
                disabled={!online}
                onClick={() => setActiveAction('dueDate')}
              >
                Hẹn trả nợ
              </button>
              <button
                type="button"
                className="btn btn--danger btn--sm"
                disabled={!online}
                onClick={() => setActiveAction('cancel')}
              >
                Hủy công nợ
              </button>
            </div>
          </section>
        )}

        {/* CARD 4: MOLY VIP STATUS & QUICK GRANT */}
        {student.email && molyVipInfo && (
          <section className="card">
            <div className="card-heading">
              <h2 className="card-title">Tài khoản VIP Moly</h2>
              <span
                className={`pill ${
                  molyVipInfo.syncStatus === 'Covered'
                    ? 'pill--success'
                    : molyVipInfo.syncStatus === 'PendingCreated'
                      ? 'pill--soft'
                      : 'pill--warning'
                }`}
              >
                {molyVipInfo.syncStatusLabel || molyVipInfo.syncStatus}
              </span>
            </div>
            <div className="kv-card">
              <div className="kv-row">
                <span className="kv-row__label">Gói hiện tại</span>
                <span className="kv-row__value">
                  {molyVipInfo.molyIsActiveVip
                    ? `${molyVipInfo.molyTier.toUpperCase()} · Hết hạn ${formatDate(molyVipInfo.molyExpiresAt)}`
                    : molyVipInfo.molyExists
                      ? 'Chưa kích hoạt VIP'
                      : 'Chưa đăng ký tài khoản Moly'}
                </span>
              </div>
              {molyVipInfo.requiredSubjects.length > 0 && (
                <div className="kv-row">
                  <span className="kv-row__label">Môn cần có</span>
                  <span className="kv-row__value">{molyVipInfo.requiredSubjects.join(', ')}</span>
                </div>
              )}
              {molyVipInfo.missingSubjects.length > 0 && (
                <div className="kv-row">
                  <span className="kv-row__label">Môn còn thiếu</span>
                  <span className="kv-row__value" style={{ color: 'var(--moly-warning)' }}>
                    {molyVipInfo.missingSubjects.join(', ')}
                  </span>
                </div>
              )}
            </div>
            {canManageStudents &&
              (molyVipInfo.syncStatus === 'NeedsGrant' ||
                molyVipInfo.syncStatus === 'MissingSubjects' ||
                molyVipInfo.syncStatus === 'NeedsPending' ||
                molyVipInfo.syncStatus === 'Expired') && (
                <button
                  type="button"
                  className="btn btn--primary btn--sm btn--full"
                  disabled={!online || grantingVip}
                  onClick={handleGrantMolyVip}
                >
                  {grantingVip ? 'Đang cấp VIP Moly...' : '⚡ Duyệt cấp VIP Moly ngay'}
                </button>
              )}
          </section>
        )}

        {/* CARD 5: STUDENT ATTENDANCE SUMMARY */}
        {attendanceForStudent && (
          <section className="card">
            <div className="card-heading">
              <h2 className="card-title">Chuyên cần lớp {student.classCode}</h2>
              <span
                className={`pill ${
                  attendanceForStudent.attendanceRatePercent >= 80
                    ? 'pill--success'
                    : attendanceForStudent.attendanceRatePercent >= 60
                      ? 'pill--warning'
                      : 'pill--danger'
                }`}
              >
                {attendanceForStudent.attendanceRatePercent.toFixed(0)}%
              </span>
            </div>
            <div className="summary-strip" style={{ border: 'none', padding: 0 }}>
              <div className="summary-strip__item">
                <span>Có mặt:</span>
                <strong style={{ color: 'var(--moly-success)' }}>
                  {attendanceForStudent.presentCount}
                </strong>
              </div>
              <div className="summary-strip__item">
                <span>Muộn:</span>
                <strong style={{ color: 'var(--moly-warning)' }}>
                  {attendanceForStudent.lateCount}
                </strong>
              </div>
              <div className="summary-strip__item">
                <span>Vắng:</span>
                <strong style={{ color: 'var(--moly-danger)' }}>
                  {attendanceForStudent.absentCount}
                </strong>
              </div>
              <div className="summary-strip__item">
                <span>Phép:</span>
                <strong>{attendanceForStudent.excusedCount}</strong>
              </div>
            </div>
          </section>
        )}

        {/* CARD 6: DETAILED PAYMENT / RECEIPT HISTORY */}
        {studentPaymentHistory.length > 0 && (
          <section className="card">
            <h2 className="card-title">
              Lịch sử phiếu thu / hoàn ({studentPaymentHistory.length})
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {studentPaymentHistory.map((tx) => {
                const isIncome = tx.transactionType === 'Income';
                return (
                  <div key={tx.id} className="kv-card" style={{ gap: 4 }}>
                    <div className="student-card__top">
                      <span style={{ fontWeight: 600, fontSize: 13 }}>{tx.description}</span>
                      <span
                        className="student-card__money"
                        style={{ color: isIncome ? 'var(--moly-success)' : 'var(--moly-danger)' }}
                      >
                        {isIncome ? '+' : '−'}
                        {formatVnd(tx.amount)}
                      </span>
                    </div>
                    <div className="student-card__meta">
                      {formatDate(tx.transactionDate)}
                      {tx.cashAccountName ? ` · ${tx.cashAccountName}` : ''}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* OTHER ENROLLMENTS & MULTI-CLASS AGGREGATE */}
        {otherEnrollments.length > 0 && (
          <section className="card">
            <h2 className="card-title">
              Tổng hợp toàn bộ lớp của học viên ({otherEnrollments.length + 1} lớp)
            </h2>
            {multiClassTotals && (
              <div className="summary-strip">
                <div className="summary-strip__item">
                  <span>Tổng phải thu:</span>
                  <strong>{formatVnd(multiClassTotals.payable)}</strong>
                </div>
                <div className="summary-strip__item">
                  <span>Đã thu:</span>
                  <strong style={{ color: 'var(--moly-success)' }}>
                    {formatVnd(multiClassTotals.paid)}
                  </strong>
                </div>
                <div className="summary-strip__item">
                  <span>Tổng nợ chung:</span>
                  <strong
                    style={{
                      color:
                        multiClassTotals.debt > 0
                          ? 'var(--moly-warning)'
                          : 'var(--moly-success)',
                    }}
                  >
                    {formatVnd(multiClassTotals.debt)}
                  </strong>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {otherEnrollments.map((other) => (
                <button
                  key={other.id}
                  type="button"
                  className="student-card"
                  onClick={() =>
                    navigate(`/students/${other.classId}/${other.id}`, {
                      state: { student: other },
                    })
                  }
                >
                  <div className="student-card__top">
                    <span className="student-card__name">
                      {other.classCode} · {other.className}
                    </span>
                    <StatusBadge status={other.paymentStatus} isTrial={other.isTrial} />
                  </div>
                  <div className="student-card__bottom">
                    <span className="student-card__meta">{other.courseTitle}</span>
                    <span className="student-card__money">
                      {other.isTrial
                        ? '0 ₫'
                        : other.debtAmount > 0
                          ? `Nợ ${formatVnd(other.debtAmount)}`
                          : formatVnd(other.paidAmount)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* REMOVE FROM CLASS */}
        {canManageStudents && (
          <section className="card">
            <div className="card-heading">
              <h2 className="card-title">Xóa khỏi lớp</h2>
              <span className="student-card__meta">Khác hủy công nợ</span>
            </div>
            <p className="student-card__meta" style={{ margin: 0 }}>
              Chỉ xóa được khi học viên chưa phát sinh sổ công nợ. Nếu đã có lịch sử thu/hoàn, hãy
              dùng chức năng Hoàn tiền và Hủy công nợ.
            </p>
            <button
              type="button"
              className="btn btn--danger btn--full"
              disabled={!online}
              onClick={() => setActiveAction('remove')}
            >
              Xóa học viên khỏi lớp {student.classCode}
            </button>
          </section>
        )}
      </main>

      {activeAction && (
        <ReceivableActionSheet
          key={activeAction}
          mode={activeAction}
          student={student}
          finance={finance}
          online={online}
          onClose={() => setActiveAction(null)}
          onSwitchMode={(next) => setActiveAction(next)}
          onReceivableUpdated={handleReceivableUpdated}
          onStudentRemoved={handleStudentRemoved}
        />
      )}
    </>
  );
}
