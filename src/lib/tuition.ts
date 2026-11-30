import {
  PaymentStatus,
  type CscaClassDto,
  type CscaStudentDirectoryDto,
  type PaymentStatusValue,
  type StudentReceivableDto,
} from '../types/api';

export type ClassCategoryKey = 'live' | 'recording' | 'trial';

export function getClassCategory(cls: Pick<CscaClassDto, 'isTrial' | 'tuitionFee' | 'classType'>): ClassCategoryKey {
  if (cls.isTrial || cls.tuitionFee <= 0) return 'trial';
  if (cls.classType.toUpperCase() === 'RECORDING') return 'recording';
  return 'live';
}

export function getClassCategoryLabel(cat: ClassCategoryKey): string {
  switch (cat) {
    case 'live':
      return 'Lớp LIVE';
    case 'recording':
      return 'Lớp Record';
    case 'trial':
      return 'Lớp Học thử';
  }
}

export function sortClassesNewestFirst(classes: readonly CscaClassDto[]): CscaClassDto[] {
  return [...classes].sort((a, b) => {
    const timeA = Date.parse(a.createdAt || '');
    const timeB = Date.parse(b.createdAt || '');
    if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeA !== timeB) {
      return timeB - timeA;
    }
    return b.code.localeCompare(a.code, 'vi');
  });
}

export function formatBatchLabel(batch?: string | null): string {
  const trimmed = batch?.trim();
  if (!trimmed) return '';
  if (/^(đợt|dot|kỳ|ky)\b/i.test(trimmed)) {
    return trimmed;
  }
  return `Đợt ${trimmed}`;
}

export interface PaymentStatusMeta {
  value: PaymentStatusValue;
  label: string;
  shortLabel: string;
  apiName: string;
  tone: 'muted' | 'warning' | 'success' | 'danger' | 'soft';
}

export const PAYMENT_STATUS_LIST: readonly PaymentStatusMeta[] = [
  { value: PaymentStatus.Pending, label: 'Chưa đóng', shortLabel: 'Chưa đóng', apiName: 'Pending', tone: 'danger' },
  { value: PaymentStatus.Partial, label: 'Đóng một phần', shortLabel: 'Đóng 1 phần', apiName: 'Partial', tone: 'warning' },
  { value: PaymentStatus.Paid, label: 'Đã đóng đủ', shortLabel: 'Đã đóng đủ', apiName: 'Paid', tone: 'success' },
  { value: PaymentStatus.Failed, label: 'Thất bại', shortLabel: 'Thất bại', apiName: 'Failed', tone: 'danger' },
  { value: PaymentStatus.Refunded, label: 'Hoàn tiền', shortLabel: 'Hoàn tiền', apiName: 'Refunded', tone: 'soft' },
  { value: PaymentStatus.Cancelled, label: 'Đã hủy', shortLabel: 'Đã hủy', apiName: 'Cancelled', tone: 'muted' },
] as const;

export function getPaymentStatusMeta(status: PaymentStatusValue): PaymentStatusMeta {
  return PAYMENT_STATUS_LIST.find((s) => s.value === status) ?? PAYMENT_STATUS_LIST[0]!;
}

/**
 * Exact mirror of InternalManagement.Desktop.Services.CscaStudentDialog.ResolveAutomaticPaymentStatus
 */
export function resolveAutomaticPaymentStatus(
  payableAmount: number,
  paidAmount: number,
  currentStatus: PaymentStatusValue,
): PaymentStatusValue {
  if (
    currentStatus === PaymentStatus.Failed ||
    currentStatus === PaymentStatus.Refunded ||
    currentStatus === PaymentStatus.Cancelled
  ) {
    return currentStatus;
  }

  if (payableAmount <= 0) {
    return currentStatus;
  }
  if (paidAmount >= payableAmount) {
    return PaymentStatus.Paid;
  }
  return paidAmount <= 0 ? PaymentStatus.Pending : PaymentStatus.Partial;
}

export interface TuitionSummary {
  baseFee: number;
  discountAmount: number;
  payableAmount: number;
  paidAmount: number;
  debtAmount: number;
}

