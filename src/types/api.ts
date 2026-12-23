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
  EmployeesView: 'Permissions.Employees.View',
  EmployeesManage: 'Permissions.Employees.Manage',
  PayrollViewAll: 'Permissions.Payroll.ViewAll',
  PayrollCalculate: 'Permissions.Payroll.Calculate',
  PayrollApprove: 'Permissions.Payroll.Approve',
  PayrollPublish: 'Permissions.Payroll.Publish',
  PayrollViewPersonal: 'Permissions.Payroll.ViewPersonal',
  InterviewCustomersView: 'Permissions.InterviewCustomers.View',
  InterviewCustomersManage: 'Permissions.InterviewCustomers.Manage',
  QuestionsView: 'Permissions.Questions.View',
  QuestionsManage: 'Permissions.Questions.Manage',
  QuestionsPublish: 'Permissions.Questions.Publish',
  InternalCustomersView: 'Permissions.InternalCustomers.View',
  InternalCustomersManage: 'Permissions.InternalCustomers.Manage',
  InternalResourcesView: 'Permissions.InternalResources.View',
  InternalResourcesManage: 'Permissions.InternalResources.Manage',
  SystemSyncView: 'Permissions.SystemSync.View',
  SystemSyncTrigger: 'Permissions.SystemSync.Trigger',
  DeadLettersManage: 'Permissions.DeadLetters.Manage',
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
  molySubjectCode?: string | null;
  recordingContentMode?: string | null; // MIRROR | INDEPENDENT
  sourceClassId?: string | null;
  sourceClassCode?: string | null;
  sourceClassName?: string | null;
  curriculumSourceClassId?: string | null;
  curriculumSourceClassCode?: string | null;
  curriculumSourceClassName?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  status: string; // Active | Completed | Cancelled
  studentCount: number;
  staffCount: number;
  expectedRevenue: number;
  totalDiscountAmount: number;
  totalRevenue: number;
  totalStaffExpense?: number;
  projectedStaffExpense?: number;
  staffExpenseSource?: string | null;
  netProfit?: number;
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
  molySubjectCode?: string | null;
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
  staffExpenseSource?: string | null;
  staffExpenseLastSyncedAt?: string | null;
  netProfit: number;
  debtAmount: number;
  profitMarginPercent?: number;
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
  molySubjectCode?: string | null;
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
  clientTransactionId?: string;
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

export interface TeacherPaymentHistoryDto {
  id: string;
  amount: number;
  advanceAppliedAmount: number;
  paidAt: string;
  description: string;
  receiptCode?: string | null;
  periodLabel?: string | null;
  paymentMethod?: string;
  transferReference?: string | null;
  remainingAfterThis?: number;
  settlementStatusAfter?: string;
  proofDocumentId?: string | null;
  proofUrl?: string | null;
  proofFileName?: string | null;
  lmsSyncStatus?: string;
  lmsSyncError?: string | null;
  lmsSyncedAt?: string | null;
}

export interface TeacherPayoutHistoryDto {
  id: string;
  receiptCode: string;
  employeeId: string;
  teacherName: string;
  employeeCode?: string | null;
  email?: string | null;
  phone?: string | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankAccountHolder?: string | null;
  teacherLmsId?: number | null;
  periodLabel: string;
  grossEarnedAmount: number;
  bonusAmount: number;
  deductionAmount: number;
  netPayableAmount: number;
  settledBeforeThis: number;
  cashAmount: number;
  advanceAppliedAmount: number;
  remainingAfterThis: number;
  settlementStatusAfter: string;
  paymentMethod: string;
  transferReference?: string | null;
  paidAt: string;
  description: string;
  proofDocumentId?: string | null;
  proofUrl?: string | null;
  proofFileName?: string | null;
  lmsSyncStatus: string;
  lmsSyncError?: string | null;
  lmsSyncedAt?: string | null;
  createdBy?: string | null;
}

export interface TeacherPaymentProofDto {
  paymentId: string;
  documentId: string;
  fileName: string;
  contentType: string;
  fileSizeBytes: number;
  proofUrl: string;
  lmsSyncStatus: string;
  lmsSyncError?: string | null;
}

