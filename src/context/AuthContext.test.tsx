import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';
import { ApiClientError, bffApi } from '../lib/apiClient';

function ProbeConsumer() {
  const { user, isLoading, serverStatusError, isMaintenance, retrySessionCheck } = useAuth();
  if (isLoading) return <div>loading</div>;
  if (user) return <div>signed-in:{user.username}</div>;
  if (serverStatusError) {
    return (
      <div>
        <div data-testid="status-mode">{isMaintenance ? 'maintenance' : 'waking'}</div>
        <div data-testid="status-error">{serverStatusError}</div>
        <button type="button" onClick={() => void retrySessionCheck()}>
          retry
        </button>
      </div>
    );
  }
  return <div>unauthenticated</div>;
}

describe('AuthProvider transient 503 and maintenance recovery', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('preserves transient 503 wake error instead of treating user as logged out, then recovers on retry', async () => {
    vi.spyOn(bffApi, 'getBiometricStatus').mockResolvedValue({ enrolled: false });
    const getMeSpy = vi
      .spyOn(bffApi, 'getMe')
      .mockRejectedValueOnce(new ApiClientError('Máy chủ đang khởi động lại.', 503))
      .mockResolvedValueOnce({
        id: 'u1',
        companyId: 'c1',
        companyName: 'MOLY',
        username: 'admin',
        fullName: 'Admin',
        email: 'admin@moly.vn',
        roles: ['SuperAdmin'],
        permissions: [],
        accessibleBusinessUnits: [],
      });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <ProbeConsumer />
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByTestId('status-mode')).toHaveTextContent('waking');
    expect(screen.getByTestId('status-error')).toHaveTextContent('Máy chủ đang khởi động lại.');

    fireEvent.click(screen.getByRole('button', { name: 'retry' }));
    expect(await screen.findByText('signed-in:admin')).toBeInTheDocument();
    expect(getMeSpy).toHaveBeenCalledTimes(2);
  });

  it('flags maintenance mode distinctly and falls through to unauthenticated on 401', async () => {
    vi.spyOn(bffApi, 'getBiometricStatus').mockResolvedValue({ enrolled: false });
    vi.spyOn(bffApi, 'getMe')
      .mockRejectedValueOnce(new ApiClientError('Hệ thống đang bảo trì.', 503, { isMaintenance: true }))
      .mockRejectedValueOnce(new ApiClientError('Phiên đăng nhập đã hết hạn.', 401));

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <ProbeConsumer />
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByTestId('status-mode')).toHaveTextContent('maintenance');
    fireEvent.click(screen.getByRole('button', { name: 'retry' }));
    await waitFor(() => {
      expect(screen.getByText('unauthenticated')).toBeInTheDocument();
    });
  });
});
