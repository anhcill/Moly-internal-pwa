import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SessionAttendancePage } from './SessionAttendancePage';
import { bffApi } from '../lib/apiClient';
import { PERMISSIONS } from '../types/api';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      companyId: 'c1',
      companyName: 'MOLY',
      username: 'teacher',
      email: 'teacher@moly.vn',
      fullName: 'GV Test',
      roles: ['Teacher'],
      permissions: [PERMISSIONS.CscaClassesView, PERMISSIONS.CscaStudentsManage],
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

describe('SessionAttendancePage mobile 1-tap attendance', () => {
  const classId = '11111111-1111-1111-1111-111111111111';
  const sessionId = '22222222-2222-2222-2222-222222222222';

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('marks individual attendance status and updates counters immediately', async () => {
    vi.spyOn(bffApi, 'getLessonAttendance').mockResolvedValue([
      {
        id: null,
        lessonSessionId: sessionId,
        studentId: 'st-1',
        studentCode: 'CSCA-001',
        studentName: 'Nguyễn Minh An',
        status: 'Unmarked',
      },
      {
        id: 'att-2',
        lessonSessionId: sessionId,
        studentId: 'st-2',
        studentCode: 'CSCA-002',
        studentName: 'Trần Hải Nam',
        status: 'Present',
      },
    ]);

    const upsertSpy = vi.spyOn(bffApi, 'upsertLessonAttendance').mockResolvedValue({
      id: 'att-1',
      lessonSessionId: sessionId,
      studentId: 'st-1',
      studentCode: 'CSCA-001',
      studentName: 'Nguyễn Minh An',
      status: 'Late',
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/classes/${classId}/sessions/${sessionId}/attendance`]}>
          <Routes>
            <Route
              path="/classes/:classId/sessions/:sessionId/attendance"
              element={<SessionAttendancePage />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Nguyễn Minh An')).toBeInTheDocument();
    });
    expect(screen.getByText('Có mặt: 1')).toBeInTheDocument();
    expect(screen.getByText('Chưa chấm: 1')).toBeInTheDocument();

    // Mark first student as Late (Muộn)
    const lateButtons = screen.getAllByRole('radio', { name: 'Muộn' });
    fireEvent.click(lateButtons[0]!);

    await waitFor(() => {
      expect(upsertSpy).toHaveBeenCalledWith(
        classId,
        sessionId,
        expect.objectContaining({
          studentId: 'st-1',
          status: 'Late',
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByText('Muộn: 1')).toBeInTheDocument();
    });
  });
});