export function calculateTuitionSummary(
  tuitionFee: number,
  isTrial: boolean,
  discountAmount: number,
  paidAmount: number,
): TuitionSummary {
  const baseFee = isTrial || tuitionFee <= 0 ? 0 : Math.max(0, tuitionFee);
  const safeDiscount = Math.max(0, Math.min(discountAmount, baseFee));
  const payableAmount = isTrial ? 0 : Math.max(0, baseFee - safeDiscount);
  const safePaid = Math.max(0, paidAmount);
  const debtAmount = Math.max(0, payableAmount - safePaid);
  return {
    baseFee,
    discountAmount: safeDiscount,
    payableAmount,
    paidAmount: safePaid,
    debtAmount,
  };
}

export function formatVnd(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${new Intl.NumberFormat('vi-VN').format(safe)} ₫`;
}

export function formatMoneyInput(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return new Intl.NumberFormat('vi-VN').format(safe);
}

export function parseMoneyInput(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function normalizeEmail(value?: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed.toUpperCase() : null;
}

export function normalizePhone(value?: string | null): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length > 0 ? digits : trimmed.toUpperCase();
}

export interface DuplicateCandidate {
  student: CscaStudentDirectoryDto;
  reason: 'same_class_code' | 'same_class_email' | 'same_class_phone' | 'email' | 'phone' | 'name';
  blocksSameClass: boolean;
}

export interface UniqueStudentProfile {
  key: string;
  representative: CscaStudentDirectoryDto;
  studentCode: string;
  studentName: string;
  age?: number | null;
  hometown?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  enrolledClassIds: string[];
  enrolledClasses: Array<{
    classId: string;
    classCode: string;
    className: string;
    isTrial: boolean;
  }>;
}

/**
 * Deduplicates directory rows into unique student profiles (1 person -> N classes),
 * keyed by StudentCode first, then normalized email/phone, never merging solely by name.
 */
export function buildUniqueStudentProfiles(
  directory: readonly CscaStudentDirectoryDto[],
): UniqueStudentProfile[] {
  const map = new Map<string, UniqueStudentProfile>();

  for (const row of directory) {
    const codeKey = row.studentCode?.trim().toUpperCase();
    const emailKey = normalizeEmail(row.email);
    const phoneKey = normalizePhone(row.phoneNumber);
    const key = codeKey
      ? `code:${codeKey}`
      : emailKey
        ? `email:${emailKey}`
        : phoneKey
          ? `phone:${phoneKey}`
          : `id:${row.id}`;

    let profile = map.get(key);
    if (!profile) {
      profile = {
        key,
        representative: row,
        studentCode: row.studentCode || '',
        studentName: row.studentName,
        age: row.age,
        hometown: row.hometown,
        email: row.email,
        phoneNumber: row.phoneNumber,
        enrolledClassIds: [],
        enrolledClasses: [],
      };
      map.set(key, profile);
    } else {
      // Fill missing optional fields from newer enrollments if earlier row was sparse
      if (!profile.email && row.email) profile.email = row.email;
      if (!profile.phoneNumber && row.phoneNumber) profile.phoneNumber = row.phoneNumber;
      if (profile.age == null && row.age != null) profile.age = row.age;
      if (!profile.hometown && row.hometown) profile.hometown = row.hometown;
      if (!profile.studentCode && row.studentCode) profile.studentCode = row.studentCode;
    }

    if (!profile.enrolledClassIds.includes(row.classId)) {
      profile.enrolledClassIds.push(row.classId);
      profile.enrolledClasses.push({
        classId: row.classId,
        classCode: row.classCode,
        className: row.className,
        isTrial: row.isTrial,
      });
    }
  }

  return [...map.values()].sort((a, b) => a.studentName.localeCompare(b.studentName, 'vi'));
}

/**
 * Matches backend ValidateUniqueStudentContact & GenerateNextStudentCodeAsync rules.
 * Never auto-merges by name; flags same-class code/email/phone collisions as blocking.
 */
export function findPotentialDuplicates(
  directory: readonly CscaStudentDirectoryDto[],
  input: {
    classId: string;
    editingStudentId?: string | null;
    studentCode?: string | null;
    email?: string | null;
    phoneNumber?: string | null;
    studentName?: string | null;
  },
): DuplicateCandidate[] {
  const targetCode = input.studentCode?.trim().toUpperCase() || null;
  const targetEmail = normalizeEmail(input.email);
  const targetPhone = normalizePhone(input.phoneNumber);
  const targetName = input.studentName?.trim().toLowerCase() ?? '';
  const results: DuplicateCandidate[] = [];
  const seenKeys = new Set<string>();

  for (const item of directory) {
    if (input.editingStudentId && item.id === input.editingStudentId) continue;
    const sameClass = Boolean(input.classId && item.classId === input.classId);

    const itemCode = item.studentCode?.trim().toUpperCase() || null;
    const itemEmail = normalizeEmail(item.email);
    const itemPhone = normalizePhone(item.phoneNumber);

    let reason: DuplicateCandidate['reason'] | null = null;
    if (sameClass && targetCode && itemCode && targetCode === itemCode) {
      reason = 'same_class_code';
    } else if (targetEmail && itemEmail && targetEmail === itemEmail) {
      reason = sameClass ? 'same_class_email' : 'email';
    } else if (targetPhone && targetPhone.length >= 6 && itemPhone && targetPhone === itemPhone) {
      reason = sameClass ? 'same_class_phone' : 'phone';
    } else if (
      !sameClass &&
      targetName.length >= 4 &&
      item.studentName.trim().toLowerCase() === targetName
    ) {
      reason = 'name';
    }

    if (!reason) continue;
    const dedupeKey = `${item.studentCode || item.id}:${sameClass ? 'same' : 'other'}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    results.push({
      student: item,
      reason,
      blocksSameClass:
        reason === 'same_class_code' ||
        reason === 'same_class_email' ||
        reason === 'same_class_phone',
    });
  }

  return results.sort((a, b) => Number(b.blocksSameClass) - Number(a.blocksSameClass)).slice(0, 4);
}

