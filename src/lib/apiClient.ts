import { createApiWake } from './apiWake';
import type {
  BiometricLoginOptionsDto,
  BiometricRegisterOptionsDto,
} from './webauthn';
import type {
  AddCrmLeadActivityRequest,
  AlertsScanResultDto,
  ApiResponse,
  CashForecast,
  ForecastRequest,
  TuitionReview,
  ApplyBankMatchRequest,
  AssignStaffRequest,
  AttendanceRecordDto,
  AttendanceSummaryDto,
  BankReconciliationApplyResultDto,
  BankReconciliationOverviewDto,
  CancelCscaLessonSessionRequest,
  CashAccountDto,
  ChangePasswordRequest,
  ClassBreakEvenAnalysisDto,
  CompanyFinancialOverviewDto,
  CourseDto,
  CreateAttendanceRecordRequest,
  CreateCourseRequest,
  CreateCrmLeadRequest,
  CreateCscaClassRequest,
  CreateCscaLessonSessionRequest,
  CreateCscaScheduleRequest,
  CreateDepartmentRequest,
  CreateEmployeeRequest,
  CreateFinanceTransactionRequest,
  CreateInterviewCustomerRequest,
  CreatePayrollAdjustmentRequest,
  CreatePayrollPeriodRequest,
  CreatePayrollWorkEntryRequest,
  CreatePlannedCashMovementRequest,
  CreateQuestionRequest,
  CrmLeadActivityDto,
  CrmLeadDetailDto,
  CrmLeadDto,
  CscaClassAttendanceReportDto,
  CscaClassDetailDto,
  CscaClassDto,
  CscaClassroomDto,
  CscaLessonAttendanceDto,
  CscaLessonSessionDto,
  CscaScheduleDto,
  CscaStaffDto,
  CscaStudentDirectoryDto,
  CscaStudentDto,
  DeadLetterDto,
  DepartmentDto,
  EdTechCustomerSummaryDto,
  EdTechSubscriptionDto,
  EmployeeDetailDto,
  EmployeeDto,
  EmployeePaymentDetailsDto,
  EnrollStudentRequest,
  FinanceAuditEntryDto,
  FinanceCategoryDto,
  FinanceTransactionDto,
  FinanceWorkspaceReportDto,
  ForgotPasswordRequest,
  GenerateCscaLessonSessionsRequest,
  GrantMolyVipRequest,
  GrantMolyVipResponseDto,
  InternalCustomerDto,
  InternalResourceDto,
  InterviewCustomerDto,
  InterviewFinancialSummaryDto,
  IssueTeacherAdvanceRequest,
  LeaveRequestDto,
  LmsCourseMappingDto,
  LmsIntegrationOverviewDto,
  LmsOutboxItemDto,
  MolyVipLiveStudentsResponseDto,
  NotificationFeedDto,
  OvertimeRequestDto,
  PaginatedResult,
  PayrollAdjustmentDto,
  PayrollCalculationResultDto,
  PayrollPeriodDetailDto,
  PayrollPeriodDto,
  PayrollWorkEntryDto,
  PayslipDto,
  PayTeacherRequest,
  PlannedCashMovementDto,
  PnlStatementDto,
  QuestionDto,
  RecordStudentReceiptRequest,
  RecordStudentRefundRequest,
  ReturnTeacherAdvanceRequest,
  SelfCreateLeaveRequestDto,
  SelfCreateOvertimeRequestDto,
  SelfProfileDto,
  SelfUpdateBankDetailsRequest,
  SePayOutgoingMatchResponseDto,
  StudentReceivableDto,
  SyncRunDto,
  TeacherCostWorkspaceDto,
  TeacherPaymentHistoryDto,
  TeacherPaymentProofDto,
  TeacherPayrollFullEditResultDto,
  UpdateCrmLeadStageRequest,
  UpdateCscaClassRequest,
  UpdateCscaStaffRequest,
  UpdateEmployeeRequest,
  UpdateStudentPaymentRequest,
  UpdateStudentReceivableRequest,
  UpdateTeacherPayrollFullRequest,
  UpsertCscaLessonAttendanceRequest,
  UpsertInternalCustomerRequest,
  UpsertInternalResourceRequest,
  UpsertLmsCourseMappingRequest,
  UserDto,
} from '../types/api';

export class ApiClientError extends Error {
  readonly status: number;
  readonly isNetworkError: boolean;
  readonly isTimeout: boolean;
  readonly isMaintenance: boolean;

  constructor(
    message: string,
    status: number,
    options?: { isNetworkError?: boolean; isTimeout?: boolean; isMaintenance?: boolean },
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.isNetworkError = Boolean(options?.isNetworkError);
    this.isTimeout = Boolean(options?.isTimeout);
    this.isMaintenance = Boolean(options?.isMaintenance);
  }
}

const apiWake = createApiWake((signal) => fetch('/bff/health/upstream', {
  method: 'GET', cache: 'no-store', credentials: 'same-origin', signal,
}));

async function requestBff<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 20_000,
): Promise<ApiResponse<T>> {
  const needsApi = !['/bff/auth/logout', '/bff/auth/lock', '/bff/auth/biometric/status'].includes(url);
  if (needsApi && !(await apiWake.ready())) {
    const isMaintenance = apiWake.lastFailure() === 'maintenance';
    throw new ApiClientError(
      isMaintenance
        ? 'Hệ thống đang bảo trì. Vui lòng thử lại sau.'
        : 'Máy chủ đang khởi động lại hoặc tạm thời chưa sẵn sàng. Vui lòng thử lại sau vài giây.',
      503,
      { isMaintenance },
    );
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };
    if (init.body !== undefined && !(init.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(url, {
      ...init,
      credentials: 'same-origin',
      headers,
      signal: controller.signal,
    });

    if (needsApi) apiWake.record(res.status);
    const payload = (await res.json().catch(() => null)) as ApiResponse<T> | null;

    if (!res.ok) {
      if (res.status === 401) {
        throw new ApiClientError(
          payload?.message || 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
          401,
        );
      }
      if (res.status === 403) {
        throw new ApiClientError(
          payload?.message || 'Bạn không có quyền thực hiện thao tác này.',
          403,
        );
      }
      if (res.status === 429) {
        throw new ApiClientError(
          payload?.message || 'Thao tác quá nhanh. Vui lòng chờ một phút rồi thử lại.',
          429,
        );
      }
      throw new ApiClientError(
        payload?.message || `Yêu cầu thất bại (HTTP ${res.status}).`,
        res.status,
      );
    }

    if (!payload) {
      throw new ApiClientError('Phản hồi máy chủ không hợp lệ.', res.status);
    }

    return payload;
  } catch (err) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    if (needsApi) apiWake.record(0);
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiClientError(
        'Hết thời gian chờ phản hồi từ máy chủ. Hãy kiểm tra lại danh sách trước khi gửi lại.',
        0,
        { isNetworkError: true, isTimeout: true },
      );
    }
    throw new ApiClientError(
      'Mất kết nối mạng hoặc không thể truy cập máy chủ. Vui lòng kiểm tra kết nối.',
      0,
      { isNetworkError: true },
    );
  } finally {
    clearTimeout(timer);
  }
}

function isGracefulApiUnavailable(err: unknown, allowForbidden = false): boolean {
  if (!(err instanceof ApiClientError)) return false;
  if (err.isNetworkError || err.status === 404 || err.status === 502) return true;
  if (allowForbidden && err.status === 403) return true;
  return false;
}

function normalizeMutationError(err: unknown, fallbackMessage: string): never {
  if (err instanceof ApiClientError) {
    if (err.status === 404) {
      throw new ApiClientError(
        'API chưa sẵn sàng trên máy chủ hiện tại (404). Vui lòng thử lại sau.',
        404,
      );
    }
    throw err;
  }
  throw new ApiClientError(err instanceof Error ? err.message : fallbackMessage, 0, {
    isNetworkError: true,
  });
}

export interface BiometricStatusDto {
  enrolled: boolean;
  username?: string;
  fullName?: string;
  registeredAt?: string;
}

