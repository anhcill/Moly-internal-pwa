import type {
  EmployeeDto,
  EmploymentTypeValue,
  PartTimeCalculationMethodValue,
} from '../types/api';

export const CLASS_STAFF_ROLE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'Teacher', label: 'Giáo viên' },
  { value: 'TeachingAssistant', label: 'Trợ giảng' },
  { value: 'Mentor', label: 'Mentor' },
];

export const EMPLOYEE_STATUS_OPTIONS: Array<{ value: string; label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }> = [
  { value: 'Active', label: 'Đang làm', tone: 'success' },
  { value: 'Probation', label: 'Thử việc', tone: 'warning' },
  { value: 'OnLeave', label: 'Nghỉ phép', tone: 'neutral' },
  { value: 'Resigned', label: 'Đã nghỉ việc', tone: 'danger' },
  { value: 'Blacklisted', label: 'Hạn chế', tone: 'danger' },
];

export function formatStaffRoleLabel(role: string | null | undefined): string {
  const normalized = (role || '').trim().toLowerCase();
  if (normalized === 'teacher') return 'Giáo viên';
  if (normalized === 'teachingassistant' || normalized === 'ta') return 'Trợ giảng';
  if (normalized === 'mentor') return 'Mentor';
  return role || 'Nhân sự';
}

export function getEmployeeStatusMeta(status: string | null | undefined): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
} {
  const s = (status || '').trim().toLowerCase();
  if (s === 'active') return { label: 'Đang làm', tone: 'success' };
  if (s === 'probation') return { label: 'Thử việc', tone: 'warning' };
  if (s === 'onleave' || s === 'on_leave') return { label: 'Nghỉ phép', tone: 'neutral' };
  if (s === 'resigned' || s === 'inactive') return { label: 'Đã nghỉ việc', tone: 'danger' };
  if (s === 'blacklisted') return { label: 'Hạn chế', tone: 'danger' };
  return { label: status || 'Không rõ', tone: 'neutral' };
}

export function isEmployeeAssignableToClass(employee: EmployeeDto): boolean {
  const s = (employee.status || '').trim().toLowerCase();
  return s !== 'resigned' && s !== 'inactive' && s !== 'blacklisted';
}

export function isMirrorRecordClass(cls: {
  classType?: string | null;
  recordingContentMode?: string | null;
  sourceLiveClassId?: string | null;
}): boolean {
  if ((cls.classType || '').toUpperCase() !== 'RECORDING') return false;
  if ((cls.recordingContentMode || '').toUpperCase() === 'MIRROR') return true;
  return Boolean(cls.sourceLiveClassId);
}

export interface EmployeeFormValidationInput {
  fullName: string;
  email: string;
  employmentType: EmploymentTypeValue;
  baseSalary: number;
  partTimeCalculationMethod: PartTimeCalculationMethodValue | null;
  partTimeUnitRate: number | null;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
}

/**
 * Mirrors EmployeeService.cs validation rules (compensation, required email, and bank details).
 */
export function validateEmployeeForm(input: EmployeeFormValidationInput): string | null {
  if (!input.fullName.trim()) {
    return 'Họ và tên nhân sự không được để trống.';
  }

  const email = input.email.trim();
  if (!email) {
    return 'Vui lòng nhập email nhân sự (bắt buộc để định danh và đồng bộ giáo viên lên LMS).';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return 'Địa chỉ email không đúng định dạng.';
  }

  if (!Number.isFinite(input.baseSalary) || input.baseSalary < 0) {
    return 'Lương cơ bản không được âm.';
  }

  if (input.employmentType === 1) {
    if (input.partTimeCalculationMethod === null) {
      return 'Nhân sự bán thời gian phải chọn cách tính lương theo giờ, theo ca hoặc theo đầu việc.';
    }
    if (input.partTimeCalculationMethod !== 2) {
      if (input.partTimeUnitRate === null || !Number.isFinite(input.partTimeUnitRate) || input.partTimeUnitRate <= 0) {
        return 'Nhân sự bán thời gian theo giờ/ca phải có đơn giá lớn hơn 0.';
      }
    } else if ((input.partTimeUnitRate ?? 0) > 0) {
      return 'Nhân sự theo đầu việc nhập đơn giá ở từng đầu việc, không đặt đơn giá thời gian.';
    }
  }

  const bankName = input.bankName.trim();
  const bankAcc = input.bankAccountNumber.replace(/[\s-]/g, '').toUpperCase();
  const bankHolder = input.bankAccountHolder.trim();
  const hasAnyBank = Boolean(bankName || bankAcc || bankHolder);
  if (hasAnyBank) {
    if (!bankName || !bankAcc || !bankHolder) {
      return 'Thông tin chuyển khoản phải điền đủ ngân hàng, số tài khoản và tên chủ tài khoản.';
    }
    if (bankAcc.length < 6 || bankAcc.length > 34 || !/^[0-9A-Z]+$/.test(bankAcc)) {
      return 'Số tài khoản ngân hàng phải từ 6–34 ký tự (chỉ chữ và số).';
    }
  }

  return null;
}

export function getCompensationSummary(employee: EmployeeDto, formatVnd: (n: number) => string): string {
  if (employee.employmentType === 1) {
    if (employee.partTimeCalculationMethod === 2) {
      return 'Bán thời gian · Theo đầu việc';
    }
    const unit = employee.partTimeCalculationMethod === 1 ? 'đ/ca' : 'đ/giờ';
    const rate = employee.partTimeUnitRate ?? 0;
    return rate > 0
      ? `Bán thời gian · ${formatVnd(rate).replace(/\s*₫$/, '')} ${unit}`
      : 'Bán thời gian · Chưa đặt đơn giá';
  }
  return employee.baseSalary > 0
    ? `Toàn thời gian · ${formatVnd(employee.baseSalary)}/tháng`
    : 'Toàn thời gian';
}
