import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CashForecastPanel } from './CashForecastPanel';
import { bffApi } from '../lib/apiClient';
import { checkBeforeRetry } from '../lib/cashRetry';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'owner' }, hasPermission: () => true }),
}));
afterEach(() => { vi.restoreAllMocks(); });

it('shows the server threshold, opens salary details and avoids stale data across scopes', async () => {
  const forecast = vi.spyOn(bffApi, 'getForecast').mockImplementation(async input => ({
    ...input, generatedAtUtc: '2026-12-01T03:00:00Z', openingBalance: 20000000,
    manualOpening: false, firstBelow: input.threshold === 4000000 ? '2026-12-05' : null,
    conservativeBelow: '2026-12-05', notices: [], unscheduled: [],
    days: Array.from({ length: 30 }, (_, i) => ({
      date: '2026-12-'+String(i+1).padStart(2,'0'), income: i === 1 ? 8000000 : 0,
      expense: i === 4 ? 25000000 : 0, expected: i < 4 ? 20000000 : 3000000,
      conservative: i < 4 ? 20000000 : -5000000,
      items: i === 4 ? [{ id: 'p1', title: 'Lương tháng 12', kind: 'payroll' as const, amount: -25000000,
        detail: 'Đã duyệt', classId: null, dueDate: '2026-12-05' }] : [],
    })),
  }));
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><CashForecastPanel/></MemoryRouter></QueryClientProvider>);
  expect(await screen.findByText(/-5\.000\.000/)).toBeInTheDocument();
  fireEvent.click(screen.getByText('Xem lịch và đặt ngưỡng'));
  fireEvent.change(screen.getByLabelText('Ngưỡng (đ)'), { target: { value: '4000000' } });
  fireEvent.click(screen.getByText('Tính lại dự báo'));
  await screen.findByText(/Dự kiến dưới .* từ 05\/12/);
  fireEvent.click(screen.getByText('05/12'));
  expect(screen.getByText(/Lương tháng 12/)).toHaveAttribute('href', '/payroll/p1');
  forecast.mockRejectedValueOnce(new Error('offline'));
  fireEvent.change(screen.getByLabelText('Phạm vi'), { target: { value: 'fashion' } });
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Chưa cập nhật được'));
  expect(screen.queryByText(/-5\.000\.000/)).toBeNull();
});

it('requires a definitive result before a cash retry', async () => {
  vi.spyOn(bffApi, 'checkCash').mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(true);
  await expect(checkBeforeRetry('refund', 'same')).rejects.toThrow('offline');
  await expect(checkBeforeRetry('refund', 'same')).resolves.toBe('recorded');
});
