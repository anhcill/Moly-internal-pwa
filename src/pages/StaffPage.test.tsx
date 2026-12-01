import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import StaffPage from './StaffPage';
import { bffApi } from '../lib/apiClient';
import { PERMISSIONS, type EmployeeDto } from '../types/api';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      companyId: 'c1',
      companyName: 'MOLY',
      username: 'admin',
      email: 'admin@moly.edu.vn',
      fullName: 'Quản trị viên',
      roles: ['Admin'],
      permissions: [
        PERMISSIONS.EmployeesView,
        PERMISSIONS.EmployeesManage,
        PERMISSIONS.CscaClassesView,
        PERMISSIONS.EdTechCustomersView,
      ],
      accessibleBusinessUnits: [],
    },
    hasPermission: () => true,
  }),
}));

const sampleTeacher: EmployeeDto = {
  id: '11111111-1111-1111-1111-111111111111',
  companyId: 'c1',
  employeeCode: 'MOLY-26001',
  fullName: 'Cô Lan CSCA',
  email: 'lan@moly.edu.vn',
  phone: '0901234567',
  position: 'Giáo viên Toán',
  departmentName: 'CSCA',
  baseSalary: 0,
  status: 'Active',
  createdAt: '2026-11-01T00:00:00Z',
  employmentType: 1,
  employmentTypeNameVi: 'Bán thời gian',
  partTimeCalculationMethod: 0,
  partTimeCalculationMethodNameVi: 'Theo giờ',
  partTimeUnitRate: 300000,
};

describe('StaffPage directory and create teacher flow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('lists staff and creates a part-time teacher with hourly rate', async () => {
    vi.spyOn(bffApi, 'getEmployees').mockResolvedValue({
      items: [sampleTeacher],
      pageIndex: 1,
      pageSize: 200,
      totalCount: 1,
      totalPages: 1,
    });
    vi.spyOn(bffApi, 'getDepartments').mockResolvedValue([
      { id: '22222222-2222-2222-2222-222222222222', companyId: 'c1', name: 'CSCA' },
    ]);
    vi.spyOn(bffApi, 'getNextEmployeeCode').mockResolvedValue('MOLY-26002');
    const createSpy = vi.spyOn(bffApi, 'createEmployee').mockResolvedValue({
      ...sampleTeacher,
      id: '33333333-3333-3333-3333-333333333333',
      employeeCode: 'MOLY-26002',
      fullName: 'Thầy Minh Lý',
      email: 'minh@moly.edu.vn',
      partTimeUnitRate: 350000,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/staff']}>
          <StaffPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Cô Lan CSCA')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '+ Thêm NV' }));
    expect(await screen.findByText('Thêm nhân sự / giáo viên')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Nhập họ tên nhân sự / giáo viên'), {
      target: { value: 'Thầy Minh Lý' },
    });
    fireEvent.change(screen.getByPlaceholderText('Nhập email công việc'), {
      target: { value: 'minh@moly.edu.vn' },
    });
    fireEvent.change(screen.getByPlaceholderText('VD: 250000'), {
      target: { value: '350000' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Tạo hồ sơ nhân sự' }));

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        fullName: 'Thầy Minh Lý',
        email: 'minh@moly.edu.vn',
        employmentType: 1,
        partTimeCalculationMethod: 0,
        partTimeUnitRate: 350000,
      }),
    );
  });
});