export interface FinanceMolyTeacherSessionDto {
  snapshotId: string;
  employeeId?: string | null;
  teacherLmsId: number;
  teacherName: string;
  teacherUsername?: string | null;
  courseTitle?: string | null;
  classSourceId: string;
  classLmsId: number;
  classTitle: string;
  teachingRole: string;
  sessionSourceId: string;
  sessionLmsId: number;
  sessionTitle?: string | null;
  startTime: string;
  endTime: string;
  status: string;
  isCompleted: boolean;
  durationHours: number;
  effectiveHourlyRate: number;
  accruedAmount: number;
  projectedAmount?: number | null;
  bonusAmount: number;
  deductionAmount: number;
  paymentStatus: string;
  paidAt?: string | null;
  syncedAt: string;
  isPayable?: boolean;
  customAmount?: number | null;
  sessionOverrideNote?: string | null;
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
  grossEarnedAmount?: number;
  bonusAmount?: number;
  deductionAmount?: number;
  hourlyRate?: number | null;
  salaryVisibleToTeacher?: boolean | null;
  settlementNotes?: string | null;
  employeeCode?: string | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankAccountHolder?: string | null;
  completedSessionCount?: number;
  totalSessionCount?: number;
  completedHours?: number;
  latestPaymentId?: string | null;
  proofUrl?: string | null;
  proofFileName?: string | null;
  payments?: TeacherPaymentHistoryDto[] | null;
}

export interface UpdateTeacherSessionSalaryRequest {
  snapshotId?: string | null;
  sessionLmsId: number;
  durationHours?: number | null;
  hourlyRateOverride?: number | null;
  customAmount?: number | null;
  isPayable?: boolean | null;
  isCompletedOverride?: boolean | null;
  note?: string | null;
  reset?: boolean;
}

export interface UpdateTeacherPayrollFullRequest {
  teacherHourlyRate?: number | null;
  salaryVisibleToTeacher?: boolean | null;
  bonusAmount?: number | null;
  deductionAmount?: number | null;
  paymentStatus?: string | null;
  settlementNotes?: string | null;
  sessionOverrides?: UpdateTeacherSessionSalaryRequest[] | null;
}

export interface TeacherPayrollFullEditResultDto {
  teacher: TeacherCostWorkspaceDto;
  syncedToLms: boolean;
  lmsSyncWarning?: string | null;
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
  paymentMethod?: string | null;
  transferReference?: string | null;
  periodLabel?: string | null;
  bonusAmount?: number | null;
  deductionAmount?: number | null;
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
  actualInflow?: number;
  actualOutflow?: number;
  forecastInflow?: number;
  forecastOutflow?: number;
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
  teacherSessionDetails?: FinanceMolyTeacherSessionDto[];
  teacherPaymentHistories?: TeacherPayoutHistoryDto[];
}

// ── HR Employees, Departments & CSCA Class Staff ──
// Backend .NET uses integer JSON enums (no JsonStringEnumConverter).
export type EmploymentTypeValue = 0 | 1; // 0 = FULL_TIME, 1 = PART_TIME
export type PartTimeCalculationMethodValue = 0 | 1 | 2; // 0 = HOURLY, 1 = SHIFT, 2 = OUTPUT

export interface DepartmentDto {
  id: string;
  companyId: string;
  name: string;
  description?: string | null;
  employeeCount?: number;
}

export interface CreateDepartmentRequest {
  name: string;
  description?: string | null;
}

export interface EmployeeDto {
  id: string;
  companyId: string;
  businessUnitId?: string | null;
  businessUnitName?: string | null;
  departmentId?: string | null;
  departmentName?: string | null;
  userId?: string | null;
  username?: string | null;
  employeeCode: string;
  fullName: string;
  email: string;
  phone?: string | null;
  position?: string | null;
  baseSalary: number;
  joinedDate?: string | null;
  status: string;
  createdAt: string;
  employmentType: EmploymentTypeValue;
  employmentTypeNameVi: string;
  partTimeCalculationMethod?: PartTimeCalculationMethodValue | null;
  partTimeCalculationMethodNameVi?: string | null;
  partTimeUnitRate?: number | null;
  cvUrlOrPath?: string | null;
  professionalSummary?: string | null;
  skills?: string | null;
  experience?: string | null;
  statusChangedAt?: string | null;
  statusReason?: string | null;
}