export interface StudentFormValidationInput {
  classId: string;
  studentName: string;
  ageText: string;
  email: string;
  tuitionFee: number;
  isTrial: boolean;
  discountAmount: number;
  paidAmount: number;
  paymentStatus: PaymentStatusValue;
}

export interface StudentFormErrors {
  classId?: string;
  studentName?: string;
  age?: string;
  email?: string;
  discountAmount?: string;
  paidAmount?: string;
  paymentStatus?: string;
}

export function validateStudentForm(input: StudentFormValidationInput): StudentFormErrors {
  const errors: StudentFormErrors = {};

  if (!input.classId) {
    errors.classId = 'Vui lòng chọn lớp học đăng ký.';
  }

  if (!input.studentName.trim()) {
    errors.studentName = 'Tên học viên không được để trống.';
  }

  if (input.ageText.trim() !== '') {
    const parsedAge = Number(input.ageText.trim());
    if (!Number.isInteger(parsedAge) || parsedAge < 1 || parsedAge > 120) {
      errors.age = 'Tuổi phải là số nguyên từ 1 đến 120.';
    }
  }

  const trimmedEmail = input.email.trim();
  if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    errors.email = 'Email chưa đúng định dạng.';
  }

  const maxFee = input.isTrial ? 0 : Math.max(0, input.tuitionFee);
  if (input.discountAmount < 0 || input.discountAmount > maxFee) {
    errors.discountAmount = `Mức giảm giá phải từ 0 đến ${formatVnd(maxFee)}.`;
  }

  const payable = input.isTrial ? 0 : Math.max(0, maxFee - Math.max(0, input.discountAmount));
  if (input.paidAmount < 0) {
    errors.paidAmount = 'Số tiền đã đóng không được âm.';
  } else if (input.paidAmount > payable) {
    errors.paidAmount = `Số tiền đã đóng không được vượt quá học phí phải thu (${formatVnd(payable)}).`;
  }

  if (input.paidAmount > 0 && input.paymentStatus === PaymentStatus.Cancelled) {
    errors.paymentStatus = 'Học viên đã hủy không thể có số tiền đã đóng lớn hơn 0.';
  }

  return errors;
}