export const bffApi = {
  async getForecast(input: ForecastRequest): Promise<CashForecast> {
    const result = await requestBff<CashForecast>('/bff/dashboard/forecast', {
      method: 'POST', body: JSON.stringify(input), cache: 'no-store',
    });
    if (!result.data || result.data.scope !== input.scope || result.data.days?.length !== 30)
      throw new Error('Chưa tải được dự báo 30 ngày.');
    return result.data;
  },

  async getTuitionReview(): Promise<TuitionReview> {
    const result = await requestBff<TuitionReview>('/bff/finance/workspace/tuition-review', { cache: 'no-store' });
    if (!result.data) throw new Error('Chưa tải được sổ học phí.');
    return result.data;
  },

  async checkCash(kind: string, key: string): Promise<boolean> {
    const result = await requestBff<{ recorded: boolean }>('/bff/finance/workspace/cash-check', {
      method: 'POST', body: JSON.stringify({ kind, key }), cache: 'no-store',
    });
    if (typeof result.data?.recorded !== 'boolean') throw new Error('Chưa xác định được trạng thái phiếu.');
    return result.data.recorded;
  },

  async login(username: string, password: string): Promise<UserDto> {
    const res = await requestBff<{ user: UserDto; expiresAt: string }>('/bff/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    if (!res.data?.user) {
      throw new ApiClientError(res.message || 'Đăng nhập thất bại.', 401);
    }
    return res.data.user;
  },

  async getMe(): Promise<UserDto> {
    const res = await requestBff<UserDto>('/bff/auth/me');
    if (!res.data) {
      throw new ApiClientError('Không thể đọc thông tin tài khoản.', 401);
    }
    return res.data;
  },

  async lockSession(): Promise<void> {
    await requestBff('/bff/auth/lock', { method: 'POST' });
  },

  async logout(): Promise<void> {
    await requestBff('/bff/auth/logout', { method: 'POST' });
  },

  async getBiometricStatus(): Promise<BiometricStatusDto> {
    const res = await requestBff<BiometricStatusDto>('/bff/auth/biometric/status');
    return res.data ?? { enrolled: false };
  },

  async getBiometricRegisterOptions(): Promise<BiometricRegisterOptionsDto> {
    const res = await requestBff<BiometricRegisterOptionsDto>(
      '/bff/auth/biometric/register/options',
      { method: 'POST' },
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Không thể khởi tạo đăng ký sinh trắc học.', 400);
    }
    return res.data;
  },

  async verifyBiometricRegister(payload: {
    challenge: string;
    credentialId: string;
    clientDataJSON: string;
    attestationObject: string;
    authenticatorData?: string;
    publicKeySpki?: string;
    publicKeyAlgorithm?: number;
  }): Promise<BiometricStatusDto> {
    const res = await requestBff<BiometricStatusDto>('/bff/auth/biometric/register/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data ?? { enrolled: true };
  },

  async getBiometricLoginOptions(): Promise<BiometricLoginOptionsDto> {
    const res = await requestBff<BiometricLoginOptionsDto>('/bff/auth/biometric/login/options', {
      method: 'POST',
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Không thể khởi tạo đăng nhập sinh trắc học.', 400);
    }
    return res.data;
  },

  async verifyBiometricLogin(payload: {
    challenge: string;
    credentialId: string;
    clientDataJSON: string;
    authenticatorData: string;
    signature: string;
  }): Promise<UserDto> {
    const res = await requestBff<{ user: UserDto; expiresAt: string }>(
      '/bff/auth/biometric/login/verify',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    if (!res.data?.user) {
      throw new ApiClientError(res.message || 'Đăng nhập sinh trắc học thất bại.', 401);
    }
    return res.data.user;
  },

  async disableBiometric(): Promise<void> {
    await requestBff('/bff/auth/biometric', { method: 'DELETE' });
  },

  async getStudents(search?: string): Promise<CscaStudentDirectoryDto[]> {
    const qs = search?.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    const res = await requestBff<CscaStudentDirectoryDto[]>(`/bff/csca/students${qs}`);
    return res.data ?? [];
  },

  async getClasses(params?: {
    search?: string;
    batch?: string;
    status?: string;
    pageIndex?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<CscaClassDto>> {
    const qs = new URLSearchParams();
    if (params?.search?.trim()) qs.set('search', params.search.trim());
    if (params?.batch?.trim()) qs.set('batch', params.batch.trim());
    if (params?.status?.trim()) qs.set('status', params.status.trim());
    qs.set('pageIndex', String(params?.pageIndex ?? 1));
    qs.set('pageSize', String(params?.pageSize ?? 100));
    const res = await requestBff<PaginatedResult<CscaClassDto>>(`/bff/csca/classes?${qs.toString()}`);
    return (
      res.data ?? {
        items: [],
        pageIndex: params?.pageIndex ?? 1,
        pageSize: params?.pageSize ?? 100,
        totalCount: 0,
        totalPages: 0,
      }
    );
  },

  async getAllClasses(params?: {
    search?: string;
    batch?: string;
    status?: string;
  }): Promise<PaginatedResult<CscaClassDto>> {
    const first = await bffApi.getClasses({ ...params, pageIndex: 1, pageSize: 100 });
    const allItems = [...first.items];
    const totalPages = Math.min(first.totalPages || 1, 10);
    for (let page = 2; page <= totalPages; page += 1) {
      const next = await bffApi.getClasses({ ...params, pageIndex: page, pageSize: 100 });
      allItems.push(...next.items);
    }
    return {
      ...first,
      items: allItems,
      totalCount: Math.max(first.totalCount, allItems.length),
    };
  },

  async getNextClassCode(): Promise<string> {
    const res = await requestBff<string>('/bff/csca/classes/next-code');
    return res.data ?? '';
  },

  async createClass(payload: CreateCscaClassRequest): Promise<CscaClassDto> {
    const res = await requestBff<CscaClassDto>('/bff/csca/classes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Tạo lớp học thất bại.', 400);
    }
    return res.data;
  },

  async getCourses(search?: string): Promise<PaginatedResult<CourseDto>> {
    const qs = new URLSearchParams({ pageIndex: '1', pageSize: '100' });
    if (search?.trim()) qs.set('search', search.trim());
    const res = await requestBff<PaginatedResult<CourseDto>>(`/bff/edtech/courses?${qs.toString()}`);
    return (
      res.data ?? {
        items: [],
        pageIndex: 1,
        pageSize: 100,
        totalCount: 0,
        totalPages: 0,
      }
    );
  },

  async createCourse(payload: CreateCourseRequest): Promise<CourseDto> {
    const res = await requestBff<CourseDto>('/bff/edtech/courses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Tạo khóa học thất bại.', 400);
    }
    return res.data;
  },

  async enrollStudent(classId: string, payload: EnrollStudentRequest): Promise<CscaStudentDto> {
    const res = await requestBff<CscaStudentDto>(`/bff/csca/classes/${classId}/students`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Ghi danh học viên thất bại.', 400);
    }
    return res.data;
  },

  async updateStudent(
    classId: string,
    studentId: string,
    payload: UpdateStudentPaymentRequest,
  ): Promise<CscaStudentDto> {
    const res = await requestBff<CscaStudentDto>(
      `/bff/csca/classes/${classId}/students/${studentId}/payment`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Cập nhật học viên thất bại.', 400);
    }
    return res.data;
  },

  async removeStudent(classId: string, studentId: string): Promise<boolean> {
    const res = await requestBff<boolean>(`/bff/csca/classes/${classId}/students/${studentId}`, {
      method: 'DELETE',
    });
    return Boolean(res.data);
  },

  async getReceivables(): Promise<StudentReceivableDto[]> {
    const res = await requestBff<StudentReceivableDto[]>('/bff/finance/workspace/receivables');
    return res.data ?? [];
  },

  async recordReceipt(
    receivableId: string,
    payload: RecordStudentReceiptRequest,
  ): Promise<StudentReceivableDto> {
    const res = await requestBff<StudentReceivableDto>(
      `/bff/finance/workspace/receivables/${receivableId}/receipts`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Ghi nhận phiếu thu thất bại.', 400);
    }
    return res.data;
  },

  async recordRefund(
    receivableId: string,
    payload: RecordStudentRefundRequest,
  ): Promise<StudentReceivableDto> {
    const res = await requestBff<StudentReceivableDto>(
      `/bff/finance/workspace/receivables/${receivableId}/refunds`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Ghi nhận phiếu hoàn thất bại.', 400);
    }
    return res.data;
  },

  async updateReceivable(
    receivableId: string,
    payload: UpdateStudentReceivableRequest,
  ): Promise<StudentReceivableDto> {
    const res = await requestBff<StudentReceivableDto>(
      `/bff/finance/workspace/receivables/${receivableId}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Cập nhật công nợ thất bại.', 400);
    }
    return res.data;
  },

  async getClassById(classId: string): Promise<CscaClassDetailDto> {
    const res = await requestBff<CscaClassDetailDto>(`/bff/csca/classes/${classId}`);
    if (!res.data) {
      throw new ApiClientError(res.message || 'Không tìm thấy chi tiết lớp học.', 404);
    }
    return res.data;
  },

  async deleteClass(classId: string): Promise<boolean> {
    const res = await requestBff<boolean>(`/bff/csca/classes/${classId}`, {
      method: 'DELETE',
    });
    return Boolean(res.data);
  },

  async getSchedules(classId: string): Promise<CscaScheduleDto[]> {
    const res = await requestBff<CscaScheduleDto[]>(`/bff/csca/classes/${classId}/schedules`);
    return res.data ?? [];
  },

  async addSchedule(classId: string, payload: CreateCscaScheduleRequest): Promise<CscaScheduleDto> {
    const res = await requestBff<CscaScheduleDto>(`/bff/csca/classes/${classId}/schedules`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Thêm lịch tuần thất bại.', 400);
    }
    return res.data;
  },

  async removeSchedule(classId: string, scheduleId: string): Promise<boolean> {
    const res = await requestBff<boolean>(
      `/bff/csca/classes/${classId}/schedules/${scheduleId}`,
      { method: 'DELETE' },
    );
    return Boolean(res.data);
  },

  async getLessonSessions(
    classId: string,
    params?: { fromDate?: string; toDate?: string },
  ): Promise<CscaLessonSessionDto[]> {
    const qs = new URLSearchParams();
    if (params?.fromDate) qs.set('fromDate', params.fromDate);
    if (params?.toDate) qs.set('toDate', params.toDate);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await requestBff<CscaLessonSessionDto[]>(
      `/bff/csca/classes/${classId}/sessions${suffix}`,
    );
    return res.data ?? [];
  },

  async createLessonSession(
    classId: string,
    payload: CreateCscaLessonSessionRequest,
  ): Promise<CscaLessonSessionDto> {
    const res = await requestBff<CscaLessonSessionDto>(`/bff/csca/classes/${classId}/sessions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Tạo buổi học thất bại.', 400);
    }
    return res.data;
  },

  async generateLessonSessions(
    classId: string,
    payload: GenerateCscaLessonSessionsRequest,
  ): Promise<{ count: number; message: string }> {
    const res = await requestBff<number>(`/bff/csca/classes/${classId}/sessions/generate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return { count: res.data ?? 0, message: res.message || `Đã sinh ${res.data ?? 0} buổi học.` };
  },

  async cancelLessonSession(
    classId: string,
    sessionId: string,
    payload: CancelCscaLessonSessionRequest,
  ): Promise<CscaLessonSessionDto> {
    const res = await requestBff<CscaLessonSessionDto>(
      `/bff/csca/classes/${classId}/sessions/${sessionId}/cancel`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Hủy buổi học thất bại.', 400);
    }
    return res.data;
  },

  async getLessonAttendance(
    classId: string,
    sessionId: string,
  ): Promise<CscaLessonAttendanceDto[]> {
    const res = await requestBff<CscaLessonAttendanceDto[]>(
      `/bff/csca/classes/${classId}/sessions/${sessionId}/attendance`,
    );
    return res.data ?? [];
  },

  async upsertLessonAttendance(
    classId: string,
    sessionId: string,
    payload: UpsertCscaLessonAttendanceRequest,
  ): Promise<CscaLessonAttendanceDto> {
    const res = await requestBff<CscaLessonAttendanceDto>(
      `/bff/csca/classes/${classId}/sessions/${sessionId}/attendance`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Lưu điểm danh thất bại.', 400);
    }
    return res.data;
  },

  // ── Finance Workspace, Ledger, Teacher Costs & Reports ──

  async getFinanceWorkspace(params?: {
    from?: string;
    horizonMonths?: number;
  }): Promise<FinanceWorkspaceReportDto> {
    const qs = new URLSearchParams();
    if (params?.from) qs.set('from', params.from);
    if (params?.horizonMonths) qs.set('horizonMonths', String(params.horizonMonths));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await requestBff<FinanceWorkspaceReportDto>(`/bff/finance/workspace${suffix}`);
    if (!res.data) {
      throw new ApiClientError(res.message || 'Không thể tải báo cáo tài chính.', 400);
    }
    return res.data;
  },

  async getFinanceOverview(params?: {
    from?: string;
    to?: string;
  }): Promise<CompanyFinancialOverviewDto> {
    const qs = new URLSearchParams();
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await requestBff<CompanyFinancialOverviewDto>(`/bff/finance/overview${suffix}`);
    if (!res.data) {
      throw new ApiClientError(res.message || 'Không thể tải bảng tổng tài chính.', 400);
    }
    return res.data;
  },

  async getFinanceTransactions(params?: {
    from?: string;
    to?: string;
    type?: string;
    pageIndex?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<FinanceTransactionDto>> {
    const qs = new URLSearchParams();
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    if (params?.type) qs.set('type', params.type);
    qs.set('pageIndex', String(params?.pageIndex ?? 1));
    qs.set('pageSize', String(params?.pageSize ?? 50));
    const res = await requestBff<PaginatedResult<FinanceTransactionDto>>(
      `/bff/finance/transactions?${qs.toString()}`,
    );
    return (
      res.data ?? {
        items: [],
        pageIndex: 1,
        pageSize: params?.pageSize ?? 50,
        totalCount: 0,
        totalPages: 0,
      }
    );
  },

  async createFinanceTransaction(
    payload: CreateFinanceTransactionRequest,
  ): Promise<FinanceTransactionDto> {
    const res = await requestBff<FinanceTransactionDto>('/bff/finance/transactions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Ghi nhận phiếu thu/chi thất bại.', 400);
    }
    return res.data;
  },

  async getFinanceCategories(type?: string): Promise<FinanceCategoryDto[]> {
    const qs = type ? `?type=${encodeURIComponent(type)}` : '';
    const res = await requestBff<FinanceCategoryDto[]>(`/bff/finance/categories${qs}`);
    return res.data ?? [];
  },

  async getCashAccounts(): Promise<CashAccountDto[]> {
    const res = await requestBff<CashAccountDto[]>('/bff/finance/cash-accounts');
    return res.data ?? [];
  },

  async getFinanceAuditTrail(params?: {
    from?: string;
    to?: string;
    search?: string;
    take?: number;
  }): Promise<FinanceAuditEntryDto[]> {
    const qs = new URLSearchParams();
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    if (params?.search?.trim()) qs.set('search', params.search.trim());
    qs.set('take', String(params?.take ?? 100));
    const res = await requestBff<FinanceAuditEntryDto[]>(`/bff/finance/audit-trail?${qs.toString()}`);
    return res.data ?? [];
  },

  async getTeacherCosts(): Promise<TeacherCostWorkspaceDto[]> {
    const res = await requestBff<TeacherCostWorkspaceDto[]>('/bff/finance/workspace/teachers');
    return res.data ?? [];
  },

  async issueTeacherAdvance(payload: IssueTeacherAdvanceRequest): Promise<TeacherCostWorkspaceDto> {
    const res = await requestBff<TeacherCostWorkspaceDto>('/bff/finance/workspace/teacher-advances', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Ghi nhận tạm ứng thất bại.', 400);
    }
    return res.data;
  },

  async returnTeacherAdvance(
    advanceId: string,
    payload: ReturnTeacherAdvanceRequest,
  ): Promise<TeacherCostWorkspaceDto> {
    const res = await requestBff<TeacherCostWorkspaceDto>(
      `/bff/finance/workspace/teacher-advances/${advanceId}/returns`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Ghi nhận hoàn ứng thất bại.', 400);
    }
    return res.data;
  },

  async payTeacher(payload: PayTeacherRequest): Promise<TeacherCostWorkspaceDto> {
    const res = await requestBff<TeacherCostWorkspaceDto>('/bff/finance/workspace/teacher-payments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Thanh toán công giáo viên thất bại.', 400);
    }
    return res.data;
  },

  async createPlannedMovement(
    payload: CreatePlannedCashMovementRequest,
  ): Promise<PlannedCashMovementDto> {
    const res = await requestBff<PlannedCashMovementDto>(
      '/bff/finance/workspace/planned-movements',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Tạo kế hoạch thu/chi thất bại.', 400);
    }
    return res.data;
  },

  async settlePlannedMovement(id: string): Promise<PlannedCashMovementDto> {
    const res = await requestBff<PlannedCashMovementDto>(
      `/bff/finance/workspace/planned-movements/${id}/settle`,
      { method: 'POST' },
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Ghi sổ kế hoạch thất bại.', 400);
    }
    return res.data;
  },

  async cancelPlannedMovement(id: string): Promise<PlannedCashMovementDto> {
    const res = await requestBff<PlannedCashMovementDto>(
      `/bff/finance/workspace/planned-movements/${id}/cancel`,
      { method: 'POST' },
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Hủy kế hoạch thất bại.', 400);
    }
    return res.data;
  },

  // ── HR Employees, Departments & CSCA Class Staff ──
  async getEmployees(params?: {
    search?: string;
    departmentId?: string;
    status?: string;
    segment?: string;
    pageIndex?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<EmployeeDto>> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.departmentId) qs.set('departmentId', params.departmentId);
    if (params?.status) qs.set('status', params.status);
    if (params?.segment) qs.set('segment', params.segment);
    qs.set('pageIndex', String(params?.pageIndex ?? 1));
    qs.set('pageSize', String(params?.pageSize ?? 200));
    const res = await requestBff<PaginatedResult<EmployeeDto>>(`/bff/employees?${qs.toString()}`);
    return (
      res.data ?? {
        items: [],
        totalCount: 0,
        pageIndex: 1,
        pageSize: 200,
        totalPages: 0,
      }
    );
  },

  async getNextEmployeeCode(): Promise<string> {
    const res = await requestBff<string>('/bff/employees/next-code');
    return res.data ?? '';
  },

  async getEmployeeById(id: string): Promise<EmployeeDetailDto> {
    const res = await requestBff<EmployeeDetailDto>(`/bff/employees/${id}`);
    if (!res.data) {
      throw new ApiClientError(res.message || 'Không tìm thấy nhân sự.', 404);
    }
    return res.data;
  },

  async getEmployeePaymentDetails(id: string): Promise<EmployeePaymentDetailsDto> {
    const res = await requestBff<EmployeePaymentDetailsDto>(`/bff/employees/${id}/payment-details`);
    return (
      res.data ?? {
        employeeId: id,
        bankName: null,
        bankAccountNumber: null,
        bankAccountHolder: null,
      }
    );
  },

  async createEmployee(payload: CreateEmployeeRequest): Promise<EmployeeDto> {
    const res = await requestBff<EmployeeDto>('/bff/employees', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Tạo nhân sự thất bại.', 400);
    }
    return res.data;
  },

  async updateEmployee(id: string, payload: UpdateEmployeeRequest): Promise<EmployeeDto> {
    const res = await requestBff<EmployeeDto>(`/bff/employees/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Cập nhật nhân sự thất bại.', 400);
    }
    return res.data;
  },

  async deleteEmployee(id: string): Promise<boolean> {
    const res = await requestBff<boolean>(`/bff/employees/${id}`, { method: 'DELETE' });
    return Boolean(res.data);
  },

  async getDepartments(): Promise<DepartmentDto[]> {
    const res = await requestBff<DepartmentDto[]>('/bff/departments');
    return res.data ?? [];
  },

  async createDepartment(payload: CreateDepartmentRequest): Promise<DepartmentDto> {
    const res = await requestBff<DepartmentDto>('/bff/departments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Tạo phòng ban thất bại.', 400);
    }
    return res.data;
  },

  async assignClassStaff(classId: string, payload: AssignStaffRequest): Promise<CscaStaffDto> {
    const res = await requestBff<CscaStaffDto>(`/bff/csca/classes/${classId}/staff`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Phân công nhân sự thất bại.', 400);
    }
    return res.data;
  },

  async updateClassStaff(
    classId: string,
    staffId: string,
    payload: UpdateCscaStaffRequest,
  ): Promise<CscaStaffDto> {
    const res = await requestBff<CscaStaffDto>(
      `/bff/csca/classes/${classId}/staff/${staffId}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Cập nhật phân công thất bại.', 400);
    }
    return res.data;
  },

  async removeClassStaff(classId: string, staffId: string): Promise<boolean> {
    const res = await requestBff<boolean>(`/bff/csca/classes/${classId}/staff/${staffId}`, {
      method: 'DELETE',
    });
    return Boolean(res.data);
  },

  // ── HR Payroll & Attendance ──
  async getPayrollPeriods(params?: {
    year?: number;
    status?: string;
    segment?: string;
    pageIndex?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<PayrollPeriodDto>> {
    const qs = new URLSearchParams();
    if (params?.year) qs.set('year', String(params.year));
    if (params?.status) qs.set('status', params.status);
    if (params?.segment) qs.set('segment', params.segment);
    qs.set('pageIndex', String(params?.pageIndex ?? 1));
    qs.set('pageSize', String(params?.pageSize ?? 50));
    const res = await requestBff<PaginatedResult<PayrollPeriodDto>>(
      `/bff/payroll/periods?${qs.toString()}`,
    );
    return (
      res.data ?? { items: [], totalCount: 0, pageIndex: 1, pageSize: 50, totalPages: 0 }
    );
  },

  async createPayrollPeriod(payload: CreatePayrollPeriodRequest): Promise<PayrollPeriodDto> {
    const res = await requestBff<PayrollPeriodDto>('/bff/payroll/periods', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Tạo kỳ lương thất bại.', 400);
    }
    return res.data;
  },

  async getPayrollPeriodById(id: string): Promise<PayrollPeriodDetailDto> {
    const res = await requestBff<PayrollPeriodDetailDto>(`/bff/payroll/periods/${id}`);
    if (!res.data) {
      throw new ApiClientError(res.message || 'Không tìm thấy kỳ lương.', 404);
    }
    return res.data;
  },

  async calculatePayroll(periodId: string): Promise<PayrollCalculationResultDto> {
    const res = await requestBff<PayrollCalculationResultDto>(
      `/bff/payroll/periods/${periodId}/calculate`,
      { method: 'POST' },
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Tính lương thất bại.', 400);
    }
    return res.data;
  },

  async submitPayrollForReview(periodId: string, comments?: string): Promise<PayrollPeriodDto> {
    const res = await requestBff<PayrollPeriodDto>(
      `/bff/payroll/periods/${periodId}/submit-review`,
      { method: 'POST', body: JSON.stringify({ comments: comments || null }) },
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Gửi duyệt kỳ lương thất bại.', 400);
    }
    return res.data;
  },

  async approvePayroll(periodId: string, comments?: string): Promise<PayrollPeriodDto> {
    const res = await requestBff<PayrollPeriodDto>(`/bff/payroll/periods/${periodId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ comments: comments || null }),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Phê duyệt kỳ lương thất bại.', 400);
    }
    return res.data;
  },

  async markPayrollPaid(periodId: string, comments?: string): Promise<PayrollPeriodDto> {
    const res = await requestBff<PayrollPeriodDto>(`/bff/payroll/periods/${periodId}/mark-paid`, {
      method: 'POST',
      body: JSON.stringify({ comments: comments || null }),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Xác nhận chi lương thất bại.', 400);
    }
    return res.data;
  },

  async publishPayroll(periodId: string, comments?: string): Promise<PayrollPeriodDto> {
    const res = await requestBff<PayrollPeriodDto>(`/bff/payroll/periods/${periodId}/publish`, {
      method: 'POST',
      body: JSON.stringify({ comments: comments || null }),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Phát hành phiếu lương thất bại.', 400);
    }
    return res.data;
  },

  async cancelPayrollPeriod(periodId: string, comments?: string): Promise<PayrollPeriodDto> {
    const res = await requestBff<PayrollPeriodDto>(`/bff/payroll/periods/${periodId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ comments: comments || null }),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Hủy kỳ lương thất bại.', 400);
    }
    return res.data;
  },

  async getPayrollWorkEntries(periodId: string): Promise<PayrollWorkEntryDto[]> {
    const res = await requestBff<PayrollWorkEntryDto[]>(
      `/bff/payroll/periods/${periodId}/work-entries`,
    );
    return res.data ?? [];
  },

  async addPayrollWorkEntry(
    periodId: string,
    payload: CreatePayrollWorkEntryRequest,
  ): Promise<PayrollWorkEntryDto> {
    const res = await requestBff<PayrollWorkEntryDto>(
      `/bff/payroll/periods/${periodId}/work-entries`,
      { method: 'POST', body: JSON.stringify(payload) },
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Thêm đầu việc thất bại.', 400);
    }
    return res.data;
  },

  async voidPayrollWorkEntry(entryId: string): Promise<boolean> {
    const res = await requestBff<boolean>(`/bff/payroll/work-entries/${entryId}/void`, {
      method: 'POST',
    });
    return Boolean(res.data);
  },

  async addPayrollAdjustment(
    periodId: string,
    payload: CreatePayrollAdjustmentRequest,
  ): Promise<PayrollAdjustmentDto> {
    const res = await requestBff<PayrollAdjustmentDto>(
      `/bff/payroll/periods/${periodId}/adjustments`,
      { method: 'POST', body: JSON.stringify(payload) },
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Thêm điều chỉnh lương thất bại.', 400);
    }
    return res.data;
  },

  async deletePayrollAdjustment(adjustmentId: string): Promise<boolean> {
    const res = await requestBff<boolean>(`/bff/payroll/adjustments/${adjustmentId}`, {
      method: 'DELETE',
    });
    return Boolean(res.data);
  },

  async getMyPayslips(pageIndex = 1, pageSize = 20): Promise<PaginatedResult<PayslipDto>> {
    const res = await requestBff<PaginatedResult<PayslipDto>>(
      `/bff/payroll/my-payslips?pageIndex=${pageIndex}&pageSize=${pageSize}`,
    );
    return (
      res.data ?? { items: [], totalCount: 0, pageIndex: 1, pageSize: 20, totalPages: 0 }
    );
  },

  async getAttendanceRecords(params?: {
    fromDate?: string;
    toDate?: string;
    employeeId?: string;
    status?: string;
    pageSize?: number;
  }): Promise<PaginatedResult<AttendanceRecordDto>> {
    const qs = new URLSearchParams();
    if (params?.fromDate) qs.set('fromDate', params.fromDate);
    if (params?.toDate) qs.set('toDate', params.toDate);
    if (params?.employeeId) qs.set('employeeId', params.employeeId);
    if (params?.status) qs.set('status', params.status);
    qs.set('pageSize', String(params?.pageSize ?? 100));
    const res = await requestBff<PaginatedResult<AttendanceRecordDto>>(
      `/bff/attendance?${qs.toString()}`,
    );
    return (
      res.data ?? { items: [], totalCount: 0, pageIndex: 1, pageSize: 100, totalPages: 0 }
    );
  },

  async getAttendanceSummary(params?: {
    fromDate?: string;
    toDate?: string;
  }): Promise<AttendanceSummaryDto> {
    const qs = new URLSearchParams();
    if (params?.fromDate) qs.set('fromDate', params.fromDate);
    if (params?.toDate) qs.set('toDate', params.toDate);
    const res = await requestBff<AttendanceSummaryDto>(
      `/bff/attendance/summary?${qs.toString()}`,
    );
    return (
      res.data ?? {
        totalRecords: 0,
        presentCount: 0,
        lateCount: 0,
        absentCount: 0,
        leaveCount: 0,
        totalWorkHours: 0,
      }
    );
  },

  async recordAttendance(payload: CreateAttendanceRecordRequest): Promise<AttendanceRecordDto> {
    const res = await requestBff<AttendanceRecordDto>('/bff/attendance', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Ghi nhận chấm công thất bại.', 400);
    }
    return res.data;
  },

  // ── Change Password ──
  async changePassword(payload: ChangePasswordRequest): Promise<string> {
    const res = await requestBff<string>('/bff/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.message || 'Đổi mật khẩu thành công.';
  },

  // ── Module 08: Interview, EdTech & Internal Data ──
  async getInterviewCustomers(params?: {
    search?: string;
    pageSize?: number;
  }): Promise<PaginatedResult<InterviewCustomerDto>> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    qs.set('pageSize', String(params?.pageSize ?? 100));
    const res = await requestBff<PaginatedResult<InterviewCustomerDto>>(
      `/bff/interview/customers?${qs.toString()}`,
    );
    return res.data ?? { items: [], totalCount: 0, pageIndex: 1, pageSize: 100, totalPages: 0 };
  },

  async getInterviewFinancialSummary(): Promise<InterviewFinancialSummaryDto> {
    const res = await requestBff<InterviewFinancialSummaryDto>('/bff/interview/financial-summary');
    return res.data ?? { totalCustomers: 0, paidCustomers: 0, totalRevenue: 0 };
  },

  async createInterviewCustomer(
    payload: CreateInterviewCustomerRequest,
  ): Promise<InterviewCustomerDto> {
    const res = await requestBff<InterviewCustomerDto>('/bff/interview/customers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Tạo khách Interview thất bại.', 400);
    }
    return res.data;
  },

  async updateInterviewCustomer(
    id: string,
    payload: CreateInterviewCustomerRequest,
  ): Promise<InterviewCustomerDto> {
    const res = await requestBff<InterviewCustomerDto>(`/bff/interview/customers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Cập nhật khách Interview thất bại.', 400);
    }
    return res.data;
  },

  async deleteInterviewCustomer(id: string): Promise<boolean> {
    const res = await requestBff<boolean>(`/bff/interview/customers/${id}`, { method: 'DELETE' });
    return Boolean(res.data);
  },

  async getQuestions(params?: {
    search?: string;
    difficulty?: string;
    pageSize?: number;
  }): Promise<PaginatedResult<QuestionDto>> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.difficulty) qs.set('difficulty', params.difficulty);
    qs.set('pageSize', String(params?.pageSize ?? 50));
    const res = await requestBff<PaginatedResult<QuestionDto>>(
      `/bff/edtech/questions?${qs.toString()}`,
    );
    return res.data ?? { items: [], totalCount: 0, pageIndex: 1, pageSize: 50, totalPages: 0 };
  },

  async createQuestion(payload: CreateQuestionRequest): Promise<QuestionDto> {
    const res = await requestBff<QuestionDto>('/bff/edtech/questions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Tạo câu hỏi thất bại.', 400);
    }
    return res.data;
  },

  async publishQuestionVersion(versionId: string, notes?: string): Promise<boolean> {
    await requestBff(`/bff/edtech/questions/versions/${versionId}/publish`, {
      method: 'POST',
      body: JSON.stringify({ notes: notes || null }),
    });
    return true;
  },

  async getEdTechCustomers(search?: string): Promise<PaginatedResult<EdTechCustomerSummaryDto>> {
    const qs = new URLSearchParams({ pageSize: '50' });
    if (search) qs.set('search', search);
    const res = await requestBff<PaginatedResult<EdTechCustomerSummaryDto>>(
      `/bff/edtech/customers?${qs.toString()}`,
    );
    return res.data ?? { items: [], totalCount: 0, pageIndex: 1, pageSize: 50, totalPages: 0 };
  },

  async getEdTechSubscriptions(status?: string): Promise<PaginatedResult<EdTechSubscriptionDto>> {
    const qs = new URLSearchParams({ pageSize: '50' });
    if (status) qs.set('status', status);
    const res = await requestBff<PaginatedResult<EdTechSubscriptionDto>>(
      `/bff/edtech/subscriptions?${qs.toString()}`,
    );
    return res.data ?? { items: [], totalCount: 0, pageIndex: 1, pageSize: 50, totalPages: 0 };
  },

  async getInternalCustomers(
    segment = 'cong-nghe-giao-duc',
    search?: string,
  ): Promise<PaginatedResult<InternalCustomerDto>> {
    const qs = new URLSearchParams({ pageSize: '100' });
    if (search) qs.set('search', search);
    const res = await requestBff<PaginatedResult<InternalCustomerDto>>(
      `/bff/noi-bo/${segment}/khach-hang?${qs.toString()}`,
    );
    return res.data ?? { items: [], totalCount: 0, pageIndex: 1, pageSize: 100, totalPages: 0 };
  },

  async createInternalCustomer(
    payload: UpsertInternalCustomerRequest,
    segment = 'cong-nghe-giao-duc',
  ): Promise<InternalCustomerDto> {
    const res = await requestBff<InternalCustomerDto>(`/bff/noi-bo/${segment}/khach-hang`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Tạo khách nội bộ thất bại.', 400);
    }
    return res.data;
  },

  async deleteInternalCustomer(id: string, segment = 'cong-nghe-giao-duc'): Promise<boolean> {
    const res = await requestBff<boolean>(`/bff/noi-bo/${segment}/khach-hang/${id}`, {
      method: 'DELETE',
    });
    return Boolean(res.data);
  },

  async getInternalResources(
    segment = 'cong-nghe-giao-duc',
    search?: string,
  ): Promise<PaginatedResult<InternalResourceDto>> {
    const qs = new URLSearchParams({ pageSize: '100' });
    if (search) qs.set('search', search);
    const res = await requestBff<PaginatedResult<InternalResourceDto>>(
      `/bff/noi-bo/${segment}/tai-lieu?${qs.toString()}`,
    );
    return res.data ?? { items: [], totalCount: 0, pageIndex: 1, pageSize: 100, totalPages: 0 };
  },

  async createInternalResource(
    payload: UpsertInternalResourceRequest,
    segment = 'cong-nghe-giao-duc',
  ): Promise<InternalResourceDto> {
    const res = await requestBff<InternalResourceDto>(`/bff/noi-bo/${segment}/tai-lieu`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Tạo tài liệu nội bộ thất bại.', 400);
    }
    return res.data;
  },

  async deleteInternalResource(id: string, segment = 'cong-nghe-giao-duc'): Promise<boolean> {
    const res = await requestBff<boolean>(`/bff/noi-bo/${segment}/tai-lieu/${id}`, {
      method: 'DELETE',
    });
    return Boolean(res.data);
  },

  // ── Module 09: LMS Integration & System Sync ──
  async getLmsOverview(): Promise<LmsIntegrationOverviewDto> {
    const res = await requestBff<LmsIntegrationOverviewDto>('/bff/lms/overview');
    if (!res.data) {
      throw new ApiClientError(res.message || 'Không thể tải trạng thái LMS.', 400);
    }
    return res.data;
  },

  async getLmsCourseMappings(search?: string): Promise<PaginatedResult<LmsCourseMappingDto>> {
    const qs = new URLSearchParams({ pageSize: '50' });
    if (search) qs.set('search', search);
    const res = await requestBff<PaginatedResult<LmsCourseMappingDto>>(
      `/bff/lms/course-mappings?${qs.toString()}`,
    );
    return res.data ?? { items: [], totalCount: 0, pageIndex: 1, pageSize: 50, totalPages: 0 };
  },

  async upsertLmsCourseMapping(
    courseId: string,
    payload: UpsertLmsCourseMappingRequest,
  ): Promise<LmsCourseMappingDto> {
    const res = await requestBff<LmsCourseMappingDto>(`/bff/lms/course-mappings/${courseId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Lưu mapping khóa học LMS thất bại.', 400);
    }
    return res.data;
  },

  async getLmsOutbox(status?: string): Promise<PaginatedResult<LmsOutboxItemDto>> {
    const qs = new URLSearchParams({ pageSize: '50' });
    if (status) qs.set('status', status);
    const res = await requestBff<PaginatedResult<LmsOutboxItemDto>>(
      `/bff/lms/outbox?${qs.toString()}`,
    );
    return res.data ?? { items: [], totalCount: 0, pageIndex: 1, pageSize: 50, totalPages: 0 };
  },

  async retryLmsOutbox(outboxId: string): Promise<LmsOutboxItemDto> {
    const res = await requestBff<LmsOutboxItemDto>(`/bff/lms/outbox/${outboxId}/retry`, {
      method: 'POST',
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Không thể retry outbox LMS.', 400);
    }
    return res.data;
  },

  async dispatchLmsOutbox(batchSize = 20): Promise<{ message: string }> {
    const res = await requestBff<unknown>(`/bff/lms/outbox/dispatch?batchSize=${batchSize}`, {
      method: 'POST',
    });
    return { message: res.message || 'Đã xử lý hàng chờ LMS.' };
  },

  async getSyncRuns(): Promise<PaginatedResult<SyncRunDto>> {
    const res = await requestBff<PaginatedResult<SyncRunDto>>(
      '/bff/system/sync/runs?pageSize=30',
    );
    return res.data ?? { items: [], totalCount: 0, pageIndex: 1, pageSize: 30, totalPages: 0 };
  },

  async getDeadLetters(resolved = false): Promise<PaginatedResult<DeadLetterDto>> {
    const res = await requestBff<PaginatedResult<DeadLetterDto>>(
      `/bff/system/sync/dead-letters?resolved=${resolved}&pageSize=30`,
    );
    return res.data ?? { items: [], totalCount: 0, pageIndex: 1, pageSize: 30, totalPages: 0 };
  },

  async retryDeadLetter(id: string): Promise<boolean> {
    await requestBff(`/bff/system/sync/dead-letters/${id}/retry`, { method: 'POST' });
    return true;
  },

  // ── v2.7.2 / v2.7.3 Teacher Proof Upload, Payroll Full Edit, Class Update & Forgot Password ──
  async uploadTeacherPaymentProof(paymentId: string, file: File): Promise<TeacherPaymentProofDto> {
    const form = new FormData();
    form.append('file', file, file.name);
    const res = await requestBff<TeacherPaymentProofDto>(
      `/bff/finance/workspace/teacher-payments/${paymentId}/proof`,
      { method: 'POST', body: form },
      45_000,
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Tải chứng từ chuyển khoản thất bại.', 400);
    }
    return res.data;
  },

  async retryTeacherPaymentLmsSync(paymentId: string): Promise<TeacherPaymentHistoryDto> {
    const res = await requestBff<TeacherPaymentHistoryDto>(
      `/bff/finance/workspace/teacher-payments/${paymentId}/retry-lms-sync`,
      { method: 'POST' },
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Đồng bộ lại phiếu trả công sang LMS thất bại.', 400);
    }
    return res.data;
  },

  async updateTeacherPayrollFull(
    employeeId: string,
    payload: UpdateTeacherPayrollFullRequest,
  ): Promise<TeacherPayrollFullEditResultDto> {
    const res = await requestBff<TeacherPayrollFullEditResultDto>(
      `/bff/finance/workspace/teacher-payroll/${employeeId}`,
      { method: 'PUT', body: JSON.stringify(payload) },
    );
    if (!res.data) {
      throw new ApiClientError(res.message || 'Cập nhật bảng lương giáo viên thất bại.', 400);
    }
    return res.data;
  },

  async updateClass(classId: string, payload: UpdateCscaClassRequest): Promise<CscaClassDto> {
    const res = await requestBff<CscaClassDto>(`/bff/csca/classes/${classId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    if (!res.data) {
      throw new ApiClientError(res.message || 'Cập nhật lớp học thất bại.', 400);
    }
    return res.data;
  },

  async forgotPassword(payload: ForgotPasswordRequest): Promise<string> {
    const res = await requestBff<string>('/bff/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return (
      res.message ||
      'Yêu cầu cấp lại mật khẩu đã được gửi đến Quản trị viên Tổng công ty.'
    );
  },

  // ── Day 5–8 Parity: Notifications (/api/v1/notifications) ──

  async getNotifications(params?: {
    unreadOnly?: boolean;
    category?: string;
    limit?: number;
  }): Promise<NotificationFeedDto> {
    const qs = new URLSearchParams();
    if (params?.unreadOnly) qs.set('unreadOnly', 'true');
    if (params?.category?.trim()) qs.set('category', params.category.trim());
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    try {
      const res = await requestBff<NotificationFeedDto>(`/bff/notifications${suffix}`);
      return res.data ?? { unreadCount: 0, items: [] };
    } catch (err) {
      if (isGracefulApiUnavailable(err)) {
        return { unreadCount: 0, items: [] };
      }
      throw err;
    }
  },

  async markNotificationRead(id: string): Promise<boolean> {
    try {
      const res = await requestBff<boolean>(`/bff/notifications/${id}/read`, {
        method: 'POST',
      });
      return Boolean(res.data ?? true);
    } catch (err) {
      if (isGracefulApiUnavailable(err)) {
        return false;
      }
      normalizeMutationError(err, 'Không thể đánh dấu đã đọc thông báo.');
    }
  },

  async markAllNotificationsRead(): Promise<number> {
    try {
      const res = await requestBff<number>('/bff/notifications/read-all', {
        method: 'POST',
      });
      return res.data ?? 0;
    } catch (err) {
      if (isGracefulApiUnavailable(err)) {
        return 0;
      }
      normalizeMutationError(err, 'Không thể đánh dấu đã đọc tất cả thông báo.');
    }
  },

  async scanOperationalAlerts(): Promise<AlertsScanResultDto | null> {
    try {
      const res = await requestBff<AlertsScanResultDto>('/bff/notifications/scan', {
        method: 'POST',
      });
      return res.data ?? null;
    } catch (err) {
      if (isGracefulApiUnavailable(err)) {
        return null;
      }
      normalizeMutationError(err, 'Không thể quét nhắc việc tự động.');
    }
  },

  // ── Day 5–8 Parity: CRM Leads (/api/v1/crm/leads) ──

  async getCrmLeads(params?: {
    businessSegment?: string;
    stage?: string;
    followUpTodayOnly?: boolean;
    search?: string;
    pageIndex?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<CrmLeadDto>> {
    const pageIndex = params?.pageIndex ?? 1;
    const pageSize = params?.pageSize ?? 80;
    const qs = new URLSearchParams();
    if (params?.businessSegment?.trim()) qs.set('businessSegment', params.businessSegment.trim());
    if (params?.stage?.trim()) qs.set('stage', params.stage.trim());
    if (params?.followUpTodayOnly) qs.set('followUpTodayOnly', 'true');
    if (params?.search?.trim()) qs.set('search', params.search.trim());
    qs.set('pageIndex', String(pageIndex));
    qs.set('pageSize', String(pageSize));
    try {
      const res = await requestBff<PaginatedResult<CrmLeadDto>>(`/bff/crm/leads?${qs.toString()}`);
      return (
        res.data ?? {
          items: [],
          pageIndex,
          pageSize,
          totalCount: 0,
          totalPages: 0,
        }
      );
    } catch (err) {
      if (isGracefulApiUnavailable(err)) {
        return { items: [], pageIndex, pageSize, totalCount: 0, totalPages: 0 };
      }
      throw err;
    }
  },

  async getCrmLeadById(id: string): Promise<CrmLeadDetailDto | null> {
    try {
      const res = await requestBff<CrmLeadDetailDto>(`/bff/crm/leads/${id}`);
      return res.data ?? null;
    } catch (err) {
      if (isGracefulApiUnavailable(err)) {
        return null;
      }
      throw err;
    }
  },

  async createCrmLead(payload: CreateCrmLeadRequest): Promise<CrmLeadDto> {
    try {
      const res = await requestBff<CrmLeadDto>('/bff/crm/leads', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.data) {
        throw new ApiClientError(res.message || 'Tạo khách tiềm năng thất bại.', 400);
      }
      return res.data;
    } catch (err) {
      normalizeMutationError(err, 'Tạo khách tiềm năng thất bại.');
    }
  },

  async addCrmLeadActivity(
    id: string,
    payload: AddCrmLeadActivityRequest,
  ): Promise<CrmLeadActivityDto> {
    try {
      const res = await requestBff<CrmLeadActivityDto>(`/bff/crm/leads/${id}/activities`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.data) {
        throw new ApiClientError(res.message || 'Ghi lịch sử chăm sóc thất bại.', 400);
      }
      return res.data;
    } catch (err) {
      normalizeMutationError(err, 'Ghi lịch sử chăm sóc thất bại.');
    }
  },

  async updateCrmLeadStage(
    id: string,
    payload: UpdateCrmLeadStageRequest,
  ): Promise<CrmLeadDto> {
    try {
      const res = await requestBff<CrmLeadDto>(`/bff/crm/leads/${id}/stage`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      if (!res.data) {
        throw new ApiClientError(res.message || 'Chuyển giai đoạn Lead thất bại.', 400);
      }
      return res.data;
    } catch (err) {
      normalizeMutationError(err, 'Chuyển giai đoạn Lead thất bại.');
    }
  },

  // ── Day 5–8 Parity: Employee Self-Service (/api/v1/me/...) ──

  async getMyProfile(): Promise<SelfProfileDto | null> {
    try {
      const res = await requestBff<SelfProfileDto>('/bff/me/profile');
      return res.data ?? null;
    } catch (err) {
      if (isGracefulApiUnavailable(err)) {
        return null;
      }
      throw err;
    }
  },

  /**
   * Calls GET /api/v1/me/payslips (returns full PayslipDto[] including OT, BHXH, PIT).
   * Note: existing `getMyPayslips(pageIndex, pageSize)` remains intact for PayrollPage.
   */
  async getMySelfPayslips(): Promise<PayslipDto[]> {
    try {
      const res = await requestBff<PayslipDto[]>('/bff/me/payslips');
      return res.data ?? [];
    } catch (err) {
      if (isGracefulApiUnavailable(err)) {
        return [];
      }
      throw err;
    }
  },

  async getMyLeaveRequests(): Promise<LeaveRequestDto[]> {
    try {
      const res = await requestBff<LeaveRequestDto[]>('/bff/me/leave-requests');
      return res.data ?? [];
    } catch (err) {
      if (isGracefulApiUnavailable(err)) {
        return [];
      }
      throw err;
    }
  },

  async submitMyLeaveRequest(payload: SelfCreateLeaveRequestDto): Promise<LeaveRequestDto> {
    try {
      const res = await requestBff<LeaveRequestDto>('/bff/me/leave-requests', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.data) {
        throw new ApiClientError(res.message || 'Gửi đơn nghỉ phép thất bại.', 400);
      }
      return res.data;
    } catch (err) {
      normalizeMutationError(err, 'Gửi đơn nghỉ phép thất bại.');
    }
  },

  async getMyOvertimeRequests(): Promise<OvertimeRequestDto[]> {
    try {
      const res = await requestBff<OvertimeRequestDto[]>('/bff/me/overtime-requests');
      return res.data ?? [];
    } catch (err) {
      if (isGracefulApiUnavailable(err)) {
        return [];
      }
      throw err;
    }
  },

  async submitMyOvertimeRequest(
    payload: SelfCreateOvertimeRequestDto,
  ): Promise<OvertimeRequestDto> {
    try {
      const res = await requestBff<OvertimeRequestDto>('/bff/me/overtime-requests', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.data) {
        throw new ApiClientError(res.message || 'Gửi đăng ký tăng ca thất bại.', 400);
      }
      return res.data;
    } catch (err) {
      normalizeMutationError(err, 'Gửi đăng ký tăng ca thất bại.');
    }
  },

  async updateMyBankDetails(payload: SelfUpdateBankDetailsRequest): Promise<SelfProfileDto> {
    try {
      const res = await requestBff<SelfProfileDto>('/bff/me/bank-details', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      if (!res.data) {
        throw new ApiClientError(res.message || 'Cập nhật tài khoản ngân hàng thất bại.', 400);
      }
      return res.data;
    } catch (err) {
      normalizeMutationError(err, 'Cập nhật tài khoản ngân hàng thất bại.');
    }
  },

  // ── Day 5–8 Parity: Manager Quick Approvals (/api/v1/hr/...) ──

  async getPendingLeaveRequests(): Promise<LeaveRequestDto[]> {
    try {
      const res = await requestBff<LeaveRequestDto[]>('/bff/hr/leave-requests?status=Pending');
      return res.data ?? [];
    } catch (err) {
      if (isGracefulApiUnavailable(err, true)) {
        return [];
      }
      throw err;
    }
  },

  async approveLeaveRequest(id: string): Promise<LeaveRequestDto> {
    try {
      const res = await requestBff<LeaveRequestDto>(`/bff/hr/leave-requests/${id}/approve`, {
        method: 'POST',
      });
      if (!res.data) {
        throw new ApiClientError(res.message || 'Duyệt đơn nghỉ phép thất bại.', 400);
      }
      return res.data;
    } catch (err) {
      normalizeMutationError(err, 'Duyệt đơn nghỉ phép thất bại.');
    }
  },

  async rejectLeaveRequest(id: string, reason?: string | null): Promise<LeaveRequestDto> {
    try {
      const res = await requestBff<LeaveRequestDto>(`/bff/hr/leave-requests/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason?.trim() || null }),
      });
      if (!res.data) {
        throw new ApiClientError(res.message || 'Từ chối đơn nghỉ phép thất bại.', 400);
      }
      return res.data;
    } catch (err) {
      normalizeMutationError(err, 'Từ chối đơn nghỉ phép thất bại.');
    }
  },

  async getPendingOvertimeRequests(): Promise<OvertimeRequestDto[]> {
    try {
      const res = await requestBff<OvertimeRequestDto[]>(
        '/bff/hr/overtime-requests?status=Pending',
      );
      return res.data ?? [];
    } catch (err) {
      if (isGracefulApiUnavailable(err, true)) {
        return [];
      }
      throw err;
    }
  },

  async approveOvertimeRequest(id: string): Promise<OvertimeRequestDto> {
    try {
      const res = await requestBff<OvertimeRequestDto>(
        `/bff/hr/overtime-requests/${id}/approve`,
        { method: 'POST' },
      );
      if (!res.data) {
        throw new ApiClientError(res.message || 'Duyệt đơn tăng ca thất bại.', 400);
      }
      return res.data;
    } catch (err) {
      normalizeMutationError(err, 'Duyệt đơn tăng ca thất bại.');
    }
  },

  async rejectOvertimeRequest(id: string, reason?: string | null): Promise<OvertimeRequestDto> {
    try {
      const res = await requestBff<OvertimeRequestDto>(
        `/bff/hr/overtime-requests/${id}/reject`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: reason?.trim() || null }),
        },
      );
      if (!res.data) {
        throw new ApiClientError(res.message || 'Từ chối đơn tăng ca thất bại.', 400);
      }
      return res.data;
    } catch (err) {
      normalizeMutationError(err, 'Từ chối đơn tăng ca thất bại.');
    }
  },

  // ── PWA Upgrade: Break-even, Attendance Report, Classrooms, Moly VIP, SePay Recon & P&L ──

  async getClassBreakEven(
    classId: string,
    params?: { from?: string; to?: string },
  ): Promise<ClassBreakEvenAnalysisDto | null> {
    try {
      const qs = new URLSearchParams();
      if (params?.from) qs.set('from', params.from);
      if (params?.to) qs.set('to', params.to);
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      const res = await requestBff<ClassBreakEvenAnalysisDto>(
        `/bff/csca/classes/${classId}/break-even${suffix}`,
      );
      return res.data ?? null;
    } catch (err) {
      if (isGracefulApiUnavailable(err, true)) return null;
      throw err;
    }
  },

  async getClassAttendanceReport(
    classId: string,
    params?: { fromDate?: string; toDate?: string },
  ): Promise<CscaClassAttendanceReportDto | null> {
    try {
      const qs = new URLSearchParams();
      if (params?.fromDate) qs.set('fromDate', params.fromDate);
      if (params?.toDate) qs.set('toDate', params.toDate);
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      const res = await requestBff<CscaClassAttendanceReportDto>(
        `/bff/csca/classes/${classId}/attendance-report${suffix}`,
      );
      return res.data ?? null;
    } catch (err) {
      if (isGracefulApiUnavailable(err, true)) return null;
      throw err;
    }
  },

  async getClassrooms(includeInactive = false): Promise<CscaClassroomDto[]> {
    try {
      const suffix = includeInactive ? '?includeInactive=true' : '';
      const res = await requestBff<CscaClassroomDto[]>(`/bff/csca/classrooms${suffix}`);
      return res.data ?? [];
    } catch (err) {
      if (isGracefulApiUnavailable(err, true)) return [];
      throw err;
    }
  },

  async getMolyVipLiveStudents(params?: {
    search?: string;
    classId?: string;
    classType?: string;
    paymentFilter?: string;
    includeTrial?: boolean;
  }): Promise<MolyVipLiveStudentsResponseDto | null> {
    try {
      const qs = new URLSearchParams();
      if (params?.search?.trim()) qs.set('search', params.search.trim());
      if (params?.classId) qs.set('classId', params.classId);
      if (params?.classType) qs.set('classType', params.classType);
      if (params?.paymentFilter) qs.set('paymentFilter', params.paymentFilter);
      if (params?.includeTrial !== undefined) qs.set('includeTrial', String(params.includeTrial));
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      const res = await requestBff<MolyVipLiveStudentsResponseDto>(
        `/bff/csca/moly-vip/live-students${suffix}`,
      );
      return res.data ?? null;
    } catch (err) {
      if (isGracefulApiUnavailable(err, true)) return null;
      throw err;
    }
  },

  async grantMolyVip(payload: GrantMolyVipRequest): Promise<GrantMolyVipResponseDto> {
    try {
      const res = await requestBff<GrantMolyVipResponseDto>('/bff/csca/moly-vip/grant', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.data) {
        throw new ApiClientError(res.message || 'Cấp VIP Moly thất bại.', 400);
      }
      return res.data;
    } catch (err) {
      normalizeMutationError(err, 'Cấp VIP Moly thất bại.');
    }
  },

  async getBankReconciliation(limit = 100): Promise<BankReconciliationOverviewDto | null> {
    try {
      const res = await requestBff<BankReconciliationOverviewDto>(
        `/bff/bank-reconciliation?limit=${limit}`,
      );
      return res.data ?? null;
    } catch (err) {
      if (isGracefulApiUnavailable(err, true)) return null;
      throw err;
    }
  },

  async applyBankMatch(
    bankTransactionId: string,
    payload: ApplyBankMatchRequest,
  ): Promise<BankReconciliationApplyResultDto> {
    try {
      const res = await requestBff<BankReconciliationApplyResultDto>(
        `/bff/bank-reconciliation/${bankTransactionId}/apply-match`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );
      if (!res.data) {
        throw new ApiClientError(res.message || 'Áp dụng đối soát sao kê thất bại.', 400);
      }
      return res.data;
    } catch (err) {
      normalizeMutationError(err, 'Áp dụng đối soát sao kê thất bại.');
    }
  },

  async getPnlStatement(params?: { year?: number; month?: number }): Promise<PnlStatementDto | null> {
    try {
      const qs = new URLSearchParams();
      if (params?.year) qs.set('year', String(params.year));
      if (params?.month) qs.set('month', String(params.month));
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      const res = await requestBff<PnlStatementDto>(`/bff/finance/pnl-statement${suffix}`);
      return res.data ?? null;
    } catch (err) {
      if (isGracefulApiUnavailable(err, true)) return null;
      throw err;
    }
  },

  async checkSePayOutgoingMatch(
    trackingCode: string,
    expectedAmount?: number,
  ): Promise<SePayOutgoingMatchResponseDto | null> {
    try {
      const qs = new URLSearchParams({ trackingCode });
      if (expectedAmount && expectedAmount > 0) {
        qs.set('expectedAmount', String(Math.round(expectedAmount)));
      }
      const res = await requestBff<SePayOutgoingMatchResponseDto>(
        `/bff/finance/workspace/sepay-outgoing-match?${qs.toString()}`,
      );
      return res.data ?? null;
    } catch (err) {
      if (isGracefulApiUnavailable(err, true)) return null;
      throw err;
    }
  },
};
