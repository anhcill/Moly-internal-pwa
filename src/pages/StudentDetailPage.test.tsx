import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StudentDetailPage } from './StudentDetailPage';
import { bffApi } from '../lib/apiClient';
import { PaymentStatus, PERMISSIONS } from '../types/api';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      companyId: 'c1',
      companyName: 'MOLY',
      username: 'admin',
      email: 'admin@moly.vn',
      fullName: 'Admin',
      roles: ['Director'],
      permissions: [
        PERMISSIONS.EdTechCustomersView,
        PERMISSIONS.CscaStudentsManage,
        PERMISSIONS.FinanceReportsView,
        PERMISSIONS.FinanceTransactionsManage,
      ],
      accessibleBusinessUnits: [],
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

describe('StudentDetailPage financial operations', () => {
  const classId = '11111111-1111-1111-1111-111111111111';
  const studentId = '22222222-2222-2222-2222-222222222222';
  const receivableId = '33333333-3333-3333-3333-333333333333';

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('records receipt with stable idempotencyKey and blocks cancel when netPaid > 0', async () => {
    vi.spyOn(bffApi, 'getStudents').mockResolvedValue([
      {
        id: studentId,
        classId,
        studentCode: 'CSCA-042',
        studentName: 'Lê Minh Khôi',
        age: 19,
        hometown: 'Hải Phòng',
        email: 'khoi@example.com',
        phoneNumber: '0901234567',
        courseTitle: 'CSCA Foundation',
        classCode: 'CSCA-2026-06',
        className: 'Toán tháng 01/2027',
        tuitionFee: 3_000_000,
        isTrial: false,
        discountAmount: 0,
        discountNote: null,
        payableAmount: 3_000_000,
        paidAmount: 1_000_000,
        debtAmount: 2_000_000,
        debtDueDate: '2026-12-30T00:00:00Z',
        paymentStatus: PaymentStatus.Partial,
        joinedAt: '2026-11-15T00:00:00Z',
        notes: null,
      },
    ]);

    vi.spyOn(bffApi, 'getReceivables').mockResolvedValue([
      {
        id: receivableId,
        studentId,
        classId,
        studentName: 'Lê Minh Khôi',
        className: 'Toán tháng 01/2027',
        payableAmount: 3_000_000,
        paidAmount: 1_000_000, // already net after 500k refund
        refundedAmount: 500_000,
        outstandingAmount: 2_000_000,
        dueDate: '2026-12-30T00:00:00Z',
        status: 'Open',
        statusLabel: 'Chưa thu đủ',
      },
    ]);

    const checked = vi.spyOn(bffApi, 'checkCash').mockResolvedValue(false);
    const receiptSpy = vi.spyOn(bffApi, 'recordReceipt').mockRejectedValueOnce(new Error('timeout')).mockResolvedValue({
      id: receivableId,
      studentId,
      classId,
      studentName: 'Lê Minh Khôi',
      className: 'Toán tháng 01/2027',
      payableAmount: 3_000_000,
      paidAmount: 3_000_000,
      refundedAmount: 500_000,
      outstandingAmount: 0,
      dueDate: '2026-12-30T00:00:00Z',
      status: 'Paid',
      statusLabel: 'Đã thu đủ',
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/students/${classId}/${studentId}`]}>
          <Routes>
            <Route path="/students/:classId/:studentId" element={<StudentDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Lê Minh Khôi')).toBeInTheDocument();
    });

    // 1. Cancel must be blocked while netPaid > 0 and offer jump to Refund
    fireEvent.click(screen.getByRole('button', { name: 'Hủy công nợ' }));
    expect(
      screen.getByText(/Không thể hủy công nợ khi còn tiền đã thu/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Chuyển sang Hoàn tiền' }));
    // Refund sheet shows full netPaid 1.000.000 (NOT double-subtracted 500.000)
    expect(screen.getByText('Thu ròng có thể hoàn tối đa')).toBeInTheDocument();
    expect(screen.getByDisplayValue('1.000.000')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));

    // 2. Record additional receipt with 2-step confirmation and stable idempotencyKey
    fireEvent.click(screen.getByRole('button', { name: 'Thu thêm' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục xác nhận' }));
    expect(screen.getByText('Phiếu thu bổ sung')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận thu tiền' }));

    await waitFor(() => {
      expect(receiptSpy).toHaveBeenCalledWith(
        receivableId,
        expect.objectContaining({
          amount: 2_000_000,
          idempotencyKey: expect.stringMatching(/^rcpt-/),
        }),
      );
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Kiểm tra phiếu' }));
    await screen.findByText(/Chưa tìm thấy phiếu/);
    expect(checked).toHaveBeenCalledWith('receipt', receiptSpy.mock.calls[0]![1].idempotencyKey);
    expect(receiptSpy).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận thu tiền' }));
    expect(receiptSpy.mock.calls[1]![1]).toEqual(receiptSpy.mock.calls[0]![1]);
    expect(await screen.findByText(/Đã ghi nhận phiếu thu 2\.000\.000 ₫/)).toBeInTheDocument();
  });
});
