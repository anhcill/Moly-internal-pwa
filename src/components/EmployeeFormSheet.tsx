import { useEffect, useState } from 'react';
import { bffApi } from '../lib/apiClient';
import { EMPLOYEE_STATUS_OPTIONS, validateEmployeeForm } from '../lib/staff';
import type {
  DepartmentDto,
  EmployeeDto,
  EmploymentTypeValue,
  PartTimeCalculationMethodValue,
} from '../types/api';

interface EmployeeFormSheetProps {
  open: boolean;
  employee: EmployeeDto | null; // null = create mode
  departments: DepartmentDto[];
  onClose: () => void;
  onSaved: (saved: EmployeeDto, isEdit: boolean) => void;
  onDepartmentCreated?: (dept: DepartmentDto) => void;
}

export function EmployeeFormSheet({
  open,
  employee,
  departments,
  onClose,
  onSaved,
  onDepartmentCreated,
}: EmployeeFormSheetProps) {
  const isEdit = Boolean(employee);

  const [employeeCode, setEmployeeCode] = useState(employee?.employeeCode ?? '');
  const [fullName, setFullName] = useState(employee?.fullName ?? '');
  const [email, setEmail] = useState(employee?.email ?? '');
  const [phone, setPhone] = useState(employee?.phone ?? '');
  const [position, setPosition] = useState(employee?.position ?? '');
  const [departmentId, setDepartmentId] = useState(employee?.departmentId ?? '');
  const [status, setStatus] = useState(employee?.status ?? 'Active');
  const [employmentType, setEmploymentType] = useState<EmploymentTypeValue>(
    employee?.employmentType ?? 1,
  );
  const [baseSalary, setBaseSalary] = useState(String(employee?.baseSalary ?? 0));
  const [partTimeMethod, setPartTimeMethod] = useState<PartTimeCalculationMethodValue>(
    employee?.partTimeCalculationMethod ?? 0,
  );
  const [partTimeUnitRate, setPartTimeUnitRate] = useState(
    employee?.partTimeUnitRate != null ? String(employee.partTimeUnitRate) : '',
  );
  const [bankName, setBankName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankAccountHolder, setBankAccountHolder] = useState('');
  const [skills, setSkills] = useState(employee?.skills ?? '');
  const [statusReason, setStatusReason] = useState(employee?.statusReason ?? '');

  const [showNewDept, setShowNewDept] = useState(false);
  const [newDeptName, setNewDeptName] = useState('');
  const [creatingDept, setCreatingDept] = useState(false);

  const [loadingExtras, setLoadingExtras] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setError(null);

    if (!employee) {
      setLoadingExtras(true);
      bffApi
        .getNextEmployeeCode()
        .then((code) => {
          if (active && code) setEmployeeCode(code);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingExtras(false);
        });
    } else {
      setLoadingExtras(true);
      bffApi
        .getEmployeePaymentDetails(employee.id)
        .then((details) => {
          if (!active) return;
          setBankName(details.bankName ?? '');
          setBankAccountNumber(details.bankAccountNumber ?? '');
          setBankAccountHolder(details.bankAccountHolder ?? '');
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingExtras(false);
        });
    }

    return () => {
      active = false;
    };
  }, [open, employee]);

  if (!open) return null;

  const handleQuickCreateDept = async () => {
    const trimmed = newDeptName.trim();
    if (!trimmed) {
      setError('Nhập tên phòng ban trước khi tạo.');
      return;
    }
    setCreatingDept(true);
    setError(null);
    try {
      const created = await bffApi.createDepartment({ name: trimmed });
      onDepartmentCreated?.(created);
      setDepartmentId(created.id);
      setNewDeptName('');
      setShowNewDept(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo phòng ban mới.');
    } finally {
      setCreatingDept(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedBaseSalary = Number(baseSalary.replace(/[^\d.-]/g, '') || '0');
    const parsedRate =
      employmentType === 1 && partTimeMethod !== 2
        ? Number(partTimeUnitRate.replace(/[^\d.-]/g, '') || '0')
        : null;

    const validationError = validateEmployeeForm({
      fullName,
      email,
      employmentType,
      baseSalary: parsedBaseSalary,
      partTimeCalculationMethod: employmentType === 1 ? partTimeMethod : null,
      partTimeUnitRate: parsedRate,
      bankName,
      bankAccountNumber,
      bankAccountHolder,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      const common = {
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim() || null,
        position: position.trim() || null,
        baseSalary: parsedBaseSalary,
        departmentId: departmentId || null,
        businessUnitId: employee?.businessUnitId ?? null,
        joinedDate: employee?.joinedDate ?? null,
        status,
        employmentType,
        partTimeCalculationMethod: employmentType === 1 ? partTimeMethod : null,
        partTimeUnitRate: parsedRate,
        skills: skills.trim() || null,
        statusReason: statusReason.trim() || null,
        bankName: bankName.trim() || null,
        bankAccountNumber: bankAccountNumber.trim() || null,
        bankAccountHolder: bankAccountHolder.trim() || null,
      };

      const saved = employee
        ? await bffApi.updateEmployee(employee.id, common)
        : await bffApi.createEmployee({
            employeeCode: employeeCode.trim() || null,
            ...common,
          });

      onSaved(saved, isEdit);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu hồ sơ nhân sự.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={isEdit ? 'Sửa hồ sơ nhân sự' : 'Thêm nhân sự mới'}>
      <div className="sheet" style={{ maxHeight: '90dvh', overflowY: 'auto' }}>
        <div className="sheet__handle" />
        <div className="header-row">
          <div>
            <h2 className="sheet__title" style={{ margin: 0 }}>
              {isEdit ? `Sửa hồ sơ · ${employee?.employeeCode}` : 'Thêm nhân sự / giáo viên'}
            </h2>
            <p className="card__hint" style={{ marginTop: 2 }}>
              {isEdit
                ? 'Cập nhật đơn giá theo giờ sẽ tự đồng bộ sang lớp đang dạy và LMS.'
                : 'Mã nhân sự tự sinh chuẩn MOLY nếu để trống.'}
            </p>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>
            Đóng
          </button>
        </div>

        {error && (
          <div className="alert alert--danger" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {!isEdit && (
            <label className="field">
              <span className="field__label">Mã nhân sự</span>
              <input
                className="field__input"
                value={employeeCode}
                onChange={(e) => setEmployeeCode(e.target.value)}
                placeholder={loadingExtras ? 'Đang lấy mã tự động...' : 'Tự sinh nếu để trống'}
              />
            </label>
          )}

          <label className="field">
            <span className="field__label">Họ và tên *</span>
            <input
              className="field__input"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nhập họ tên nhân sự / giáo viên"
            />
          </label>

          <label className="field">
            <span className="field__label">Email * (dùng đồng bộ LMS)</span>
            <input
              className="field__input"
              type="email"
              required
              autoCapitalize="none"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Nhập email công việc"
            />
          </label>

          <div className="field-row">
            <label className="field">
              <span className="field__label">Số điện thoại</span>
              <input
                className="field__input"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Nhập SĐT"
              />
            </label>
            <label className="field">
              <span className="field__label">Chức vụ</span>
              <input
                className="field__input"
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder="Giáo viên / Trợ giảng..."
              />
            </label>
          </div>

          <div className="field">
            <div className="header-row">
              <span className="field__label">Phòng ban</span>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                style={{ minHeight: 28, padding: '2px 8px', fontSize: 12 }}
                onClick={() => setShowNewDept((v) => !v)}
              >
                {showNewDept ? 'Hủy' : '+ Phòng ban mới'}
              </button>
            </div>
            {showNewDept ? (
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="field__input"
                  value={newDeptName}
                  onChange={(e) => setNewDeptName(e.target.value)}
                  placeholder="Tên phòng ban mới..."
                />
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  disabled={creatingDept}
                  onClick={handleQuickCreateDept}
                >
                  {creatingDept ? '...' : 'Tạo'}
                </button>
              </div>
            ) : (
              <select
                className="field__input"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
              >
                <option value="">-- Chưa chọn phòng ban --</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Employment Type & Compensation */}
          <div className="field">
            <span className="field__label">Hình thức làm việc</span>
            <div className="segmented-tabs" role="radiogroup" aria-label="Hình thức làm việc">
              <button
                type="button"
                className={`segmented-tabs__item ${employmentType === 1 ? 'segmented-tabs__item--active' : ''}`}
                onClick={() => setEmploymentType(1)}
              >
                Bán thời gian / GV
              </button>
              <button
                type="button"
                className={`segmented-tabs__item ${employmentType === 0 ? 'segmented-tabs__item--active' : ''}`}
                onClick={() => setEmploymentType(0)}
              >
                Toàn thời gian
              </button>
            </div>
          </div>

          {employmentType === 1 ? (
            <div className="field-row">
              <label className="field">
                <span className="field__label">Cách tính công *</span>
                <select
                  className="field__input"
                  value={partTimeMethod}
                  onChange={(e) =>
                    setPartTimeMethod(Number(e.target.value) as PartTimeCalculationMethodValue)
                  }
                >
                  <option value={0}>Theo giờ</option>
                  <option value={1}>Theo ca</option>
                  <option value={2}>Theo đầu việc</option>
                </select>
              </label>
              {partTimeMethod !== 2 && (
                <label className="field">
                  <span className="field__label">
                    {partTimeMethod === 1 ? 'Đơn giá / ca (đ) *' : 'Đơn giá / giờ (đ) *'}
                  </span>
                  <input
                    className="field__input"
                    type="number"
                    min={0}
                    step={1000}
                    inputMode="numeric"
                    value={partTimeUnitRate}
                    onChange={(e) => setPartTimeUnitRate(e.target.value)}
                    placeholder="VD: 250000"
                  />
                </label>
              )}
            </div>
          ) : (
            <label className="field">
              <span className="field__label">Lương cơ bản / tháng (đ)</span>
              <input
                className="field__input"
                type="number"
                min={0}
                step={100000}
                inputMode="numeric"
                value={baseSalary}
                onChange={(e) => setBaseSalary(e.target.value)}
              />
            </label>
          )}

          <div className="field-row">
            <label className="field">
              <span className="field__label">Trạng thái</span>
              <select
                className="field__input"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                {EMPLOYEE_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field__label">Chuyên môn / Môn dạy</span>
              <input
                className="field__input"
                value={skills}
                onChange={(e) => setSkills(e.target.value)}
                placeholder="Toán, Lý, Tiếng Trung..."
              />
            </label>
          </div>

          {status !== 'Active' && (
            <label className="field">
              <span className="field__label">Ghi chú / Lý do trạng thái</span>
              <input
                className="field__input"
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                placeholder="Nhập lý do (nếu có)"
              />
            </label>
          )}

          {/* Optional Bank transfer info */}
          <div className="card" style={{ padding: 12, gap: 10, background: '#f8fcff' }}>
            <div style={{ fontWeight: 700, fontSize: 13 }}>
              Thông tin nhận lương (tùy chọn · điền đủ 3 ô nếu nhập)
            </div>
            <label className="field">
              <span className="field__label">Ngân hàng</span>
              <input
                className="field__input"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="VD: Vietcombank, MB Bank..."
              />
            </label>
            <div className="field-row">
              <label className="field">
                <span className="field__label">Số tài khoản</span>
                <input
                  className="field__input"
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value)}
                  placeholder="6–34 ký tự"
                />
              </label>
              <label className="field">
                <span className="field__label">Chủ tài khoản</span>
                <input
                  className="field__input"
                  value={bankAccountHolder}
                  onChange={(e) => setBankAccountHolder(e.target.value)}
                  placeholder="Tên in hoa không dấu"
                />
              </label>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn--primary btn--full"
            disabled={submitting || loadingExtras}
          >
            {submitting ? 'Đang lưu...' : isEdit ? 'Lưu thay đổi' : 'Tạo hồ sơ nhân sự'}
          </button>
        </form>
      </div>
    </div>
  );
}
