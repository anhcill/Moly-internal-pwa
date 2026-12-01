import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SystemSyncPage from './SystemSyncPage';
import { bffApi } from '../lib/apiClient';
import { PERMISSIONS } from '../types/api';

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
        PERMISSIONS.SystemSyncView,
        PERMISSIONS.SystemSyncTrigger,
        PERMISSIONS.DeadLettersManage,
      ],
      accessibleBusinessUnits: [],
    },
    hasPermission: () => true,
  }),
}));

describe('SystemSyncPage LMS overview and outbox retry', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('displays LMS health overview and retries a failed outbox item', async () => {
    vi.spyOn(bffApi, 'getLmsOverview').mockResolvedValue({
      totalCourses: 7,
      mappedCourses: 5,
      readyCourseMappings: 5,
      activeAccounts: 48,
      pendingAccounts: 1,
      activeGrants: 52,
      pendingOutbox: 2,
      failedOutbox: 1,
      deadLetterOutbox: 0,
    });
    vi.spyOn(bffApi, 'getLmsCourseMappings').mockResolvedValue({
      items: [
        {
          courseId: '11111111-1111-1111-1111-111111111111',
          courseSourceId: 'c1',
          courseTitle: 'Khóa học CSCA Toán',
          classSummary: '3 lớp',
          classCount: 3,
          lmsCourseSlug: 'csca-toan',
          status: 'Ready',
        },
      ],
      pageIndex: 1,
      pageSize: 50,
      totalCount: 1,
      totalPages: 1,
    });
    vi.spyOn(bffApi, 'getLmsOutbox').mockResolvedValue({
      items: [
        {
          id: '22222222-2222-2222-2222-222222222222',
          eventType: 'student.enrolled',
          aggregateType: 'CscaClassStudent',
          aggregateId: 's1',
          status: 'Failed',
          attemptCount: 3,
          createdAt: '2026-12-01T10:00:00Z',
          lastError: 'Timeout contacting LMS',
        },
      ],
      pageIndex: 1,
      pageSize: 50,
      totalCount: 1,
      totalPages: 1,
    });
    const retrySpy = vi.spyOn(bffApi, 'retryLmsOutbox').mockResolvedValue({
      id: '22222222-2222-2222-2222-222222222222',
      eventType: 'student.enrolled',
      aggregateType: 'CscaClassStudent',
      aggregateId: 's1',
      status: 'Pending',
      attemptCount: 0,
      createdAt: '2026-12-01T10:00:00Z',
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/system-sync']}>
          <SystemSyncPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Khóa học CSCA Toán')).toBeInTheDocument();
    expect(screen.getByText('5/7')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Outbox' }));
    expect(await screen.findByText('student.enrolled')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() =>
      expect(retrySpy).toHaveBeenCalledWith('22222222-2222-2222-2222-222222222222'),
    );
  });
});
