import { describe, expect, it } from 'vitest';
import {
  buildUniqueStudentProfiles,
  calculateTuitionSummary,
  findPotentialDuplicates,
  formatBatchLabel,
  formatMoneyInput,
  getClassCategory,
  parseMoneyInput,
  resolveAutomaticPaymentStatus,
  resolveReceivableFinancialState,
  sortClassesNewestFirst,
  validateCashAction,
  validateStudentForm,
} from './tuition';
import {
  PaymentStatus,
  type CscaClassDto,
  type CscaStudentDirectoryDto,
  type StudentReceivableDto,
} from '../types/api';

const SAMPLE_DIRECTORY: CscaStudentDirectoryDto[] = [
  {
    id: 'st-1',
    classId: 'cls-1',
    studentCode: 'CSCA-042',
    studentName: 'Nguyễn Minh Anh',
    age: 18,
    hometown: 'Hà Nội',
    email: 'minhanh@example.com',
    phoneNumber: '0912 345 678',
    courseTitle: 'CSCA Foundation',
    classCode: 'CSCA-LIVE-1226',
    className: 'CSCA LIVE T12/2026',
    tuitionFee: 3_200_000,
    isTrial: false,
    discountAmount: 200_000,
    discountNote: 'Học 2 khóa',
    payableAmount: 3_000_000,
    paidAmount: 1_000_000,
    debtAmount: 2_000_000,
    debtDueDate: '2026-12-30T00:00:00Z',
    paymentStatus: PaymentStatus.Partial,
    joinedAt: '2026-11-27T00:00:00Z',
    notes: null,
  },
];

