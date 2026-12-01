import { useMemo, useState } from 'react';
import { bffApi } from '../lib/apiClient';
import { CLASS_STAFF_ROLE_OPTIONS, isEmployeeAssignableToClass } from '../lib/staff';
import { formatVnd } from '../lib/tuition';
import type { CscaStaffDto, EmployeeDto } from '../types/api';

interface ClassStaffSheetProps {
  open: boolean;
  classId: string;
  classLabel: string;
  editingStaff: CscaStaffDto | null; // null = assign new
  existingStaff: CscaStaffDto[];
  employees: EmployeeDto[];
  onClose: () => void;
  onSaved: (staff: CscaStaffDto, isEdit: boolean) => void;
}

export function ClassStaffSheet({
  open,
  classId,
  classLabel,
  editingStaff,
  existingStaff,
  employees,
  onClose,
  onSaved,
}: ClassStaffSheetProps) {
  const isEdit = Boolean(editingStaff);

  const availableEmployees = useMemo(() => {
    const assignedIds = new Set(existingStaff.map((s) => s.employeeId));
    return employees
      .filter((emp) => isEmployeeAssignableToClass(emp) && !assignedIds.has(emp.id))
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'));
  }, [employees, existingStaff]);

  const [selectedEmployeeId, setSelectedEmployeeId] = useState(
    editingStaff?.employeeId ?? availableEmployees[0]?.id ?? '',
  );
  const [roleInClass, setRoleInClass] = useState(editingStaff?.roleInClass ?? 'Teacher');
  const [compensationRate, setCompensationRate] = useState(() => {
    if (editingStaff) {
      if (editingStaff.compensationRate > 0) return String(editingStaff.compensationRate);
      const emp = employees.find((e) => e.id === editingStaff.employeeId);
      return String(emp?.partTimeUnitRate ?? 0);
    }
    const first = availableEmployees[0];
    return String(first?.partTimeUnitRate ?? 0);
  });
  const [notes, setNotes] = useState(editingStaff?.notes ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleEmployeeChange = (empId: string) => {
    setSelectedEmployeeId(empId);
    const emp = employees.find((e) => e.id === empId);
    setCompensationRate(String(emp?.partTimeUnitRate ?? 0));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isEdit && !selectedEmployeeId) {
      setError('Vui lòng chọn nhân sự để phân công.');
      return;
    }

    const parsedRate = Number(compensationRate.replace(/[^\d.-]/g, '') || '0');
    if (!Number.isFinite(parsedRate) || parsedRate < 0) {
      setError('Mức thù lao phải là số không âm.');
      return;
    }

    setSubmitting(true);
    try {
      const saved = editingStaff
        ? await bffApi.updateClassStaff(classId, editingStaff.id, {
            roleInClass,
            compensationRate: parsedRate,
            notes: notes.trim() || null,
          })
        : await bffApi.assignClassStaff(classId, {
            employeeId: selectedEmployeeId,
            roleInClass,
            compensationRate: parsedRate,
            notes: notes.trim() || null,
          });
      onSaved(saved, isEdit);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu phân công nhân sự.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={isEdit ? 'Sửa phân công giảng dạy' : 'Phân công nhân sự lớp'}>
      <div className="sheet">
        <div className="sheet__handle" />
        <div className="header-row">
          <div>
            <h2 className="sheet__title" style={{ margin: 0 }}>
              {isEdit ? `Sửa phân công · ${editingStaff?.employeeName}` : 'Phân công giáo viên / trợ giảng'}
            </h2>
            <p className="card__hint" style={{ marginTop: 2 }}>
              {classLabel}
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

        {!isEdit && availableEmployees.length === 0 ? (
          <div className="alert alert--info">
            Tất cả nhân sự đang làm việc đều đã được phân công vào lớp này, hoặc chưa có hồ sơ nhân sự hoạt động.
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {!isEdit && (
              <label className="field">
                <span className="field__label">Nhân sự / Giáo viên *</span>
                <select
                  className="field__input"
                  value={selectedEmployeeId}
                  onChange={(e) => handleEmployeeChange(e.target.value)}
                >
                  {availableEmployees.map((emp) => {
                    const rateLabel =
                      emp.partTimeUnitRate && emp.partTimeUnitRate > 0
                        ? ` · ${formatVnd(emp.partTimeUnitRate)}/h`
                        : '';
                    return (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName} ({emp.employeeCode}
                        {rateLabel})
                      </option>
                    );
                  })}
                </select>
              </label>
            )}

            <label className="field">
              <span className="field__label">Vai trò trong lớp *</span>
              <select
                className="field__input"
                value={roleInClass}
                onChange={(e) => setRoleInClass(e.target.value)}
              >
                {CLASS_STAFF_ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span className="field__label">Mức thù lao / giờ (đ)</span>
              <input
                className="field__input"
                type="number"
                min={0}
                step={1000}
                inputMode="numeric"
                value={compensationRate}
                onChange={(e) => setCompensationRate(e.target.value)}
              />
              <span className="field__hint">
                Để 0 sẽ tự kế thừa đơn giá theo hồ sơ nhân sự Internal và đồng bộ lên LMS.
              </span>
            </label>

            <label className="field">
              <span className="field__label">Ghi chú</span>
              <input
                className="field__input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ghi chú phân công (nếu có)"
              />
            </label>

            <button type="submit" className="btn btn--primary btn--full" disabled={submitting}>
              {submitting ? 'Đang lưu...' : isEdit ? 'Cập nhật phân công' : 'Xác nhận phân công'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
