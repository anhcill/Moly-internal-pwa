/**
 * Exact TypeScript mirror of InternalManagement .NET API DTOs (camelCase JSON, numeric PaymentStatus).
 * Source of truth: C:\Users\ducan\source\repos\InternalManagement\src\InternalManagement.Application\
 */

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
  errors?: Record<string, string[]>;
  timestamp?: string;
}

export interface PaginatedResult<T> {
  items: T[];
  pageIndex: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasPreviousPage?: boolean;
  hasNextPage?: boolean;
}

export interface BusinessUnitDto {
  id: string;
  code: string;
  name: string;
}

export interface UserDto {
  id: string;
  companyId: string;
  companyName: string;
  defaultBusinessUnitId?: string | null;
  defaultBusinessUnitCode?: string | null;
  username: string;
  email: string;
  fullName: string;
  phoneNumber?: string | null;
  roles: string[];
  permissions: string[];
  accessibleBusinessUnits: BusinessUnitDto[];
}

export const PERMISSIONS = {
  CoursesView: 'Permissions.Courses.View',
  CoursesManage: 'Permissions.Courses.Manage',
  EdTechCustomersView: 'Permissions.EdTechCustomers.View',
  CscaClassesView: 'Permissions.CscaClasses.View',
  CscaClassesManage: 'Permissions.CscaClasses.Manage',
  CscaStudentsManage: 'Permissions.CscaStudents.Manage',
  FinanceTransactionsView: 'Permissions.FinanceTransactions.View',
  FinanceTransactionsManage: 'Permissions.FinanceTransactions.Manage',
  FinanceReportsView: 'Permissions.FinanceReports.View',
} as const;

/**
 * Matches InternalManagement.Domain.Enums.PaymentStatus (serialized as integer 0..5 by System.Text.Json)
 */
export const PaymentStatus = {
  Pending: 0,
  Partial: 1,
  Paid: 2,
  Failed: 3,
  Refunded: 4,
  Cancelled: 5,
} as const;

export type PaymentStatusValue = (typeof PaymentStatus)[keyof typeof PaymentStatus];

export interface CscaClassDto {
  id: string;
  courseId: string;
  courseTitle: string;
  code: string;
  name: string;
  batch: string;
  schedule: string;
  tuitionFee: number;
  isTrial: boolean;
  classType: string; // LIVE | RECORDING
  recordingContentMode?: string | null; // MIRROR | INDEPENDENT
  sourceClassId?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  status: string; // Active | Completed | Cancelled
  studentCount: number;
  staffCount: number;
  expectedRevenue: number;
  totalDiscountAmount: number;
  totalRevenue: number;
  debtAmount: number;
  createdAt: string;
}

export interface CreateCscaClassRequest {
  code: string;
  name: string;
  batch: string;
  schedule: string;
  tuitionFee: number;
  startDate?: string | null;
  endDate?: string | null;
  status?: string;
  courseId?: string | null;
  isTrial?: boolean;
  classType?: string;
  recordingContentMode?: string | null;
  sourceClassId?: string | null;
}

export interface CourseDto {
  id: string;
  courseSourceId: string;
  title: string;
  slug?: string | null;
  description?: string | null;
  price: number;
  status: string;
  classCount: number;
}

export interface CreateCourseRequest {
  title: string;
  slug?: string | null;
  description?: string | null;
  thumbnailUrl?: string | null;
  price: number;
  status?: string;
}

export interface CscaStudentDto {
  id: string;
  classId: string;
  studentCode: string;
  studentName: string;
  age?: number | null;
  hometown?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  discountAmount: number;
  discountNote?: string | null;
  payableAmount: number;
  debtAmount: number;
  paidAmount: number;
  paymentStatus: PaymentStatusValue;
  debtDueDate?: string | null;
  joinedAt: string;
  notes?: string | null;
}

export interface CscaStudentDirectoryDto extends CscaStudentDto {
  courseTitle: string;
  classCode: string;
  className: string;
  tuitionFee: number;
  isTrial: boolean;
}

export interface EnrollStudentRequest {
  studentName: string;
  email?: string | null;
  phoneNumber?: string | null;
  paidAmount: number;
  paymentStatus: PaymentStatusValue;
  notes?: string | null;
  age?: number | null;
  hometown?: string | null;
  debtDueDate?: string | null;
  discountAmount: number;
  discountNote?: string | null;
  studentCode?: string | null;
}

export interface UpdateStudentPaymentRequest {
  paidAmount: number;
  paymentStatus: PaymentStatusValue;
  notes?: string | null;
  studentName?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  age?: number | null;
  hometown?: string | null;
  debtDueDate?: string | null;
  discountAmount: number;
  discountNote?: string | null;
  studentCode?: string | null;
}

/**
 * Matches InternalManagement.Application.Features.Finance.DTOs.StudentReceivableDto.
 * IMPORTANT: `paidAmount` is ALREADY net paid (stored PaidAmount - RefundedAmount).
 * Never subtract `refundedAmount` a second time.
 */