export interface EmployeeDetailDto extends EmployeeDto {
  attendanceCount: number;
  payslipCount: number;
}

export interface EmployeePaymentDetailsDto {
  employeeId: string;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankAccountHolder?: string | null;
}

export interface CreateEmployeeRequest {
  employeeCode?: string | null;
  fullName: string;
  email: string;
  phone?: string | null;
  position?: string | null;
  baseSalary: number;
  departmentId?: string | null;
  businessUnitId?: string | null;
  joinedDate?: string | null;
  status?: string;
  employmentType: EmploymentTypeValue;
  partTimeCalculationMethod?: PartTimeCalculationMethodValue | null;
  partTimeUnitRate?: number | null;
  cvUrlOrPath?: string | null;
  professionalSummary?: string | null;
  skills?: string | null;
  experience?: string | null;
  statusReason?: string | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankAccountHolder?: string | null;
}

export interface UpdateEmployeeRequest {
  fullName: string;
  email: string;
  phone?: string | null;
  position?: string | null;
  baseSalary: number;
  departmentId?: string | null;
  businessUnitId?: string | null;
  joinedDate?: string | null;
  status?: string;
  employmentType?: EmploymentTypeValue | null;
  partTimeCalculationMethod?: PartTimeCalculationMethodValue | null;
  partTimeUnitRate?: number | null;
  cvUrlOrPath?: string | null;
  professionalSummary?: string | null;
  skills?: string | null;
  experience?: string | null;
  statusReason?: string | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankAccountHolder?: string | null;
}

export interface AssignStaffRequest {
  employeeId: string;
  roleInClass: string;
  compensationRate: number;
  notes?: string | null;
}

export interface UpdateCscaStaffRequest {
  roleInClass: string;
  compensationRate: number;
  notes?: string | null;
}

// ── HR Payroll & Attendance ──
// Matches InternalManagement.Domain.Enums.PayrollStatus (integer 0..6)
export const PayrollStatus = {
  Draft: 0,
  Calculated: 1,
  Reviewing: 2,
  Approved: 3,
  Paid: 4,
  Published: 5,
  Cancelled: 6,
} as const;

export type PayrollStatusValue = (typeof PayrollStatus)[keyof typeof PayrollStatus];

export interface PayrollPeriodDto {
  id: string;
  companyId: string;
  businessUnitId?: string | null;
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  status: PayrollStatusValue;
  totalGrossAmount: number;
  totalNetAmount: number;
  payslipCount: number;
  calculatedAt?: string | null;
  approvedAt?: string | null;
  createdAt: string;
}

export interface PayslipDto {
  id: string;
  payrollPeriodId: string;
  payrollPeriodName: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentName?: string | null;
  position?: string | null;
  baseSalary: number;
  standardWorkDays: number;
  actualWorkDays: number;
  grossSalary: number;
  allowances: number;
  deductions: number;
  netSalary: number;
  status: PayrollStatusValue;
  publishedAt?: string | null;
  createdAt: string;
  employmentType: EmploymentTypeValue;
  employmentTypeNameVi: string;
  partTimeCalculationMethod?: PartTimeCalculationMethodValue | null;
  partTimeCalculationMethodNameVi?: string | null;
  partTimeUnitRate?: number | null;
  actualWorkHours: number;
  actualShifts: number;
  kpiBonus: number;
  healthInsurance: number;
  totalIncome: number;
  totalDeductions: number;
  workEarnings: number;
  overtimePay?: number;
  socialInsuranceEmployee?: number;
  socialInsuranceEmployer?: number;
  personalIncomeTax?: number;
}

export interface PayrollAdjustmentDto {
  id: string;
  payrollPeriodId: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  type: string;
  amount: number;
  reason: string;
  createdAt: string;
  vietnameseName: string;
  category: string;
}