describe('tuition parity helpers', () => {
  it('computes payable and debt accurately for paid, discounted, and trial classes', () => {
    expect(calculateTuitionSummary(3_200_000, false, 200_000, 1_000_000)).toEqual({
      baseFee: 3_200_000,
      discountAmount: 200_000,
      payableAmount: 3_000_000,
      paidAmount: 1_000_000,
      debtAmount: 2_000_000,
    });

    // Trial class always has 0 base/payable/debt
    expect(calculateTuitionSummary(3_200_000, true, 500_000, 0)).toEqual({
      baseFee: 0,
      discountAmount: 0,
      payableAmount: 0,
      paidAmount: 0,
      debtAmount: 0,
    });

    // Full discount (100% off)
    expect(calculateTuitionSummary(3_200_000, false, 3_200_000, 0).payableAmount).toBe(0);
  });

  it('matches CscaStudentDialog.ResolveAutomaticPaymentStatus for all 6 statuses and free classes', () => {
    expect(resolveAutomaticPaymentStatus(3_000_000, 0, PaymentStatus.Partial)).toBe(PaymentStatus.Pending);
    expect(resolveAutomaticPaymentStatus(3_000_000, 1_500_000, PaymentStatus.Pending)).toBe(PaymentStatus.Partial);
    expect(resolveAutomaticPaymentStatus(3_000_000, 3_000_000, PaymentStatus.Partial)).toBe(PaymentStatus.Paid);

    // Explicit terminal/lifecycle statuses are preserved
    expect(resolveAutomaticPaymentStatus(3_000_000, 0, PaymentStatus.Failed)).toBe(PaymentStatus.Failed);
    expect(resolveAutomaticPaymentStatus(3_000_000, 0, PaymentStatus.Refunded)).toBe(PaymentStatus.Refunded);
    expect(resolveAutomaticPaymentStatus(3_000_000, 0, PaymentStatus.Cancelled)).toBe(PaymentStatus.Cancelled);

    // Free class explicitly marked Paid stays Paid
    expect(resolveAutomaticPaymentStatus(0, 0, PaymentStatus.Paid)).toBe(PaymentStatus.Paid);
  });

  it('validates required name, age bounds, discount/paid limits, and cancelled+paid rule', () => {
    const errors = validateStudentForm({
      classId: 'cls-1',
      studentName: '  ',
      ageText: '130',
      email: 'not-an-email',
      tuitionFee: 3_000_000,
      isTrial: false,
      discountAmount: 3_500_000,
      paidAmount: 100_000,
      paymentStatus: PaymentStatus.Cancelled,
    });

    expect(errors.studentName).toBeTruthy();
    expect(errors.age).toBeTruthy();
    expect(errors.email).toBeTruthy();
    expect(errors.discountAmount).toBeTruthy();
    expect(errors.paidAmount).toBeTruthy();
    expect(errors.paymentStatus).toBeTruthy();
  });

  it('flags same-class email/phone collisions as blocking and other-class matches as suggestions', () => {
    const sameClassDup = findPotentialDuplicates(SAMPLE_DIRECTORY, {
      classId: 'cls-1',
      email: 'MINHANH@EXAMPLE.COM',
    });
    expect(sameClassDup).toHaveLength(1);
    expect(sameClassDup[0]?.blocksSameClass).toBe(true);
    expect(sameClassDup[0]?.reason).toBe('same_class_email');

    const otherClassDup = findPotentialDuplicates(SAMPLE_DIRECTORY, {
      classId: 'cls-2',
      phoneNumber: '0912345678',
    });
    expect(otherClassDup).toHaveLength(1);
    expect(otherClassDup[0]?.blocksSameClass).toBe(false);
    expect(otherClassDup[0]?.reason).toBe('phone');
  });

  it('formats and parses VND currency strings cleanly', () => {
    expect(parseMoneyInput('3.200.000 đ')).toBe(3_200_000);
    expect(formatMoneyInput(3_200_000)).toBe('3.200.000');
  });

  it('classifies LIVE/Record/Trial, sorts newest createdAt first, and avoids duplicate "Đợt Đợt"', () => {
    expect(getClassCategory({ isTrial: false, tuitionFee: 3_000_000, classType: 'LIVE' })).toBe('live');
    expect(getClassCategory({ isTrial: false, tuitionFee: 888_000, classType: 'RECORDING' })).toBe('recording');
    expect(getClassCategory({ isTrial: true, tuitionFee: 0, classType: 'LIVE' })).toBe('trial');
    expect(getClassCategory({ isTrial: false, tuitionFee: 0, classType: 'LIVE' })).toBe('trial');

    const base = {
      courseId: 'c1',
      courseTitle: 'CSCA',
      name: 'Class',
      batch: 'Đợt 1',
      schedule: '',
      tuitionFee: 3_000_000,
      isTrial: false,
      classType: 'LIVE',
      status: 'Active',
      studentCount: 0,
      staffCount: 0,
      expectedRevenue: 0,
      totalDiscountAmount: 0,
      totalRevenue: 0,
      debtAmount: 0,
    };
    const sorted = sortClassesNewestFirst([
      { ...base, id: '1', code: 'CSCA-01', createdAt: '2026-10-01T00:00:00Z' } as CscaClassDto,
      { ...base, id: '2', code: 'CSCA-03', createdAt: '2026-11-28T00:00:00Z' } as CscaClassDto,
      { ...base, id: '3', code: 'CSCA-02', createdAt: '2026-11-10T00:00:00Z' } as CscaClassDto,
    ]);
    expect(sorted.map((c) => c.id)).toEqual(['2', '3', '1']);

    expect(formatBatchLabel('Đợt 1')).toBe('Đợt 1');
    expect(formatBatchLabel('T12/2026')).toBe('Đợt T12/2026');
  });

  it('deduplicates multi-class student profiles by StudentCode and blocks same-class code collisions', () => {
    const secondEnrollment: CscaStudentDirectoryDto = {
      ...SAMPLE_DIRECTORY[0]!,
      id: 'st-2',
      classId: 'cls-2',
      classCode: 'CSCA-REC-01',
      className: 'Record Toán',
    };
    const profiles = buildUniqueStudentProfiles([...SAMPLE_DIRECTORY, secondEnrollment]);
    expect(profiles).toHaveLength(1);
    expect(profiles[0]?.studentCode).toBe('CSCA-042');
    expect(profiles[0]?.enrolledClassIds).toEqual(['cls-1', 'cls-2']);

    const sameClassCodeDup = findPotentialDuplicates([...SAMPLE_DIRECTORY, secondEnrollment], {
      classId: 'cls-2',
      studentCode: 'CSCA-042',
    });
    expect(sameClassCodeDup).toHaveLength(1);
    expect(sameClassCodeDup[0]?.blocksSameClass).toBe(true);
    expect(sameClassCodeDup[0]?.reason).toBe('same_class_code');
  });

  it('uses net PaidAmount from StudentReceivableDto directly without double-subtracting RefundedAmount', () => {
    // API returns PaidAmount = NetPaid (2.000.000 - 500.000 = 1.500.000), RefundedAmount = 500.000
    const receivable: StudentReceivableDto = {
      id: 'rcv-1',
      studentId: 'st-1',
      classId: 'cls-1',
      studentName: 'Nguyễn Minh Anh',
      className: 'CSCA LIVE T12/2026',
      payableAmount: 3_000_000,
      paidAmount: 1_500_000,
      refundedAmount: 500_000,
      outstandingAmount: 1_500_000,
      dueDate: '2026-12-30T00:00:00Z',
      status: 'Open',
      statusLabel: 'Chưa thu đủ',
    };

    const state = resolveReceivableFinancialState(SAMPLE_DIRECTORY[0]!, receivable);
    expect(state.netPaidAmount).toBe(1_500_000); // NOT 1.000.000!
    expect(state.refundedAmount).toBe(500_000);
    expect(state.outstandingAmount).toBe(1_500_000);
    expect(state.canRecordReceipt).toBe(true);
    expect(state.canRecordRefund).toBe(true);
    expect(state.canCancelReceivable).toBe(false);
    expect(state.hasPersistedReceivable).toBe(true);

    // Cash action validations
    expect(
      validateCashAction({
        mode: 'receipt',
        amount: 1_600_000,
        maxAmount: 1_500_000,
        dateInput: '2026-11-30',
        todayInput: '2026-11-30',
      }),
    ).toContain('vượt công nợ');

    expect(
      validateCashAction({
        mode: 'refund',
        amount: 1_500_000,
        maxAmount: 1_500_000,
        dateInput: '2026-12-01',
        todayInput: '2026-11-30',
      }),
    ).toContain('tương lai');

    expect(
      validateCashAction({
        mode: 'refund',
        amount: 1_500_000,
        maxAmount: 1_500_000,
        dateInput: '2026-11-30',
        todayInput: '2026-11-30',
      }),
    ).toBeNull();
  });
});
