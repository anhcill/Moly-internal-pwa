import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import FinancePage from './FinancePage';
import { bffApi } from '../lib/apiClient';
import { PERMISSIONS } from '../types/api';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      companyId: 'c1',
      companyName: 'MOLY',
      username: 'director',
      email: 'director@moly.vn',
      fullName: 'Director',
      roles: ['Director'],
      permissions: [
        PERMISSIONS.FinanceReportsView,
        PERMISSIONS.FinanceTransactionsView,
        PERMISSIONS.FinanceTransactionsManage,
      ],
      accessibleBusinessUnits: [{ id: 'bu-csca', code: 'CSCA', name: 'CSCA' }],
    },
    isLoading: false,
    biometricStatus: { enrolled: false },
    refreshBiometricStatus: vi.fn(),
    login: vi.fn(),
    loginWithBiometric: vi.fn(),
    lockSession: vi.fn(),
    logout: vi.fn(),
    hasPermission: () => true,
  }),
}));

describe('FinancePage reports, ledger, and teacher payments', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('displays transparent area breakdown and pays CSCA teacher with confirmation + idempotencyKey', async () => {
    vi.spyOn(bffApi, 'getFinanceWorkspace').mockResolvedValue({
      from: '2026-11-01T00:00:00Z',
      to: '2027-02-28T00:00:00Z',
      currentCash: 45_000_000,
      studentDebt: 12_000_000,
      teacherPayable: 6_500_000,
      forecastClosingCash: 50_500_000,
      months: [
        {
          month: '2026-11-01T00:00:00Z',
          kind: 'Actual',
          openingCash: 40_000_000,
          totalInflow: 15_000_000,
          totalOutflow: 10_000_000,
          studentCollections: 15_000_000,
          teacherPayments: 6_000_000,
          plannedIncome: 0,
          plannedExpense: 0,
          closingCash: 45_000_000,
        },
      ],
      receivables: [],
      teacherCosts: [],
      plannedMovements: [],
      asOf: '2026-11-30T00:00:00Z',
      currentCashIsReconciled: true,
      warnings: [],
    });

    vi.spyOn(bffApi, 'getFinanceOverview').mockResolvedValue({
      from: '2026-11-01T00:00:00Z',
      to: '2026-11-30T23:59:59Z',
      areas: [
        {
          areaCode: 'TECHNOLOGY_EDUCATION',
          areaName: 'Công nghệ & Giáo dục',
          businessUnitCodes: ['CSCA', 'EDTECH', 'INTERVIEW'],
          totalIncome: 30_000_000,
          totalExpense: 12_000_000,
          netCashFlow: 18_000_000,
          operatingProfit: 18_000_000,
          confirmedProfit: 18_000_000,
          provisionalProfit: 0,
          hasProvisionalData: false,
          profitDataStatus: 'Confirmed',
          profitDataStatusName: 'Đã chốt',
          profitSourceName: 'Sổ thu chi',
          cashTransactionCount: 14,
          profitSnapshotCount: 4,
        },
        {
          areaCode: 'FASHION',
          areaName: 'Thời trang',
          businessUnitCodes: ['FASHION'],
          totalIncome: 10_000_000,
          totalExpense: 7_000_000,
          netCashFlow: 3_000_000,
          operatingProfit: 3_000_000,
          confirmedProfit: 3_000_000,
          provisionalProfit: 0,
          hasProvisionalData: false,
          profitDataStatus: 'Confirmed',
          profitDataStatusName: 'Đã chốt',
          profitSourceName: 'Snapshot đơn hàng',
          cashTransactionCount: 5,
          profitSnapshotCount: 2,
        },
      ],
      companyTotal: {
        areaCode: 'COMPANY_TOTAL',
        areaName: 'Tổng toàn công ty',
        businessUnitCodes: ['CSCA', 'EDTECH', 'INTERVIEW', 'FASHION'],
        totalIncome: 40_000_000,
        totalExpense: 19_000_000,
        netCashFlow: 21_000_000,
        operatingProfit: 21_000_000,
        confirmedProfit: 21_000_000,
        provisionalProfit: 0,
        hasProvisionalData: false,
        profitDataStatus: 'Confirmed',
        profitDataStatusName: 'Đã chốt',
        profitSourceName: 'Tổng hợp',
        cashTransactionCount: 19,
        profitSnapshotCount: 6,
      },
      unclassifiedCashFlow: { totalIncome: 0, totalExpense: 0, netCashFlow: 0, transactionCount: 0 },
      hasUnclassifiedTransactions: false,
      calculationNote: '',
    });

    vi.spyOn(bffApi, 'getTeacherCosts').mockResolvedValue([
      {
        employeeId: 'emp-1',
        teacherName: 'Thầy Nguyễn Văn B',
        earnedAmount: 8_000_000,
        projectedAmount: 8_000_000,
        settledAmount: 2_000_000,
        advancesIssued: 1_000_000,
        advancesReturned: 0,
        remainingAdvance: 1_000_000,
        unpaidEarned: 6_000_000,
        advances: [],
        advancesApplied: 0,
        paymentStatus: 'partial',
      },
    ]);

    const paySpy = vi.spyOn(bffApi, 'payTeacher').mockResolvedValue({
      employeeId: 'emp-1',
      teacherName: 'Thầy Nguyễn Văn B',
      earnedAmount: 8_000_000,
      projectedAmount: 8_000_000,
      settledAmount: 8_000_000,
      advancesIssued: 1_000_000,
      advancesReturned: 0,
      remainingAdvance: 0,
      unpaidEarned: 0,
      advances: [],
      advancesApplied: 1_000_000,
      paymentStatus: 'paid',
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/finance']}>
          <Routes>
            <Route path="/finance" element={<FinancePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    // 1. Report tab renders both Technology/Education and transparently labeled Fashion + Company Total (in donut + breakdown)
    await waitFor(() => {
      expect(screen.getAllByText('Công nghệ & Giáo dục').length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getAllByText('Thời trang').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Tổng toàn công ty \(gồm cả Thời trang\)/)).toBeInTheDocument();

    // 2. Switch to Giáo viên tab and pay teacher with 2-step confirmation + idempotencyKey
    fireEvent.click(screen.getByRole('tab', { name: 'Giáo viên' }));
    await waitFor(() => {
      expect(screen.getByText('Thầy Nguyễn Văn B')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Trả công' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục xác nhận' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận lưu' }));

    await waitFor(() => {
      expect(paySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          employeeId: 'emp-1',
          amount: 6_000_000,
          applyAdvanceAmount: 1_000_000,
          idempotencyKey: expect.stringMatching(/^tpay-/),
        }),
      );
    });

    // 3. Edit teacher payroll & toggle LMS visibility (v2.7.3)
    const payrollSpy = vi.spyOn(bffApi, 'updateTeacherPayrollFull').mockResolvedValue({
      teacher: {
        employeeId: 'emp-1',
        teacherName: 'Thầy Nguyễn Văn B',
        earnedAmount: 8_000_000,
        projectedAmount: 8_000_000,
        settledAmount: 2_000_000,
        advancesIssued: 1_000_000,
        advancesReturned: 0,
        remainingAdvance: 1_000_000,
        unpaidEarned: 6_000_000,
        advances: [],
        advancesApplied: 0,
        paymentStatus: 'partial',
        salaryVisibleToTeacher: false,
      },
      syncedToLms: true,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Chỉnh lương' }));
    expect(await screen.findByText(/CHỈNH LƯƠNG GIÁO VIÊN/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu bảng lương & đồng bộ LMS' }));

    await waitFor(() => {
      expect(payrollSpy).toHaveBeenCalledWith(
        'emp-1',
        expect.objectContaining({ salaryVisibleToTeacher: false }),
      );
    });
  });
});
