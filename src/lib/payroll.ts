import { PayrollStatus, type PayrollStatusValue } from '../types/api';

export interface PayrollStatusMeta {
  label: string;
  tone: 'neutral' | 'soft' | 'warning' | 'success' | 'danger';
}

export function getPayrollStatusMeta(status: PayrollStatusValue | number): PayrollStatusMeta {
  switch (status) {
    case PayrollStatus.Draft:
      return { label: 'Nháp', tone: 'neutral' };
    case PayrollStatus.Calculated:
      return { label: 'Đã tính lương', tone: 'soft' };
    case PayrollStatus.Reviewing:
      return { label: 'Chờ duyệt', tone: 'warning' };
    case PayrollStatus.Approved:
      return { label: 'Đã duyệt', tone: 'success' };
    case PayrollStatus.Paid:
      return { label: 'Đã chi lương', tone: 'success' };
    case PayrollStatus.Published:
      return { label: 'Đã phát hành', tone: 'success' };
    case PayrollStatus.Cancelled:
      return { label: 'Đã hủy', tone: 'danger' };
    default:
      return { label: `Trạng thái ${status}`, tone: 'neutral' };
  }
}

export function isPayrollPeriodEditable(status: PayrollStatusValue | number): boolean {
  return (
    status === PayrollStatus.Draft ||
    status === PayrollStatus.Calculated ||
    status === PayrollStatus.Reviewing
  );
}

export const PAYROLL_ADJUSTMENT_TYPES: Array<{
  code: string;
  label: string;
  isDeduction: boolean;
}> = [
  { code: 'ALLOWANCE', label: 'Phụ cấp', isDeduction: false },
  { code: 'KPI_BONUS', label: 'Thưởng KPI', isDeduction: false },
  { code: 'BONUS', label: 'Thưởng khác', isDeduction: false },
  { code: 'OVERTIME', label: 'Tăng ca / OT', isDeduction: false },
  { code: 'DEDUCTION', label: 'Khấu trừ / Phạt', isDeduction: true },
  { code: 'HEALTH_INSURANCE', label: 'Bảo hiểm', isDeduction: true },
];

export const PAYROLL_WORK_TYPE_OPTIONS: Array<{ code: string; label: string }> = [
  { code: 'TEACHING_SESSION', label: 'Buổi giảng dạy' },
  { code: 'QUESTION_POSTED', label: 'Đăng câu hỏi' },
  { code: 'QUESTION_COMPLETED', label: 'Hoàn thiện câu hỏi' },
  { code: 'PROJECT', label: 'Dự án' },
  { code: 'SALES_COMMISSION', label: 'Hoa hồng tư vấn' },
  { code: 'STUDENT_REFERRAL', label: 'Giới thiệu học viên' },
  { code: 'MARKETING', label: 'Marketing' },
  { code: 'MARKETING_REFERRAL', label: 'Cộng tác marketing' },
  { code: 'OTHER', label: 'Đầu việc khác' },
];

export function formatWorkTypeLabel(code: string): string {
  if (code === 'LMS_TEACHING_SNAPSHOT') return 'Giảng dạy LMS';
  return PAYROLL_WORK_TYPE_OPTIONS.find((item) => item.code === code)?.label ?? code;
}

export const ATTENDANCE_STATUS_OPTIONS: Array<{
  value: string;
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
}> = [
  { value: 'Present', label: 'Có mặt', tone: 'success' },
  { value: 'Late', label: 'Đi muộn', tone: 'warning' },
  { value: 'Leave', label: 'Nghỉ phép', tone: 'neutral' },
  { value: 'Absent', label: 'Vắng mặt', tone: 'danger' },
];

export function getAttendanceStatusMeta(status: string): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
} {
  const s = (status || '').trim().toLowerCase();
  const found = ATTENDANCE_STATUS_OPTIONS.find((opt) => opt.value.toLowerCase() === s);
  return found ?? { label: status || 'Không rõ', tone: 'neutral' };
}

export function getMonthDateRange(monthValue: string): { fromDate: string; toDate: string } {
  const parts = monthValue.split('-');
  const year = Number(parts[0]) || new Date().getFullYear();
  const month = Number(parts[1]) || new Date().getMonth() + 1;
  const lastDay = new Date(year, month, 0).getDate();
  const mm = String(month).padStart(2, '0');
  return {
    fromDate: `${year}-${mm}-01`,
    toDate: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function getCurrentMonthInputValue(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}
