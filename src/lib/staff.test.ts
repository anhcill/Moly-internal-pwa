import { describe, expect, it } from 'vitest';
import {
  formatStaffRoleLabel,
  isEmployeeAssignableToClass,
  isMirrorRecordClass,
  validateEmployeeForm,
} from './staff';
import type { EmployeeDto } from '../types/api';

describe('staff helpers & validation', () => {
  it('requires valid email and fullName matching EmployeeService', () => {
    expect(
      validateEmployeeForm({
        fullName: '',
        email: 'gv@moly.edu.vn',
        employmentType: 1,
        baseSalary: 0,
        partTimeCalculationMethod: 0,
        partTimeUnitRate: 250000,
        bankName: '',
        bankAccountNumber: '',
        bankAccountHolder: '',
      }),
    ).toContain('Họ và tên');

    expect(
      validateEmployeeForm({
        fullName: 'Nguyễn Văn A',
        email: '',
        employmentType: 1,
        baseSalary: 0,
        partTimeCalculationMethod: 0,
        partTimeUnitRate: 250000,
        bankName: '',
        bankAccountNumber: '',
        bankAccountHolder: '',
      }),
    ).toContain('email');
  });

  it('enforces part-time rate rules for HOURLY vs OUTPUT', () => {
    expect(
      validateEmployeeForm({
        fullName: 'Trần Thị B',
        email: 'b@moly.edu.vn',
        employmentType: 1,
        baseSalary: 0,
        partTimeCalculationMethod: 0,
        partTimeUnitRate: 0,
        bankName: '',
        bankAccountNumber: '',
        bankAccountHolder: '',
      }),
    ).toContain('đơn giá lớn hơn 0');

    expect(
      validateEmployeeForm({
        fullName: 'Trần Thị B',
        email: 'b@moly.edu.vn',
        employmentType: 1,
        baseSalary: 0,
        partTimeCalculationMethod: 2,
        partTimeUnitRate: 100000,
        bankName: '',
        bankAccountNumber: '',
        bankAccountHolder: '',
      }),
    ).toContain('đầu việc');

    expect(
      validateEmployeeForm({
        fullName: 'Trần Thị B',
        email: 'b@moly.edu.vn',
        employmentType: 1,
        baseSalary: 0,
        partTimeCalculationMethod: 0,
        partTimeUnitRate: 300000,
        bankName: '',
        bankAccountNumber: '',
        bankAccountHolder: '',
      }),
    ).toBeNull();
  });

  it('requires all 3 bank fields if any bank field is entered', () => {
    expect(
      validateEmployeeForm({
        fullName: 'Lê Văn C',
        email: 'c@moly.edu.vn',
        employmentType: 0,
        baseSalary: 12000000,
        partTimeCalculationMethod: null,
        partTimeUnitRate: null,
        bankName: 'MB Bank',
        bankAccountNumber: '',
        bankAccountHolder: '',
      }),
    ).toContain('đủ ngân hàng, số tài khoản và tên chủ tài khoản');

    expect(
      validateEmployeeForm({
        fullName: 'Lê Văn C',
        email: 'c@moly.edu.vn',
        employmentType: 0,
        baseSalary: 12000000,
        partTimeCalculationMethod: null,
        partTimeUnitRate: null,
        bankName: 'MB Bank',
        bankAccountNumber: '0987654321',
        bankAccountHolder: 'LE VAN C',
      }),
    ).toBeNull();
  });

  it('blocks resigned/blacklisted employees and detects mirror recording classes', () => {
    const baseEmp = { status: 'Active' } as EmployeeDto;
    expect(isEmployeeAssignableToClass(baseEmp)).toBe(true);
    expect(isEmployeeAssignableToClass({ ...baseEmp, status: 'Resigned' })).toBe(false);
    expect(isEmployeeAssignableToClass({ ...baseEmp, status: 'Blacklisted' })).toBe(false);

    expect(isMirrorRecordClass({ classType: 'LIVE' })).toBe(false);
    expect(
      isMirrorRecordClass({
        classType: 'RECORDING',
        recordingContentMode: 'INDEPENDENT',
        sourceLiveClassId: null,
      }),
    ).toBe(false);
    expect(
      isMirrorRecordClass({
        classType: 'RECORDING',
        recordingContentMode: 'MIRROR',
        sourceLiveClassId: '11111111-1111-1111-1111-111111111111',
      }),
    ).toBe(true);

    expect(formatStaffRoleLabel('Teacher')).toBe('Giáo viên');
    expect(formatStaffRoleLabel('TeachingAssistant')).toBe('Trợ giảng');
  });
});