export interface PayrollWorkEntryDto {
  id: string;
  payrollPeriodId: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  workType: string;
  referenceCode: string;
  title: string;
  evidenceUrl?: string | null;
  workDate: string; // YYYY-MM-DD
  quantity: number;
  unitRate: number;
  amount: number;
  isVoided: boolean;
  createdAt: string;
}

export interface PayrollPeriodDetailDto {
  id: string;
  companyId: string;
  businessUnitId?: string | null;
  name: string;
  startDate: string;
  endDate: string;
  status: PayrollStatusValue;
  totalGrossAmount: number;
  totalNetAmount: number;
  calculatedAt?: string | null;
  approvedAt?: string | null;
  createdAt: string;
  payslips: PayslipDto[];
  adjustments: PayrollAdjustmentDto[];
}

export interface CreatePayrollPeriodRequest {
  name: string;
  startDate: string;
  endDate: string;
  businessUnitId?: string | null;
}

export interface CreatePayrollAdjustmentRequest {
  employeeId: string;
  type: string;
  amount: number;
  reason: string;
}

export interface CreatePayrollWorkEntryRequest {
  employeeId: string;
  workType: string;
  referenceCode: string;
  title: string;
  workDate: string;
  quantity: number;
  unitRate: number;
  evidenceUrl?: string | null;
}

export interface PayrollCalculationResultDto {
  payrollPeriodId: string;
  payrollPeriodName: string;
  totalEmployeesProcessed: number;
  totalGrossAmount: number;
  totalNetAmount: number;
  payslips: PayslipDto[];
}

export interface AttendanceRecordDto {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentName?: string | null;
  date: string; // YYYY-MM-DD
  checkInTime?: string | null;
  checkOutTime?: string | null;
  workHours: number;
  status: string;
  importBatchId?: string | null;
}

export interface AttendanceSummaryDto {
  totalRecords: number;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  leaveCount: number;
  totalWorkHours: number;
}

export interface CreateAttendanceRecordRequest {
  employeeId: string;
  date: string;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  workHours: number;
  status: string;
}

// ── Module 08: Interview, EdTech (Questions/Customers/Subscriptions) & Internal Data ──
export interface InterviewCustomerDto {
  id: string;
  sourceSystem: string;
  sourceId: string;
  fullName: string;
  email: string;
  phone?: string | null;
  packageName: string;
  sessionCount: number;
  paidAmount: number;
  status: PaymentStatusValue;
  createdAt: string;
  updatedAt?: string | null;
}

export interface CreateInterviewCustomerRequest {
  fullName: string;
  email: string;
  phone?: string | null;
  packageName: string;
  sessionCount: number;
  paidAmount: number;
  status: PaymentStatusValue;
}

export interface InterviewFinancialSummaryDto {
  totalCustomers: number;
  paidCustomers: number;
  totalRevenue: number;
  totalSessions?: number;
}

export interface QuestionChoiceDto {
  id?: string;
  label: string;
  contentHtml: string;
  isCorrect: boolean;
  orderIndex: number;
}

export interface QuestionDto {
  id: string;
  bankName: string;
  subjectName?: string | null;
  topicName?: string | null;
  difficultyLevel: string;
  currentVersionId?: string | null;
  currentVersionNumber: number;
  status: string;
  contentHtml: string;
  explanationHtml?: string | null;
  choices: QuestionChoiceDto[];
  tags: string[];
}

export interface CreateQuestionRequest {
  bankName: string;
  subjectName?: string | null;
  topicName?: string | null;
  difficultyLevel: string;
  contentHtml: string;
  explanationHtml?: string | null;
  choices: Array<{ label: string; contentHtml: string; isCorrect: boolean; orderIndex: number }>;
  tags?: string[] | null;
}

export interface EdTechCustomerSummaryDto {
  id: string;
  sourceId: string;
  fullName: string;
  email: string;
  phoneNumber?: string | null;
  subscriptionCount: number;
  totalPaidAmount: number;
  createdAt: string;
}

export interface EdTechSubscriptionDto {
  id: string;
  customerId: string;
  customerName: string;
  packageName: string;
  startsAt: string;
  expiresAt: string;
  status: string;
}

