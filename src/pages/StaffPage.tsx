import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BottomNav } from '../components/BottomNav';
import { EmployeeFormSheet } from '../components/EmployeeFormSheet';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import { getCompensationSummary, getEmployeeStatusMeta } from '../lib/staff';
import { formatVnd } from '../lib/tuition';
import { PERMISSIONS, type EmployeeDto } from '../types/api';

type StatusTab = 'WORKING' | 'ALL' | 'RESIGNED';
type SegmentFilter = 'ALL' | 'TECH_EDUCATION';

export default function StaffPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();

  const canView = hasPermission(PERMISSIONS.EmployeesView);
  const canManage = hasPermission(PERMISSIONS.EmployeesManage);

  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState<StatusTab>('WORKING');
  const [segment, setSegment] = useState<SegmentFilter>('ALL');

  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeDto | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<EmployeeDto | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);

  const employeesQuery = useQuery({
    queryKey: ['employees', statusTab, segment],
    queryFn: () =>
      bffApi.getEmployees({
        status: statusTab === 'ALL' ? undefined : statusTab,
        segment: segment === 'ALL' ? undefined : segment,
        pageSize: 200,
      }),
    enabled: canView,
    staleTime: 20_000,
  });

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: () => bffApi.getDepartments(),
    enabled: canView,
    staleTime: 60_000,
  });

  const detailQuery = useQuery({
    queryKey: ['employee-detail', selectedEmployee?.id],
    queryFn: () => bffApi.getEmployeeById(selectedEmployee!.id),
    enabled: Boolean(selectedEmployee),
    staleTime: 15_000,
  });

  const paymentDetailsQuery = useQuery({
    queryKey: ['employee-payment-details', selectedEmployee?.id],
    queryFn: () => bffApi.getEmployeePaymentDetails(selectedEmployee!.id),
    enabled: Boolean(selectedEmployee && canManage),
    staleTime: 15_000,
  });

  const employees = employeesQuery.data?.items ?? [];
  const departments = departmentsQuery.data ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        e.fullName.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        (e.phone || '').toLowerCase().includes(q) ||
        (e.position || '').toLowerCase().includes(q) ||
        (e.departmentName || '').toLowerCase().includes(q),
    );
  }, [employees, search]);

  const counts = useMemo(() => {
    const partTime = filtered.filter((e) => e.employmentType === 1).length;
    const fullTime = filtered.length - partTime;
    return { total: filtered.length, partTime, fullTime };
  }, [filtered]);

  const openCreate = () => {
    setEditingEmployee(null);
    setFormOpen(true);
  };

  const openEdit = (emp: EmployeeDto) => {
    setSelectedEmployee(null);
    setConfirmDelete(false);
    setEditingEmployee(emp);
    setFormOpen(true);
  };

  const handleSaved = async (saved: EmployeeDto, isEdit: boolean) => {
    setFormOpen(false);
    setEditingEmployee(null);
    setBanner({
      type: 'success',
      text: isEdit
        ? `Đã cập nhật hồ sơ ${saved.fullName} (${saved.employeeCode}).`
        : `Đã tạo hồ sơ ${saved.fullName} (${saved.employeeCode}).`,
    });
    await queryClient.invalidateQueries({ queryKey: ['employees'] });
    await queryClient.invalidateQueries({ queryKey: ['employee-detail', saved.id] });
  };

  const handleDelete = async () => {
    if (!selectedEmployee) return;
    setDeleting(true);
    setBanner(null);
    try {
      await bffApi.deleteEmployee(selectedEmployee.id);
      const removedName = selectedEmployee.fullName;
      setSelectedEmployee(null);
      setConfirmDelete(false);
      setBanner({ type: 'success', text: `Đã xóa hồ sơ nhân sự ${removedName}.` });
      await queryClient.invalidateQueries({ queryKey: ['employees'] });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Không thể xóa nhân sự này.',
      });
    } finally {
      setDeleting(false);
    }
  };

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
            <div className="eyebrow">04 · NHÂN SỰ & GIÁO VIÊN</div>
            <h1 className="app-topbar__title">Giáo viên & nhân sự</h1>
          </div>
        </div>
        {canManage && (
          <button type="button" className="btn btn--primary btn--sm" onClick={openCreate}>
            + Thêm NV
          </button>
        )}
      </header>

      <main className="page-content">
        {!canView ? (
          <div className="alert alert--warning">
            Tài khoản hiện tại chưa được cấp quyền xem danh bạ nhân sự (`Permissions.Employees.View`).
          </div>
        ) : (
          <>
            {banner && (
              <div className={`alert alert--${banner.type}`} role="status">
                {banner.text}
              </div>
            )}

            <input
              type="search"
              className="field__input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên, mã NV, email, SĐT, chức vụ..."
              aria-label="Tìm nhân sự"
            />

            <div className="segmented-tabs" role="tablist" aria-label="Lọc trạng thái nhân sự">
              <button
                type="button"
                role="tab"
                aria-selected={statusTab === 'WORKING'}
                className={`segmented-tabs__item ${statusTab === 'WORKING' ? 'segmented-tabs__item--active' : ''}`}
                onClick={() => setStatusTab('WORKING')}
              >
                Đang làm
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={statusTab === 'ALL'}
                className={`segmented-tabs__item ${statusTab === 'ALL' ? 'segmented-tabs__item--active' : ''}`}
                onClick={() => setStatusTab('ALL')}
              >
                Tất cả
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={statusTab === 'RESIGNED'}
                className={`segmented-tabs__item ${statusTab === 'RESIGNED' ? 'segmented-tabs__item--active' : ''}`}
                onClick={() => setStatusTab('RESIGNED')}
              >
                Nghỉ việc
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className={`chip ${segment === 'ALL' ? 'chip--active' : ''}`}
                  onClick={() => setSegment('ALL')}
                >
                  Toàn công ty
                </button>
                <button
                  type="button"
                  className={`chip ${segment === 'TECH_EDUCATION' ? 'chip--active' : ''}`}
                  onClick={() => setSegment('TECH_EDUCATION')}
                >
                  Giáo dục & CSCA
                </button>
              </div>
              <span className="card__hint" style={{ margin: 0 }}>
                {counts.total} nhân sự ({counts.partTime} bán TG · {counts.fullTime} toàn TG)
              </span>
            </div>

            {employeesQuery.isLoading ? (
              <div className="card empty-state">Đang tải danh bạ nhân sự...</div>
            ) : employeesQuery.isError ? (
              <div className="alert alert--danger">
                Không thể tải danh bạ nhân sự. Vui lòng thử lại.
              </div>
            ) : filtered.length === 0 ? (
              <div className="card empty-state">
                Không có nhân sự phù hợp với bộ lọc hiện tại.
              </div>
            ) : (
              <div className="list-stack">
                {filtered.map((emp) => {
                  const statusMeta = getEmployeeStatusMeta(emp.status);
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      className="list-card"
                      onClick={() => {
                        setSelectedEmployee(emp);
                        setConfirmDelete(false);
                      }}
                    >
                      <div className="header-row" style={{ width: '100%' }}>
                        <div style={{ textAlign: 'left', minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 15 }}>
                            {emp.fullName}
                          </div>
                          <div className="card__hint" style={{ marginTop: 2 }}>
                            {emp.employeeCode}
                            {emp.position ? ` · ${emp.position}` : ''}
                            {emp.departmentName ? ` · ${emp.departmentName}` : ''}
                          </div>
                        </div>
                        <span className={`pill pill--${statusMeta.tone}`}>
                          {statusMeta.label}
                        </span>
                      </div>

                      <div className="header-row" style={{ width: '100%', marginTop: 6 }}>
                        <span style={{ fontSize: 12.5, color: 'var(--moly-muted)' }}>
                          {emp.email}
                        </span>
                        <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--moly-brand)' }}>
                          {getCompensationSummary(emp, formatVnd)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      {/* Employee Detail Bottom Sheet */}
      {selectedEmployee && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Chi tiết nhân sự">
          <div className="sheet" style={{ maxHeight: '88dvh', overflowY: 'auto' }}>
            <div className="sheet__handle" />
            <div className="header-row">
              <div>
                <div className="eyebrow">{selectedEmployee.employeeCode}</div>
                <h2 className="sheet__title" style={{ margin: '2px 0 0' }}>
                  {selectedEmployee.fullName}
                </h2>
              </div>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => {
                  setSelectedEmployee(null);
                  setConfirmDelete(false);
                }}
              >
                Đóng
              </button>
            </div>

            <div className="card" style={{ padding: 14, gap: 8 }}>
              <div className="kv-row">
                <span className="kv-row__label">Trạng thái</span>
                <span className={`pill pill--${getEmployeeStatusMeta(selectedEmployee.status).tone}`}>
                  {getEmployeeStatusMeta(selectedEmployee.status).label}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Chức vụ</span>
                <span className="kv-row__value">{selectedEmployee.position || '—'}</span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Phòng ban</span>
                <span className="kv-row__value">{selectedEmployee.departmentName || '—'}</span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Email (LMS)</span>
                <span className="kv-row__value">{selectedEmployee.email}</span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Số điện thoại</span>
                <span className="kv-row__value">{selectedEmployee.phone || '—'}</span>
              </div>
              <div className="kv-row">
                <span className="kv-row__label">Chế độ lương</span>
                <span className="kv-row__value">
                  {getCompensationSummary(selectedEmployee, formatVnd)}
                </span>
              </div>
              {selectedEmployee.skills && (
                <div className="kv-row">
                  <span className="kv-row__label">Chuyên môn</span>
                  <span className="kv-row__value">{selectedEmployee.skills}</span>
                </div>
              )}
              {detailQuery.data && (
                <div className="kv-row">
                  <span className="kv-row__label">Chấm công / Phiếu lương</span>
                  <span className="kv-row__value">
                    {detailQuery.data.attendanceCount} công · {detailQuery.data.payslipCount} phiếu
                  </span>
                </div>
              )}
              {canManage && paymentDetailsQuery.data?.bankAccountNumber && (
                <>
                  <div className="kv-row">
                    <span className="kv-row__label">Ngân hàng</span>
                    <span className="kv-row__value">{paymentDetailsQuery.data.bankName}</span>
                  </div>
                  <div className="kv-row">
                    <span className="kv-row__label">Số tài khoản</span>
                    <span className="kv-row__value">
                      {paymentDetailsQuery.data.bankAccountNumber} ·{' '}
                      {paymentDetailsQuery.data.bankAccountHolder}
                    </span>
                  </div>
                </>
              )}
            </div>

            {canManage && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn--primary btn--full"
                  onClick={() => openEdit(selectedEmployee)}
                >
                  Sửa hồ sơ & đơn giá
                </button>

                {!confirmDelete ? (
                  <button
                    type="button"
                    className="btn btn--ghost btn--full"
                    style={{ color: 'var(--moly-danger)' }}
                    onClick={() => setConfirmDelete(true)}
                  >
                    Xóa hồ sơ nhân sự
                  </button>
                ) : (
                  <div className="alert alert--danger" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span>
                      Xác nhận xóa mềm hồ sơ <strong>{selectedEmployee.fullName}</strong>? Quyền truy cập LMS liên kết sẽ bị thu hồi nếu có.
                    </span>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        style={{ flex: 1 }}
                        onClick={() => setConfirmDelete(false)}
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        className="btn btn--danger btn--sm"
                        style={{ flex: 1 }}
                        disabled={deleting}
                        onClick={handleDelete}
                      >
                        {deleting ? 'Đang xóa...' : 'Xác nhận xóa'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <EmployeeFormSheet
        key={editingEmployee?.id ?? (formOpen ? 'create' : 'closed')}
        open={formOpen}
        employee={editingEmployee}
        departments={departments}
        onClose={() => {
          setFormOpen(false);
          setEditingEmployee(null);
        }}
        onSaved={handleSaved}
        onDepartmentCreated={() => {
          queryClient.invalidateQueries({ queryKey: ['departments'] });
        }}
      />

      <BottomNav />
    </>
  );
}
