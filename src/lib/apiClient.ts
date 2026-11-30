import type {
  BiometricLoginOptionsDto,
  BiometricRegisterOptionsDto,
} from './webauthn';
import type {
  ApiResponse,
  CancelCscaLessonSessionRequest,
  CashAccountDto,
  CompanyFinancialOverviewDto,
  CourseDto,
  CreateCourseRequest,
  CreateCscaClassRequest,
  CreateCscaLessonSessionRequest,
  CreateCscaScheduleRequest,
  CreateFinanceTransactionRequest,
  CreatePlannedCashMovementRequest,
  CscaClassDetailDto,
  CscaClassDto,
  CscaLessonAttendanceDto,
  CscaLessonSessionDto,
  CscaScheduleDto,
  CscaStudentDirectoryDto,
  CscaStudentDto,
  EnrollStudentRequest,
  FinanceAuditEntryDto,
  FinanceCategoryDto,
  FinanceTransactionDto,
  FinanceWorkspaceReportDto,
  GenerateCscaLessonSessionsRequest,
  IssueTeacherAdvanceRequest,
  PaginatedResult,
  PayTeacherRequest,
  PlannedCashMovementDto,
  RecordStudentReceiptRequest,
  RecordStudentRefundRequest,
  ReturnTeacherAdvanceRequest,
  StudentReceivableDto,
  TeacherCostWorkspaceDto,
  UpdateStudentPaymentRequest,
  UpdateStudentReceivableRequest,
  UpsertCscaLessonAttendanceRequest,
  UserDto,
} from '../types/api';

export class ApiClientError extends Error {
  readonly status: number;
  readonly isNetworkError: boolean;
  readonly isTimeout: boolean;

  constructor(
    message: string,
    status: number,
    options?: { isNetworkError?: boolean; isTimeout?: boolean },
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.isNetworkError = Boolean(options?.isNetworkError);
    this.isTimeout = Boolean(options?.isTimeout);
  }
}

async function requestBff<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 20_000,
): Promise<ApiResponse<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };
    if (init.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(url, {
      ...init,
      credentials: 'same-origin',
      headers,
      signal: controller.signal,
    });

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

export interface BiometricStatusDto {
  enrolled: boolean;
  username?: string;
  fullName?: string;
  registeredAt?: string;
}

export const bffApi = {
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
    pageSize?: number;
  }): Promise<PaginatedResult<CscaClassDto>> {
    const qs = new URLSearchParams();
    if (params?.search?.trim()) qs.set('search', params.search.trim());
    if (params?.batch?.trim()) qs.set('batch', params.batch.trim());
    if (params?.status?.trim()) qs.set('status', params.status.trim());
    qs.set('pageIndex', '1');
    qs.set('pageSize', String(params?.pageSize ?? 100));
    const res = await requestBff<PaginatedResult<CscaClassDto>>(`/bff/csca/classes?${qs.toString()}`);
    return (
      res.data ?? {
        items: [],
        pageIndex: 1,
        pageSize: params?.pageSize ?? 100,
        totalCount: 0,
        totalPages: 0,
      }
    );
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
};
