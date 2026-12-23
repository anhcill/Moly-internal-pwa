import { CashForecastPanel } from '../components/CashForecastPanel';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BottomNav } from '../components/BottomNav';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import {
  ATTENDANCE_STATUS_OPTIONS,
  getAttendanceStatusMeta,
  getCurrentMonthInputValue,
  getMonthDateRange,
  getPayrollStatusMeta,
} from '../lib/payroll';
import { formatVnd, getTodayDateInputValue } from '../lib/tuition';
import { PERMISSIONS, type PayslipDto } from '../types/api';

type PayrollTab = 'periods' | 'attendance' | 'my-payslips';

export default function PayrollPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();

  const canViewAll = hasPermission(PERMISSIONS.PayrollViewAll);
  const canCalculate = hasPermission(PERMISSIONS.PayrollCalculate);
  const canViewPersonal = hasPermission(PERMISSIONS.PayrollViewPersonal);
  const canViewEmployees = hasPermission(PERMISSIONS.EmployeesView);
  const canManageEmployees = hasPermission(PERMISSIONS.EmployeesManage);

  const defaultTab: PayrollTab = canViewAll ? 'periods' : 'my-payslips';
  const [tab, setTab] = useState<PayrollTab>(defaultTab);
  const [monthFilter, setMonthFilter] = useState(() => getCurrentMonthInputValue());
  const [banner, setBanner] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);
  const [selectedPayslip, setSelectedPayslip] = useState<PayslipDto | null>(null);

  // Create Period Sheet
  const [createPeriodOpen, setCreatePeriodOpen] = useState(false);
  const currentRange = useMemo(() => getMonthDateRange(getCurrentMonthInputValue()), []);
  const [periodName, setPeriodName] = useState(() => {
    const now = new Date();
    return `Bảng lương tháng ${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
  });
  const [periodStart, setPeriodStart] = useState(currentRange.fromDate);
  const [periodEnd, setPeriodEnd] = useState(currentRange.toDate);
  const [creatingPeriod, setCreatingPeriod] = useState(false);

  // Record Attendance Sheet
  const [attOpen, setAttOpen] = useState(false);
  const [attEmployeeId, setAttEmployeeId] = useState('');
  const [attDate, setAttDate] = useState(() => getTodayDateInputValue());
  const [attStatus, setAttStatus] = useState('Present');
  const [attHours, setAttHours] = useState('8');
  const [savingAtt, setSavingAtt] = useState(false);

  const monthRange = useMemo(() => getMonthDateRange(monthFilter), [monthFilter]);

  const periodsQuery = useQuery({
    queryKey: ['payroll-periods'],
    queryFn: () => bffApi.getPayrollPeriods({ pageSize: 50 }),
    enabled: canViewAll,
    staleTime: 20_000,
  });

  const myPayslipsQuery = useQuery({
    queryKey: ['my-payslips'],
    queryFn: () => bffApi.getMyPayslips(1, 20),
    enabled: canViewPersonal,
    staleTime: 20_000,
  });

  const attendanceSummaryQuery = useQuery({
    queryKey: ['attendance-summary', monthRange.fromDate, monthRange.toDate],
    queryFn: () => bffApi.getAttendanceSummary(monthRange),
    enabled: Boolean(canViewAll && canViewEmployees && tab === 'attendance'),
    staleTime: 20_000,
  });

  const attendanceRecordsQuery = useQuery({
    queryKey: ['attendance-records', monthRange.fromDate, monthRange.toDate],
    queryFn: () => bffApi.getAttendanceRecords({ ...monthRange, pageSize: 100 }),
    enabled: Boolean(canViewAll && canViewEmployees && tab === 'attendance'),
    staleTime: 20_000,
  });

  const employeesQuery = useQuery({
    queryKey: ['employees', 'WORKING', 'ALL'],
    queryFn: () => bffApi.getEmployees({ status: 'WORKING', pageSize: 200 }),
    enabled: Boolean(canManageEmployees && attOpen),
    staleTime: 30_000,
  });

  const periods = periodsQuery.data?.items ?? [];
  const myPayslips = myPayslipsQuery.data?.items ?? [];
  const attendanceRecords = attendanceRecordsQuery.data?.items ?? [];
  const attendanceSummary = attendanceSummaryQuery.data;
  const employees = employeesQuery.data?.items ?? [];

  const handleCreatePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    if (!periodName.trim() || !periodStart || !periodEnd) {
      setBanner({ type: 'danger', text: 'Vui lòng nhập đầy đủ tên kỳ và khoảng ngày.' });
      return;
    }
    if (periodEnd < periodStart) {
      setBanner({ type: 'danger', text: 'Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.' });
      return;
    }
    setCreatingPeriod(true);
    try {
      const created = await bffApi.createPayrollPeriod({
        name: periodName.trim(),
        startDate: periodStart,
        endDate: periodEnd,
      });
      setCreatePeriodOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['payroll-periods'] });
      navigate(`/payroll/${created.id}`);
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể tạo kỳ lương mới.',
      });
    } finally {
      setCreatingPeriod(false);
    }
  };

  const handleRecordAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    const chosenEmpId = attEmployeeId || employees[0]?.id || '';
    if (!chosenEmpId) {
      setBanner({ type: 'danger', text: 'Vui lòng chọn nhân sự.' });
      return;
    }
    const parsedHours = Number(attHours || '0');
    if (!Number.isFinite(parsedHours) || parsedHours < 0 || parsedHours > 24) {
      setBanner({ type: 'danger', text: 'Số giờ làm phải từ 0 đến 24.' });
      return;
    }
    setSavingAtt(true);
    try {
      await bffApi.recordAttendance({
        employeeId: chosenEmpId,
        date: attDate,
        workHours: parsedHours,
        status: attStatus,
      });
      setAttOpen(false);
      setBanner({ type: 'success', text: 'Đã ghi nhận chấm công thành công.' });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['attendance-records'] }),
        queryClient.invalidateQueries({ queryKey: ['attendance-summary'] }),
      ]);
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể ghi nhận chấm công.',
      });
    } finally {
      setSavingAtt(false);
    }
  };

  const hasAnyPayrollPermission = canViewAll || canViewPersonal;

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar__left">
          <button
            type="button"
            className="app-topbar__back"
            onClick={() => navigate(-1)}
            aria-label="Quay lại"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M15 6l-6 6 6 6"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <div className="app-topbar__title-wrap">
            <div className="eyebrow">07 · LƯƠNG HR & CHẤM CÔNG</div>
            <h1 className="app-topbar__title">Bảng lương & chấm công</h1>
          </div>
        </div>
        {tab === 'periods' && canCalculate && (
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => setCreatePeriodOpen(true)}
          >
            + Kỳ mới
          </button>
        )}
        {tab === 'attendance' && canManageEmployees && (
          <button type="button" className="btn btn--primary btn--sm" onClick={() => setAttOpen(true)}>
            + Chấm công
          </button>
        )}
      </header>

      <main className="page-content">
        {canViewAll && tab === 'periods' && hasPermission(PERMISSIONS.FinanceReportsView) && <CashForecastPanel payroll />}
        {!hasAnyPayrollPermission ? (
          <div className="alert alert--warning">
            Tài khoản hiện tại chưa được cấp quyền xem bảng lương hoặc phiếu lương cá nhân.
          </div>
        ) : (
          <>
            {banner && (
              <div className={`alert alert--${banner.type}`} role="status">
                {banner.text}
              </div>
            )}

            {canViewAll && (
              <div className="segmented-tabs" role="tablist" aria-label="Phân mục lương và chấm công">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'periods'}
                  className={`segmented-tabs__item ${tab === 'periods' ? 'segmented-tabs__item--active' : ''}`}
                  onClick={() => setTab('periods')}
                >
                  Kỳ lương
                </button>
                {canViewEmployees && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'attendance'}
                    className={`segmented-tabs__item ${tab === 'attendance' ? 'segmented-tabs__item--active' : ''}`}
                    onClick={() => setTab('attendance')}
                  >
                    Chấm công
                  </button>
                )}
                {canViewPersonal && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'my-payslips'}
                    className={`segmented-tabs__item ${tab === 'my-payslips' ? 'segmented-tabs__item--active' : ''}`}
                    onClick={() => setTab('my-payslips')}
                  >
                    Phiếu của tôi
                  </button>
                )}
              </div>
            )}

            {/* TAB 1: PAYROLL PERIODS */}
            {tab === 'periods' && canViewAll && (
              <>
                {periodsQuery.isLoading ? (
                  <div className="card empty-state">Đang tải danh sách kỳ lương...</div>
                ) : periodsQuery.isError ? (
                  <div className="alert alert--danger">Không thể tải danh sách kỳ lương.</div>
                ) : periods.length === 0 ? (
                  <div className="card empty-state">
                    Chưa có kỳ lương nào. Chạm &quot;+ Kỳ mới&quot; để khởi tạo kỳ lương đầu tiên.
                  </div>
                ) : (
                  <div className="list-stack">
                    {periods.map((period) => {
                      const statusMeta = getPayrollStatusMeta(period.status);
                      return (
                        <button
                          key={period.id}
                          type="button"
                          className="list-card"
                          onClick={() => navigate(`/payroll/${period.id}`)}
                        >
                          <div className="header-row" style={{ width: '100%' }}>
                            <div style={{ textAlign: 'left' }}>
                              <div style={{ fontWeight: 700, fontSize: 15 }}>{period.name}</div>
                              <div className="card__hint" style={{ marginTop: 2 }}>
                                {period.startDate} → {period.endDate} · {period.payslipCount} phiếu
                              </div>
                            </div>
                            <span className={`pill pill--${statusMeta.tone}`}>
                              {statusMeta.label}
                            </span>
                          </div>
                          <div className="header-row" style={{ width: '100%', marginTop: 6 }}>
                            <span style={{ fontSize: 12.5, color: 'var(--moly-muted)' }}>
                              Gross: {formatVnd(period.totalGrossAmount)}
                            </span>
                            <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--moly-brand)' }}>
                              Thực chi: {formatVnd(period.totalNetAmount)}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* TAB 2: HR ATTENDANCE */}
            {tab === 'attendance' && canViewAll && canViewEmployees && (
              <>
                <label className="field">
                  <span className="field__label">Tháng chấm công</span>
                  <input
                    type="month"
                    className="field__input"
                    value={monthFilter}
                    onChange={(e) => setMonthFilter(e.target.value)}
                  />
                </label>

                {attendanceSummary && (
                  <section className="metric-grid" aria-label="Thống kê chấm công tháng">
                    <div className="metric-card">
                      <span className="metric-card__label">Có mặt</span>
                      <span className="metric-card__value" style={{ color: 'var(--moly-success)' }}>
                        {attendanceSummary.presentCount}
                      </span>
                    </div>
                    <div className="metric-card">
                      <span className="metric-card__label">Đi muộn</span>
                      <span className="metric-card__value" style={{ color: 'var(--moly-warning)' }}>
                        {attendanceSummary.lateCount}
                      </span>
                    </div>
                    <div className="metric-card">
                      <span className="metric-card__label">Vắng / Phép</span>
                      <span className="metric-card__value">
                        {attendanceSummary.absentCount} / {attendanceSummary.leaveCount}
                      </span>
                    </div>
                    <div className="metric-card">
                      <span className="metric-card__label">Tổng giờ công</span>
                      <span className="metric-card__value" style={{ color: 'var(--moly-brand)' }}>
                        {attendanceSummary.totalWorkHours}h
                      </span>
                    </div>
                  </section>
                )}

                {attendanceRecordsQuery.isLoading ? (
                  <div className="card empty-state">Đang tải dữ liệu chấm công...</div>
                ) : attendanceRecords.length === 0 ? (
                  <div className="card empty-state">
                    Chưa có bản ghi chấm công nào trong tháng {monthFilter}.
                  </div>
                ) : (
                  <div className="list-stack">
                    {attendanceRecords.map((rec) => {
                      const meta = getAttendanceStatusMeta(rec.status);
                      return (
                        <div key={rec.id} className="card" style={{ padding: '12px 14px', gap: 4 }}>
                          <div className="header-row">
                            <div>
                              <div style={{ fontWeight: 700, fontSize: 14 }}>{rec.employeeName}</div>
                              <div className="card__hint" style={{ marginTop: 1 }}>
                                {rec.employeeCode} · {rec.date}
                                {rec.departmentName ? ` · ${rec.departmentName}` : ''}
                              </div>
                            </div>
                            <span className={`pill pill--${meta.tone}`}>{meta.label}</span>
                          </div>
                          <div className="header-row" style={{ fontSize: 12.5, color: 'var(--moly-muted)' }}>
                            <span>
                              {rec.checkInTime ? `Vào ${rec.checkInTime.slice(0, 5)}` : 'Chấm công thủ công'}
                              {rec.checkOutTime ? ` · Ra ${rec.checkOutTime.slice(0, 5)}` : ''}
                            </span>
                            <strong style={{ color: 'var(--moly-ink)' }}>{rec.workHours} giờ</strong>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* TAB 3: MY PERSONAL PAYSLIPS */}
            {tab === 'my-payslips' && canViewPersonal && (
              <>
                {myPayslipsQuery.isLoading ? (
                  <div className="card empty-state">Đang tải phiếu lương cá nhân...</div>
                ) : myPayslipsQuery.isError ? (
                  <div className="alert alert--danger">Không thể tải phiếu lương cá nhân.</div>
                ) : myPayslips.length === 0 ? (
                  <div className="card empty-state">
                    Chưa có phiếu lương nào được phát hành cho tài khoản của bạn.
                  </div>
                ) : (
                  <div className="list-stack">
                    {myPayslips.map((slip) => {
                      const statusMeta = getPayrollStatusMeta(slip.status);
                      return (
                        <button
                          key={slip.id}
                          type="button"
                          className="list-card"
                          onClick={() => setSelectedPayslip(slip)}
                        >
                          <div className="header-row" style={{ width: '100%' }}>
                            <div style={{ textAlign: 'left' }}>
                              <div style={{ fontWeight: 700, fontSize: 15 }}>
                                {slip.payrollPeriodName}
                              </div>
                              <div className="card__hint" style={{ marginTop: 2 }}>
                                {slip.employeeCode} · {slip.employmentTypeNameVi}
                              </div>
                            </div>
                            <span className={`pill pill--${statusMeta.tone}`}>
                              {statusMeta.label}
                            </span>
                          </div>
                          <div className="header-row" style={{ width: '100%', marginTop: 6 }}>
                            <span style={{ fontSize: 12.5, color: 'var(--moly-muted)' }}>
                              Thu nhập: {formatVnd(slip.totalIncome || slip.grossSalary)}
                            </span>
                            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--moly-success)' }}>
                              Thực nhận: {formatVnd(slip.netSalary)}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </main>

      {/* Create Payroll Period Sheet */}
      {createPeriodOpen && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Tạo kỳ lương mới">
          <div className="sheet">
            <div className="sheet__handle" />
            <div className="header-row">
              <h2 className="sheet__title" style={{ margin: 0 }}>
                Tạo kỳ lương mới
              </h2>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setCreatePeriodOpen(false)}
              >
                Đóng
              </button>
            </div>
            <form
              onSubmit={handleCreatePeriod}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <label className="field">
                <span className="field__label">Tên kỳ lương *</span>
                <input
                  className="field__input"
                  required
                  value={periodName}
                  onChange={(e) => setPeriodName(e.target.value)}
                  placeholder="VD: Bảng lương tháng 12/2026"
                />
              </label>
              <div className="field-row">
                <label className="field">
                  <span className="field__label">Từ ngày *</span>
                  <input
                    type="date"
                    className="field__input"
                    required
                    value={periodStart}
                    onChange={(e) => setPeriodStart(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field__label">Đến ngày *</span>
                  <input
                    type="date"
                    className="field__input"
                    required
                    value={periodEnd}
                    onChange={(e) => setPeriodEnd(e.target.value)}
                  />
                </label>
              </div>
              <button
                type="submit"
                className="btn btn--primary btn--full"
                disabled={creatingPeriod}
              >
                {creatingPeriod ? 'Đang tạo...' : 'Tạo kỳ lương nháp'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Record Attendance Sheet */}
      {attOpen && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Ghi nhận chấm công">
          <div className="sheet">
            <div className="sheet__handle" />
            <div className="header-row">
              <h2 className="sheet__title" style={{ margin: 0 }}>
                Ghi nhận chấm công HR
              </h2>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setAttOpen(false)}
              >
                Đóng
              </button>
            </div>
            <form
              onSubmit={handleRecordAttendance}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <label className="field">
                <span className="field__label">Nhân sự *</span>
                <select
                  className="field__input"
                  value={attEmployeeId || employees[0]?.id || ''}
                  onChange={(e) => setAttEmployeeId(e.target.value)}
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} ({emp.employeeCode})
                    </option>
                  ))}
                </select>
              </label>
              <div className="field-row">
                <label className="field">
                  <span className="field__label">Ngày *</span>
                  <input
                    type="date"
                    className="field__input"
                    required
                    value={attDate}
                    onChange={(e) => setAttDate(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field__label">Số giờ công</span>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    step={0.5}
                    className="field__input"
                    value={attHours}
                    onChange={(e) => setAttHours(e.target.value)}
                  />
                </label>
              </div>
              <label className="field">
                <span className="field__label">Trạng thái</span>
                <select
                  className="field__input"
                  value={attStatus}
                  onChange={(e) => setAttStatus(e.target.value)}
                >
                  {ATTENDANCE_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" className="btn btn--primary btn--full" disabled={savingAtt}>
                {savingAtt ? 'Đang lưu...' : 'Lưu chấm công'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Personal Payslip Detail Sheet */}
      {selectedPayslip && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Chi tiết phiếu lương">
          <div className="sheet">
            <div className="sheet__handle" />
            <div className="header-row">
              <div>
                <div className="eyebrow">{selectedPayslip.payrollPeriodName}</div>
                <h2 className="sheet__title" style={{ margin: '2px 0 0' }}>
                  {selectedPayslip.employeeName}
                </h2>
              </div>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setSelectedPayslip(null)}
              >
                Đóng
              </button>
            </div>
            <div className="card" style={{ padding: 14, gap: 8 }}>
              <div className="kv-row">
                <span className="kv-row__label">Lương cơ bản</span>
                <span className="kv-row__value">{formatVnd(selectedPayslip.baseSalary)}</span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Ngày công / Giờ công</span>
                <span className="kv-row__value">
                  {selectedPayslip.actualWorkDays}/{selectedPayslip.standardWorkDays} ngày ·{' '}
                  {selectedPayslip.actualWorkHours}h
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Thu nhập đầu việc / giảng dạy</span>
                <span className="kv-row__value">{formatVnd(selectedPayslip.workEarnings)}</span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Phụ cấp & thưởng KPI</span>
                <span className="kv-row__value">
                  {formatVnd(selectedPayslip.allowances + selectedPayslip.kpiBonus)}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Khấu trừ & bảo hiểm</span>
                <span className="kv-row__value" style={{ color: 'var(--moly-danger)' }}>
                  -{formatVnd(selectedPayslip.totalDeductions || selectedPayslip.deductions)}
                </span>
              </div>
              <div className="kv-row" style={{ borderTop: '1px solid var(--moly-border)', paddingTop: 8 }}>
                <span className="kv-row__label" style={{ fontWeight: 700, color: 'var(--moly-ink)' }}>
                  Thực nhận (Net)
                </span>
                <span className="kv-row__value" style={{ fontSize: 16, color: 'var(--moly-success)' }}>
                  {formatVnd(selectedPayslip.netSalary)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      <BottomNav />
    </>
  );
}