export interface InternalCustomerDto {
  id: string;
  code: string;
  name: string;
  contactPerson?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  source?: string | null;
  status: string;
  statusName: string;
  notes?: string | null;
  createdAt: string;
}

export interface UpsertInternalCustomerRequest {
  code: string;
  name: string;
  contactPerson?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  source?: string | null;
  status: string;
  notes?: string | null;
}

export interface InternalResourceDto {
  id: string;
  code: string;
  title: string;
  resourceType: string;
  resourceTypeName: string;
  storageUri: string;
  version: string;
  status: string;
  statusName: string;
  tags: string[];
  notes?: string | null;
  createdAt: string;
}

export interface UpsertInternalResourceRequest {
  code: string;
  title: string;
  resourceType: string;
  storageUri: string;
  version?: string;
  status?: string;
  tags?: string[] | null;
  notes?: string | null;
}

// ── Module 09: LMS Integration & System Sync ──
export interface LmsIntegrationOverviewDto {
  totalCourses: number;
  mappedCourses: number;
  readyCourseMappings: number;
  activeAccounts: number;
  pendingAccounts: number;
  activeGrants: number;
  pendingOutbox: number;
  failedOutbox: number;
  deadLetterOutbox: number;
  lastSuccessfulDispatchAt?: string | null;
}

export interface LmsCourseMappingDto {
  courseId: string;
  courseSourceId: string;
  courseTitle: string;
  classSummary: string;
  classCount: number;
  courseSlug?: string | null;
  mappingId?: string | null;
  externalCourseId?: string | null;
  lmsCourseId?: number | null;
  lmsCourseSlug?: string | null;
  status?: string | null;
  lastSyncedAt?: string | null;
  lastSyncError?: string | null;
}

export interface UpsertLmsCourseMappingRequest {
  externalCourseId?: string | null;
  lmsCourseId?: number | null;
  lmsCourseSlug?: string | null;
  enableAccess: boolean;
}

export interface LmsOutboxItemDto {
  id: string;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  status: string;
  attemptCount: number;
  createdAt: string;
  nextAttemptAt?: string | null;
  publishedAt?: string | null;
  correlationId?: string | null;
  lastError?: string | null;
}

export interface SyncRunDto {
  id: string;
  sourceSystem: string;
  entityType: string;
  startedAt: string;
  completedAt?: string | null;
  status: string;
  recordsRead: number;
  recordsWritten: number;
  recordsSkipped: number;
  recordsFailed: number;
  errorMessage?: string | null;
}

