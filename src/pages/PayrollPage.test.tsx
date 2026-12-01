import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PayrollPage from './PayrollPage';
import { bffApi } from '../lib/apiClient';
import { PayrollStatus, PERMISSIONS, type PayslipDto } from '../types/api';

let activePermissions: string[] = [];

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      companyId: 'c1',
      companyName: 'MOLY',
      username: 'teacher1',
      email: 'teacher1@moly.edu.vn',
      fullName: 'Giáo viên A',
      roles: ['Teacher'],
      permissions: activePermissions,
      accessibleBusinessUnits: [],
    },
    hasPermission: (perm: string) => activePermissions.includes(perm),
  }),
}));

const samplePayslip: PayslipDto = {
  id: 'p1',
  payrollPeriodId: 'per1',
  payrollPeriodName: 'Bảng lương tháng 11/2026',
  employeeId: 'e1',
  employeeCode: 'MOLY-26001',
  employeeName: 'Giáo viên A',
  departmentName: 'CSCA',
  position: 'Giáo viên',
  baseSalary: 0,
  standardWorkDays: 22,
  actualWorkDays: 0,
  grossSalary: 8_500_000,
  allowances: 500_000,
  deductions: 0,
  netSalary: 9_000_000,
  status: PayrollStatus.Published,
  publishedAt: '2026-11-30T10:00:00Z',
  createdAt: '2026-11-30T09:00:00Z',
  employmentType: 1,
  employmentTypeNameVi: 'Bán thời gian',
  actualWorkHours: 24,
  actualShifts: 0,
  kpiBonus: 0,
  healthInsurance: 0,
  totalIncome: 9_000_000,
  totalDeductions: 0,
  workEarnings: 8_500_000,
};

describe('PayrollPage permission isolation and flows', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('shows only personal payslips when user has PayrollViewPersonal without PayrollViewAll', async () => {
    activePermissions = [PERMISSIONS.PayrollViewPersonal];
    const periodsSpy = vi.spyOn(bffApi, 'getPayrollPeriods');
    vi.spyOn(bffApi, 'getMyPayslips').mockResolvedValue({
      items: [samplePayslip],
      pageIndex: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/payroll']}>
          <PayrollPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Bảng lương tháng 11/2026')).toBeInTheDocument();
    expect(periodsSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Bảng lương tháng 11/2026'));
    expect(await screen.findByText('Thực nhận (Net)')).toBeInTheDocument();
  });

  it('lists all payroll periods when user has PayrollViewAll and PayrollCalculate', async () => {
    activePermissions = [
      PERMISSIONS.PayrollViewAll,
      PERMISSIONS.PayrollCalculate,
      PERMISSIONS.PayrollViewPersonal,
    ];
    vi.spyOn(bffApi, 'getPayrollPeriods').mockResolvedValue({
      items: [
        {
          id: '11111111-1111-1111-1111-111111111111',
          companyId: 'c1',
          name: 'Bảng lương tháng 12/2026',
          startDate: '2026-12-01',
          endDate: '2026-12-31',
          status: PayrollStatus.Calculated,
          totalGrossAmount: 42_000_000,
          totalNetAmount: 40_500_000,
          payslipCount: 9,
          createdAt: '2026-12-01T00:00:00Z',
        },
      ],
      pageIndex: 1,
      pageSize: 50,
      totalCount: 1,
      totalPages: 1,
    });
    vi.spyOn(bffApi, 'getMyPayslips').mockResolvedValue({
      items: [],
      pageIndex: 1,
      pageSize: 20,
      totalCount: 0,
      totalPages: 0,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/payroll']}>
          <PayrollPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Bảng lương tháng 12/2026')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+ Kỳ mới' })).toBeInTheDocument();
  });
});
