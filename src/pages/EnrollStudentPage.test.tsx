import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EnrollStudentPage } from './EnrollStudentPage';
import { bffApi } from '../lib/apiClient';
import { PaymentStatus, PERMISSIONS } from '../types/api';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      companyId: 'c1',
      companyName: 'MOLY',
      username: 'staff',
      email: 'staff@moly.vn',
      fullName: 'Staff Test',
      roles: ['CustomerService'],
      permissions: [
        PERMISSIONS.EdTechCustomersView,
        PERMISSIONS.CscaClassesView,
        PERMISSIONS.CscaStudentsManage,
        PERMISSIONS.CscaClassesManage,
        PERMISSIONS.CoursesManage,
      ],
      accessibleBusinessUnits: [],
    },
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: () => true,
  }),
}));

describe('EnrollStudentPage streamlined flow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('fills student form, applies discount + 50% preset, confirms sheet, and submits exact backend DTO', async () => {
    vi.spyOn(bffApi, 'getClasses').mockResolvedValue({
      items: [
        {
          id: '11111111-1111-1111-1111-111111111111',
          courseId: '22222222-2222-2222-2222-222222222222',
          courseTitle: 'CSCA Foundation',
          code: 'CSCA-LIVE-1226',
          name: 'CSCA LIVE T12/2026',
          batch: 'T12/2026',
          schedule: 'T3, T5, T7',
          tuitionFee: 3_200_000,
          isTrial: false,
          classType: 'LIVE',
          status: 'Active',
          studentCount: 10,
          staffCount: 1,
          expectedRevenue: 32_000_000,
          totalDiscountAmount: 0,
          totalRevenue: 20_000_000,
          debtAmount: 12_000_000,
          createdAt: '2026-11-01T00:00:00Z',
        },
      ],
      pageIndex: 1,
      pageSize: 100,
      totalCount: 1,
      totalPages: 1,
    });
    vi.spyOn(bffApi, 'getCourses').mockResolvedValue({
      items: [],
      pageIndex: 1,
      pageSize: 100,
      totalCount: 0,
      totalPages: 0,
    });
    vi.spyOn(bffApi, 'getStudents').mockResolvedValue([]);

    const enrollSpy = vi.spyOn(bffApi, 'enrollStudent').mockResolvedValue({
      id: 'st-created',
      classId: '11111111-1111-1111-1111-111111111111',
      studentCode: 'CSCA-042',
      studentName: 'Nguyễn Minh Anh',
      age: 18,
      hometown: 'Hà Nội',
      email: 'minhanh@example.com',
      phoneNumber: '0912345678',
      discountAmount: 200_000,
      discountNote: 'Học 2 khóa',
      payableAmount: 3_000_000,
      paidAmount: 1_500_000,
      debtAmount: 1_500_000,
      paymentStatus: PaymentStatus.Partial,
      debtDueDate: null,
      joinedAt: '2026-11-30T00:00:00Z',
      notes: null,
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/students/new']}>
          <Routes>
            <Route path="/students/new" element={<EnrollStudentPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/CSCA-LIVE-1226/)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Họ và tên/i), { target: { value: 'Nguyễn Minh Anh' } });
    fireEvent.change(screen.getByLabelText(/Số điện thoại/i), { target: { value: '0912345678' } });
    fireEvent.change(screen.getByLabelText(/^Tuổi$/i), { target: { value: '18' } });
    fireEvent.change(screen.getByLabelText(/^Email$/i), { target: { value: 'minhanh@example.com' } });
    fireEvent.change(screen.getByLabelText(/Quê quán/i), { target: { value: 'Hà Nội' } });

    const discountInput = screen.getByLabelText(/Giảm giá \(VNĐ\)/i);
    fireEvent.change(discountInput, { target: { value: '200000' } });

    fireEvent.change(screen.getByLabelText(/Lý do giảm giá/i), { target: { value: 'Học 2 khóa' } });

    // Click quick preset 50% -> 1.500.000 of 3.000.000 payable
    fireEvent.click(screen.getByRole('button', { name: 'Đóng 50%' }));

    expect(screen.getByText(/Phải thu 3\.000\.000 ₫/)).toBeInTheDocument();
    expect(screen.getByText(/Còn nợ: 1\.500\.000 ₫/)).toBeInTheDocument();

    // Open confirm bottom sheet
    fireEvent.click(screen.getByRole('button', { name: 'Xem & lưu' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Xác nhận ghi danh')).toBeInTheDocument();

    // Confirm save
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận lưu' }));

    await waitFor(() => {
      expect(enrollSpy).toHaveBeenCalledWith('11111111-1111-1111-1111-111111111111', {
        studentCode: null,
        studentName: 'Nguyễn Minh Anh',
        email: 'minhanh@example.com',
        phoneNumber: '0912345678',
        age: 18,
        hometown: 'Hà Nội',
        discountAmount: 200_000,
        discountNote: 'Học 2 khóa',
        paidAmount: 1_500_000,
        paymentStatus: PaymentStatus.Partial,
        debtDueDate: null,
        notes: null,
      });
    });

    expect(await screen.findByText('Ghi danh thành công')).toBeInTheDocument();
    expect(screen.getByText(/CSCA-042/)).toBeInTheDocument();
  });

  it('re-enrolls an existing student into a second class while preserving StudentCode and skipping already-enrolled class', async () => {
    const class1Id = '11111111-1111-1111-1111-111111111111';
    const class2Id = '22222222-2222-2222-2222-222222222222';
    const baseCls = {
      courseId: '33333333-3333-3333-3333-333333333333',
      courseTitle: 'CSCA',
      batch: 'Đợt 1',
      schedule: '',
      tuitionFee: 3_000_000,
      isTrial: false,
      classType: 'LIVE',
      status: 'Active',
      studentCount: 5,
      staffCount: 1,
      expectedRevenue: 15_000_000,
      totalDiscountAmount: 0,
      totalRevenue: 15_000_000,
      debtAmount: 0,
    };

    vi.spyOn(bffApi, 'getClasses').mockResolvedValue({
      items: [
        { ...baseCls, id: class1Id, code: 'CSCA-LIVE-01', name: 'Toán LIVE', createdAt: '2026-11-28T00:00:00Z' },
        { ...baseCls, id: class2Id, code: 'CSCA-REC-02', name: 'Record Lý', classType: 'RECORDING', tuitionFee: 888_000, createdAt: '2026-11-20T00:00:00Z' },
      ],
      pageIndex: 1,
      pageSize: 100,
      totalCount: 2,
      totalPages: 1,
    });
    vi.spyOn(bffApi, 'getCourses').mockResolvedValue({
      items: [],
      pageIndex: 1,
      pageSize: 100,
      totalCount: 0,
      totalPages: 0,
    });
    vi.spyOn(bffApi, 'getStudents').mockResolvedValue([
      {
        id: 'st-existing',
        classId: class1Id,
        studentCode: 'CSCA-042',
        studentName: 'Trần Gia Hân',
        age: 18,
        hometown: 'Đà Nẵng',
        email: 'giahan@example.com',
        phoneNumber: '0988777666',
        courseTitle: 'CSCA',
        classCode: 'CSCA-LIVE-01',
        className: 'Toán LIVE',
        tuitionFee: 3_000_000,
        isTrial: false,
        discountAmount: 0,
        discountNote: null,
        payableAmount: 3_000_000,
        paidAmount: 3_000_000,
        debtAmount: 0,
        debtDueDate: null,
        paymentStatus: PaymentStatus.Paid,
        joinedAt: '2026-11-10T00:00:00Z',
        notes: null,
      },
    ]);

    const enrollSpy = vi.spyOn(bffApi, 'enrollStudent').mockResolvedValue({
      id: 'st-second-class',
      classId: class2Id,
      studentCode: 'CSCA-042',
      studentName: 'Trần Gia Hân',
      age: 18,
      hometown: 'Đà Nẵng',
      email: 'giahan@example.com',
      phoneNumber: '0988777666',
      discountAmount: 0,
      discountNote: null,
      payableAmount: 888_000,
      paidAmount: 888_000,
      debtAmount: 0,
      paymentStatus: PaymentStatus.Paid,
      debtDueDate: null,
      joinedAt: '2026-11-30T00:00:00Z',
      notes: null,
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/students/new']}>
          <Routes>
            <Route path="/students/new" element={<EnrollStudentPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/CSCA-LIVE-01/)).toBeInTheDocument();
    });

    // Open "Chọn học viên cũ" sheet and select Trần Gia Hân (already in class1Id)
    fireEvent.click(screen.getByRole('button', { name: 'Chọn học viên cũ' }));
    fireEvent.click(await screen.findByText('Trần Gia Hân'));

    // Auto-switched to class2Id (CSCA-REC-02) and preserved CSCA-042
    await waitFor(() => {
      expect(screen.getByText(/CSCA-REC-02/)).toBeInTheDocument();
    });
    expect(screen.getByText(/Đang dùng hồ sơ cũ \(CSCA-042\)/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Đóng 100%' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xem & lưu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận lưu' }));

    await waitFor(() => {
      expect(enrollSpy).toHaveBeenCalledWith(
        class2Id,
        expect.objectContaining({
          studentCode: 'CSCA-042',
          studentName: 'Trần Gia Hân',
          paidAmount: 888_000,
          paymentStatus: PaymentStatus.Paid,
        }),
      );
    });
  });
});