export interface ReceivableFinancialState {
  receivableId: string;
  payableAmount: number;
  /** Net collected amount (= stored PaidAmount - RefundedAmount). Never subtract refundedAmount again. */
  netPaidAmount: number;
  refundedAmount: number;
  outstandingAmount: number;
  dueDate: string | null;
  status: string;
  isCancelled: boolean;
  canRecordReceipt: boolean;
  canRecordRefund: boolean;
  canCancelReceivable: boolean;
  hasPersistedReceivable: boolean;
}

/**
 * Resolves authoritative financial numbers for a student enrollment, combining
 * CscaStudentDirectoryDto with live StudentReceivableDto (when loaded).
 * Strictly avoids the Desktop double-subtraction bug on refundedAmount.
 */
export function resolveReceivableFinancialState(
  student: CscaStudentDirectoryDto,
  receivable?: StudentReceivableDto | null,
): ReceivableFinancialState {
  const isCancelled =
    receivable?.status === 'Cancelled' || student.paymentStatus === PaymentStatus.Cancelled;

  const payableAmount = student.isTrial
    ? 0
    : receivable
      ? Math.max(0, receivable.payableAmount)
      : Math.max(0, student.payableAmount);

  // FinanceWorkspaceService.ReceivableDto already returns PaidAmount = NetPaid(row)
  const netPaidAmount = student.isTrial
    ? 0
    : receivable
      ? Math.max(0, receivable.paidAmount)
      : Math.max(0, student.paidAmount);

  const refundedAmount = receivable ? Math.max(0, receivable.refundedAmount) : 0;

  const outstandingAmount =
    student.isTrial || isCancelled
      ? 0
      : receivable
        ? Math.max(0, receivable.outstandingAmount)
        : Math.max(0, payableAmount - netPaidAmount);

  const hasPersistedReceivable = Boolean(receivable && receivable.id !== student.id);

  return {
    receivableId: receivable?.id ?? student.id,
    payableAmount,
    netPaidAmount,
    refundedAmount,
    outstandingAmount,
    dueDate: receivable?.dueDate ?? student.debtDueDate ?? null,
    status: receivable?.status ?? (isCancelled ? 'Cancelled' : outstandingAmount === 0 ? 'Paid' : 'Open'),
    isCancelled,
    canRecordReceipt: !student.isTrial && !isCancelled && outstandingAmount > 0,
    canRecordRefund: !student.isTrial && !isCancelled && netPaidAmount > 0,
    canCancelReceivable: !student.isTrial && !isCancelled && netPaidAmount === 0,
    hasPersistedReceivable,
  };
}

export function generateCashIdempotencyKey(prefix: 'rcpt' | 'rfnd', targetId: string): string {
  const shortId = targetId.replace(/-/g, '').slice(0, 12);
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${shortId}-${rand}`;
}

export function getTodayDateInputValue(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function validateCashAction(input: {
  mode: 'receipt' | 'refund';
  amount: number;
  maxAmount: number;
  dateInput: string;
  todayInput?: string;
}): string | null {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return input.mode === 'receipt'
      ? 'Số tiền thu phải lớn hơn 0.'
      : 'Số tiền hoàn phải lớn hơn 0.';
  }
  if (input.amount > input.maxAmount) {
    return input.mode === 'receipt'
      ? `Số tiền thu vượt công nợ còn lại (${formatVnd(input.maxAmount)}).`
      : `Số tiền hoàn vượt số tiền đã thu ròng (${formatVnd(input.maxAmount)}).`;
  }
  const today = input.todayInput ?? getTodayDateInputValue();
  if (input.dateInput && input.dateInput > today) {
    return input.mode === 'receipt'
      ? 'Ngày thực thu không được ở tương lai.'
      : 'Ngày hoàn tiền không được ở tương lai.';
  }
  return null;
}