export interface DeadLetterDto {
  id: string;
  sourceSystem: string;
  entityType: string;
  sourceId: string;
  errorCode?: string | null;
  errorMessage: string;
  retryCount: number;
  resolved: boolean;
  createdAt: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface ForgotPasswordRequest {
  usernameOrEmail: string;
  fullName?: string | null;
  phoneNumber?: string | null;
  note?: string | null;
}

export interface UpdateCscaClassRequest {
  name: string;
  batch: string;
  schedule: string;
  tuitionFee: number;
  startDate?: string | null;
  endDate?: string | null;
  status: string;
  courseId?: string | null;
  isTrial?: boolean;
  classType?: string | null;
  recordingContentMode?: string | null;
  sourceClassId?: string | null;
  molySubjectCode?: string | null;
}

// ── Day 5–8 Parity: Notifications, CRM Leads, Self-Service & HR Quick Approvals ──

export interface AppNotificationDto {
  id: string;
  category: string; // Debt | Inventory | Payroll | DeadLetter | HR
  severity: string; // Info | Warning | Critical
  title: string;
  message: string;
  targetType?: string | null;
  targetId?: string | null;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
}

export interface NotificationFeedDto {
  unreadCount: number;
  items: AppNotificationDto[];
}

export interface AlertsScanResultDto {
  createdCount: number;
  debtAlerts: number;
  inventoryAlerts: number;
  payrollAlerts: number;
  deadLetterAlerts: number;
  scannedAtUtc: string;
}

export type CrmLeadStage =
  | 'New'
  | 'Contacted'
  | 'TrialScheduled'
  | 'Quoted'
  | 'Won'
  | 'Lost';

export const CRM_LEAD_STAGES: readonly CrmLeadStage[] = [
  'New',
  'Contacted',
  'TrialScheduled',
  'Quoted',
  'Won',
  'Lost',
] as const;

export const CRM_LEAD_SOURCES = [
  'Facebook',
  'TikTok',
  'Zalo',
  'Website',
  'Referral',
  'WalkIn',
] as const;

export const CRM_INTEREST_TYPES = [
  { value: 'CSCA_CLASS', label: 'Lớp CSCA' },
  { value: 'MOCK_INTERVIEW', label: 'Mock Interview' },
  { value: 'FASHION_ORDER', label: 'Đơn Thời trang' },
] as const;

export const CRM_ACTIVITY_TYPES = [
  { value: 'Call', label: 'Cuộc gọi' },
  { value: 'Zalo', label: 'Nhắn Zalo' },
  { value: 'Email', label: 'Email' },
  { value: 'Note', label: 'Ghi chú' },
] as const;

export interface CrmLeadActivityDto {
  id: string;
  leadId: string;
  activityType: string; // Call | Zalo | Email | Note | StageChanged | Converted
  content: string;
  nextFollowUpAt?: string | null;
  createdBy?: string | null;
  createdAt: string;
}

export interface CrmLeadDto {
  id: string;
  leadCode: string;
  businessSegment: number | string;
  partyId?: string | null;
  fullName: string;
  phone?: string | null;
  email?: string | null;
  source: string;
  interestType: string;
  interestedSubjectCode?: string | null;
  stage: string;
  assignedEmployeeId?: string | null;
  assignedEmployeeName?: string | null;
  estimatedValue: number;
  nextFollowUpAt?: string | null;
  lostReason?: string | null;
  notes?: string | null;
  convertedEntityType?: string | null;
  convertedEntityId?: string | null;
  convertedAt?: string | null;
  commissionAmount: number;
  commissionWorkEntryId?: string | null;
  activityCount: number;
  createdAt: string;
  updatedAt?: string | null;
}

export interface CrmLeadDetailDto {
  lead: CrmLeadDto;
  activities: CrmLeadActivityDto[];
}

export interface CreateCrmLeadRequest {
  fullName: string;
  phone?: string | null;
  email?: string | null;
  source?: string;
  interestType?: string;
  interestedSubjectCode?: string | null;
  stage?: string;
  assignedEmployeeId?: string | null;
  estimatedValue?: number;
  nextFollowUpAt?: string | null;
  notes?: string | null;
  businessSegment?: string | null;
}

export interface UpdateCrmLeadStageRequest {
  stage: string;
  note?: string | null;
  lostReason?: string | null;
  nextFollowUpAt?: string | null;
}

export interface AddCrmLeadActivityRequest {
  activityType: string;
  content: string;
  nextFollowUpAt?: string | null;
}

export interface SelfProfileDto {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone?: string | null;
  position?: string | null;
  departmentName?: string | null;
  baseSalary: number;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankAccountHolder?: string | null;
  hasSocialInsurance: boolean;
  insuranceSalaryBase?: number | null;
  dependentsCount: number;
}

export interface SelfUpdateBankDetailsRequest {
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankAccountHolder?: string | null;
}

export interface LeaveRequestDto {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  leaveType: string; // Annual | Sick | Unpaid | Maternity
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  totalDays: number;
  reason: string;
  status: string; // Pending | Approved | Rejected
  approvedByUserId?: string | null;
  approvedAt?: string | null;
  rejectionReason?: string | null;
  createdAt: string;
}

export interface SelfCreateLeaveRequestDto {
  leaveType: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  totalDays: number;
  reason: string;
}

export interface OvertimeRequestDto {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  workDate: string; // YYYY-MM-DD
  hours: number;
  multiplier: number; // 1.5 | 2.0 | 3.0
  reason: string;
  status: string; // Pending | Approved | Rejected
  approvedByUserId?: string | null;
  approvedAt?: string | null;
  rejectionReason?: string | null;
  createdAt: string;
}

export interface SelfCreateOvertimeRequestDto {
  workDate: string; // YYYY-MM-DD
  hours: number;
  multiplier: number;
  reason: string;
}

// ── PWA Upgrade DTOs: Class Break-Even, Attendance Report, Classrooms, Moly VIP, SePay Recon & P&L ──

export interface CscaClassroomDto {
  id: string;
  code: string;
  name: string;
  capacity?: number | null;
  location?: string | null;
  isActive: boolean;
}

export interface ClassBreakEvenAnalysisDto {
  classId: string;
  classCode: string;
  className: string;
  from: string;
  to: string;
  enrolledStudents: number;
  paidStudents: number;
  listedTuitionFee: number;
  totalDiscountAmount: number;
  actualRevenue: number;
  potentialRevenue: number;
  uncollectedTuition: number;
  teacherAccruedCost: number;
  teacherProjectedCost: number;
  totalSessionsCount: number;
  completedSessionsCount: number;
  plannedHours: number;
  completedHours: number;
  averageTeacherHourlyRate: number;
  teachersSummary: string;
  actualFixedCost: number;
  projectedFixedCost: number;
  actualProfit: number;
  projectedProfit: number;
  averageRevenuePerStudent: number;
  contributionMarginPerStudent: number;
  breakEvenStudents?: number | null;
  breakEvenRevenue?: number | null;
  studentsAboveBreakEven?: number | null;
  paidStudentsAboveBreakEven?: number | null;
  breakEvenReachable: boolean;
  teacherCostSource?: string;
  warnings: string[];
}

export interface CscaAttendanceSessionSummaryDto {
  sessionId: string;
  lessonDate: string;
  startTime: string;
  endTime: string;
  totalRecords: number;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  excusedCount: number;
  lastSyncedAt?: string | null;
}

export interface CscaStudentAttendanceSummaryDto {
  studentId: string;
  studentName: string;
  totalRecords: number;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  excusedCount: number;
  attendanceRatePercent: number;
}

export interface CscaClassAttendanceReportDto {
  classId: string;
  totalStudents: number;
  totalSessions: number;
  totalRecords: number;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  excusedCount: number;
  attendanceRatePercent: number;
  lastSyncedAt?: string | null;
  sessions: CscaAttendanceSessionSummaryDto[];
  students: CscaStudentAttendanceSummaryDto[];
}

export interface MolyVipStudentEnrollmentDto {
  classId: string;
  studentRecordId: string;
  classCode: string;
  className: string;
  batch: string;
  classType: string;
  classStatus: string;
  isTrialEffective: boolean;
  endDate?: string | null;
  lifecycleStatus: string;
  daysRemaining?: number | null;
  molySubjectCode?: string | null;
  suggestedSubjectCode?: string | null;
  paymentStatus: PaymentStatusValue;
  paidAmount: number;
  payableAmount: number;
}

export interface MolyVipLiveStudentDto {
  email: string;
  studentName: string;
  phoneNumber?: string | null;
  studentCode?: string | null;
  enrollments: MolyVipStudentEnrollmentDto[];
  requiredSubjects: string[];
  molyCurrentSubjects: string[];
  molyPendingSubjects: string[];
  missingSubjects: string[];
  molyExists: boolean;
  molyUserId?: number | null;
  molyIsActiveVip: boolean;
  molyIsExpiredVip: boolean;
  molyTier: string;
  molyExpiresAt?: string | null;
  pendingGrantCount: number;
  syncStatus: string;
  syncStatusLabel: string;
  hasUnmappedClass: boolean;
  hasEndedClassOnly: boolean;
  hasEndingSoonClass: boolean;
  suggestedEndDate?: string | null;
}

export interface MolyVipWorkspaceSummaryDto {
  totalStudents: number;
  needsApprovalCount: number;
  missingSubjectsCount: number;
  needsPendingAccountCount: number;
  pendingWaitingCount: number;
  coveredCount: number;
  unmappedClassCount: number;
  endingSoonClassCount: number;
  endedClassCount: number;
  studentsMissingEmailCount: number;
}

export interface MolyVipLiveStudentsResponseDto {
  connected: boolean;
  connectionMessage?: string | null;
  summary: MolyVipWorkspaceSummaryDto;
  students: MolyVipLiveStudentDto[];
}

export interface GrantMolyVipRequest {
  targets: Array<{
    email: string;
    studentName?: string | null;
    overrideSubjects?: string[] | null;
    sourceClassCodes?: string | null;
    fixedExpiresAt?: string | null;
  }>;
  subjectMode?: string;
  tier?: string;
  durationDays?: number;
  useClassEndDate?: boolean;
  allowPending?: boolean;
  sendEmail?: boolean;
  reason?: string | null;
}

export interface GrantMolyVipResponseDto {
  total: number;
  grantedCount: number;
  pendingCount: number;
  skippedCount: number;
  failedCount: number;
  results: Array<{
    email: string;
    studentName: string;
    success: boolean;
    status: string;
    message: string;
    grantedSubjects: string[];
    vipExpiresAt?: string | null;
  }>;
}

export interface BankReconciliationItemDto {
  bankTransactionId: string;
  sePayId: number;
  transactionDateUtc: string;
  transferType: string; // in | out
  transferAmount: number;
  gateway: string;
  accountNumber: string;
  referenceCode: string;
  content: string;
  matchStatus: string; // Matched | SuggestedMatch | Unmatched
  matchedEntityType?: string | null; // CscaClassStudent | TeacherPayment | FinanceTransaction
  matchedEntityId?: string | null;
  suggestedLabel?: string | null;
  confidenceScore: number;
}

export interface BankReconciliationOverviewDto {
  totalCount: number;
  matchedCount: number;
  suggestedCount: number;
  unmatchedCount: number;
  totalIncomingAmount: number;
  totalOutgoingAmount: number;
  items: BankReconciliationItemDto[];
}

export interface ApplyBankMatchRequest {
  targetEntityType: string;
  targetEntityId?: string | null;
  notes?: string | null;
}

export interface BankReconciliationApplyResultDto {
  bankTransactionId: string;
  targetEntityType: string;
  targetEntityId: string;
  message: string;
}

export interface PnlStatementDto {
  year: number;
  month?: number | null;
  revenue: number;
  costOfGoodsSold: number;
  grossProfit: number;
  operatingExpenses: number;
  netProfit: number;
  grossMarginPercent: number;
  netMarginPercent: number;
}

export interface SePayOutgoingTransactionDto {
  sePayId: number;
  gateway: string;
  accountNumber: string;
  referenceCode: string;
  transferAmount: number;
  content: string;
  code?: string | null;
  transactionDateUtc: string;
  receivedAtUtc: string;
}

export interface SePayOutgoingMatchResponseDto {
  webhookConfigured: boolean;
  matched: boolean;
  transaction?: SePayOutgoingTransactionDto | null;
}

export interface ForecastRequest {
  scope: 'company' | 'education' | 'fashion';
  threshold: number;
  openingBalance: number | null;
  payrollDate: string | null;
}

export interface ForecastItem {
  id: string;
  kind: 'tuition' | 'supplier' | 'payroll' | 'plan';
  title: string;
  detail: string;
  amount: number;
  dueDate: string | null;
  classId: string | null;
}

export interface ForecastDay {
  date: string;
  income: number;
  expense: number;
  conservative: number | null;
  expected: number | null;
  items: ForecastItem[];
}

export interface CashForecast {
  scope: ForecastRequest['scope'];
  generatedAtUtc: string;
  openingBalance: number | null;
  manualOpening: boolean;
  threshold: number;
  firstBelow: string | null;
  conservativeBelow: string | null;
  days: ForecastDay[];
  unscheduled: ForecastItem[];
  notices: string[];
}

export interface TuitionReview {
  asOfUtc: string;
  classes: { id: string; remainingLessons: number; hasSchedule: boolean }[];
  enrollments: {
    profileId: string; needsReview: boolean; balance: StudentReceivableDto;
    entries: { atUtc: string | null; description: string; amount: number }[];
  }[];
}