export interface StudentReceivableDto {
  id: string;
  studentId: string;
  classId: string;
  studentName: string;
  className: string;
  payableAmount: number;
  paidAmount: number;
  refundedAmount: number;
  outstandingAmount: number;
  dueDate?: string | null;
  status: string; // Open | Paid | Cancelled
  statusLabel: string;
}

export interface RecordStudentReceiptRequest {
  amount: number;
  receivedAt?: string | null;
  description?: string | null;
  idempotencyKey: string;
}

export interface RecordStudentRefundRequest {
  amount: number;
  refundedAt?: string | null;
  description?: string | null;
  idempotencyKey: string;
}

export interface UpdateStudentReceivableRequest {
  dueDate?: string | null;
  cancelled: boolean;
}

// ── CSCA Class Detail, Schedule, Session & Attendance DTOs ──

export interface CscaStaffDto {
  id: string;
  classId: string;
  employeeId: string;
  employeeName: string;
  employeeCode?: string | null;
  roleInClass: string;
  compensationRate: number;
  notes?: string | null;
}

export interface CscaScheduleDto {
  id: string;
  classId: string;
  classroomId?: string | null;
  classroomName?: string | null;
  dayOfWeek: number; // 0 = Sunday .. 6 = Saturday
  startTime: string; // HH:mm:ss
  endTime: string; // HH:mm:ss
  room?: string | null;
  meetingUrl?: string | null;
  notes?: string | null;
}

export interface CreateCscaScheduleRequest {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  room?: string | null;
  meetingUrl?: string | null;
  notes?: string | null;
  classroomId?: string | null;
}

export interface ClassFinancialSummaryDto {
  classId: string;
  classCode: string;
  className: string;
  totalStudents: number;
  paidStudents: number;
  expectedRevenue: number;
  actualRevenue: number;
  totalStaffExpense: number;
  projectedStaffExpense: number;
  netProfit: number;
  debtAmount: number;
}

export interface CscaClassDetailDto {
  id: string;
  courseId: string;
  courseTitle: string;
  code: string;
  name: string;
  batch: string;
  schedule: string;
  tuitionFee: number;
  isTrial: boolean;
  classType: string;
  recordingContentMode?: string | null;
  sourceClassId?: string | null;
  sourceClassCode?: string | null;
  sourceClassName?: string | null;
  curriculumSourceClassId?: string | null;
  curriculumSourceClassCode?: string | null;
  curriculumSourceClassName?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  status: string;
  createdAt: string;
  students: CscaStudentDto[];
  staff: CscaStaffDto[];
  schedules: CscaScheduleDto[];
  financialSummary: ClassFinancialSummaryDto;
}

export interface CscaLessonSessionDto {
  id: string;
  classId: string;
  scheduleId?: string | null;
  classroomId?: string | null;
  classroomName?: string | null;
  lessonDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm:ss
  endTime: string; // HH:mm:ss
  status: string; // Scheduled | Rescheduled | Cancelled | Completed
  sessionKind: string; // Regular | Makeup | Supplemental | CurriculumInsert
  replacementForSessionId?: string | null;
  isPayable: boolean;
  cancelReason?: string | null;
  cancelledAt?: string | null;
  meetingUrl?: string | null;
  notes?: string | null;
}

export interface CreateCscaLessonSessionRequest {
  lessonDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm:ss
  endTime: string; // HH:mm:ss
  classroomId?: string | null;
  meetingUrl?: string | null;
  notes?: string | null;
  scheduleId?: string | null;
  status?: string;
  sessionKind?: string;
  replacementForSessionId?: string | null;
  curriculumAction?: string;
}

export interface GenerateCscaLessonSessionsRequest {
  fromDate: string; // YYYY-MM-DD
  toDate: string; // YYYY-MM-DD
}

export interface CancelCscaLessonSessionRequest {
  reason: string;
  shiftCurriculum?: boolean;
  extendCourse?: boolean;
}

export type AttendanceStatus = 'Unmarked' | 'Present' | 'Late' | 'Absent' | 'Excused';

export interface CscaLessonAttendanceDto {
  id?: string | null;
  lessonSessionId: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  status: AttendanceStatus;
  checkInAt?: string | null;
  notes?: string | null;
}

export interface UpsertCscaLessonAttendanceRequest {
  studentId: string;
  status: Exclude<AttendanceStatus, 'Unmarked'>;
  checkInAt?: string | null;
  notes?: string | null;
}

// ── Finance Ledger, Overview, Teacher Costs & Planned Movements DTOs ──

export interface FinanceCategoryDto {
  id: string;
  companyId: string;
  businessUnitId?: string | null;
  code: string;
  name: string;
  transactionType: string; // Income | Expense
  transactionTypeName: string;
  isActive: boolean;
}

export interface CashAccountDto {
  id: string;
  companyId: string;
  code: string;
  name: string;
  accountNumber?: string | null;
  bankName?: string | null;
  currentBalance: number;
  createdAt: string;
}

export interface FinanceTransactionDto {
  id: string;
  companyId: string;
  businessUnitId?: string | null;
  categoryId?: string | null;
  categoryCode?: string | null;
  categoryName?: string | null;
  transactionType: string; // Income | Expense
  transactionTypeName: string;
  amount: number;
  transactionDate: string;
  referenceType?: string | null;
  referenceId?: string | null;
  referenceTitle?: string | null;
  cashAccountId?: string | null;
  cashAccountCode?: string | null;
  cashAccountName?: string | null;
  description: string;
  createdAt: string;
}

export interface CreateFinanceTransactionRequest {
  transactionType: 'Income' | 'Expense';
  amount: number;
  transactionDate?: string | null;
  categoryId?: string | null;
  businessUnitId?: string | null;
  referenceType?: string | null;
  referenceId?: string | null;
  description: string;
  cashAccountId?: string | null;
}

export interface FinancialAreaSummaryDto {
  areaCode: string; // TECHNOLOGY_EDUCATION | FASHION | COMPANY_TOTAL
  areaName: string;
  businessUnitCodes: string[];
  totalIncome: number;
  totalExpense: number;
  netCashFlow: number;
  operatingProfit: number;
  confirmedProfit: number;
  provisionalProfit: number;
  hasProvisionalData: boolean;
  profitDataStatus: string;
  profitDataStatusName: string;
  profitSourceName: string;
  cashTransactionCount: number;
  profitSnapshotCount: number;
}

export interface UnclassifiedCashFlowDto {
  totalIncome: number;
  totalExpense: number;
  netCashFlow: number;
  transactionCount: number;
}

export interface CompanyFinancialOverviewDto {
  from: string;
  to: string;
  areas: FinancialAreaSummaryDto[];
  companyTotal: FinancialAreaSummaryDto;
  unclassifiedCashFlow: UnclassifiedCashFlowDto;
  hasUnclassifiedTransactions: boolean;
  calculationNote: string;
}

export interface FinanceAuditEntryDto {
  id: string;
  occurredAt: string;
  actor: string;
  actionType: string;
  actionLabel: string;
  direction: string;
  amount: number;
  description: string;
  referenceLabel: string;
}

export interface TeacherAdvanceDto {
  id: string;
  amount: number;
  returnedAmount: number;
  appliedAmount: number;
  remainingAmount: number;
  issuedAt: string;
  description: string;
}

export interface TeacherCostWorkspaceDto {
  employeeId: string;
  teacherName: string;
  earnedAmount: number;
  projectedAmount: number;
  settledAmount: number;
  advancesIssued: number;
  advancesReturned: number;
  remainingAdvance: number;
  unpaidEarned: number;
  advances?: TeacherAdvanceDto[] | null;
  advancesApplied: number;
  paymentStatus: string;
}

export interface IssueTeacherAdvanceRequest {
  employeeId: string;
  amount: number;
  issuedAt?: string | null;
  description?: string | null;
  idempotencyKey: string;
  businessUnitId?: string | null;
}

export interface ReturnTeacherAdvanceRequest {
  amount: number;
  returnedAt?: string | null;
  description?: string | null;
  idempotencyKey: string;
}

export interface PayTeacherRequest {
  employeeId: string;
  amount: number;
  paidAt?: string | null;
  description?: string | null;
  idempotencyKey: string;
  businessUnitId?: string | null;
  applyAdvanceAmount?: number;
}

export interface PlannedCashMovementDto {
  id: string;
  plannedDate: string;
  type: string; // Income | Expense
  amount: number;
  title: string;
  notes?: string | null;
  recurrence: string;
  status: string; // Planned | Settled | Cancelled
  settledTransactionId?: string | null;
}

export interface CreatePlannedCashMovementRequest {
  plannedDate: string;
  transactionType: 'Income' | 'Expense';
  amount: number;
  title: string;
  notes?: string | null;
  recurrence?: string;
  idempotencyKey?: string | null;
  businessUnitId?: string | null;
  recurrenceCount?: number;
}

export interface FinanceWorkspaceMonthDto {
  month: string;
  kind: string;
  openingCash: number;
  totalInflow: number;
  totalOutflow: number;
  studentCollections: number;
  teacherPayments: number;
  plannedIncome: number;
  plannedExpense: number;
  closingCash: number;
}

export interface FinanceWorkspaceReportDto {
  from: string;
  to: string;
  currentCash: number;
  studentDebt: number;
  teacherPayable: number;
  forecastClosingCash: number;
  months: FinanceWorkspaceMonthDto[];
  receivables: StudentReceivableDto[];
  teacherCosts: TeacherCostWorkspaceDto[];
  plannedMovements: PlannedCashMovementDto[];
  asOf: string;
  currentCashIsReconciled: boolean;
  warnings: string[];
}
