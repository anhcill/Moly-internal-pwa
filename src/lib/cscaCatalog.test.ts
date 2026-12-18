import { describe, expect, it } from 'vitest';
import {
  buildBatchOptions,
  buildVietQrImageUrl,
  generateClassName,
  generateCourseTitle,
  inferSubjectCode,
  normalizeBatchLabel,
  resolveVietQrBankId,
  SUBJECT_CHEMISTRY,
  SUBJECT_CHINESE_SCI,
  SUBJECT_CHINESE_SOC,
  SUBJECT_MATH,
  SUBJECT_PHYSICS,
} from './cscaCatalog';
import { buildFullYearBuckets } from '../components/charts/CashFlow12MonthChart';
import type { CscaClassDto, FinanceWorkspaceMonthDto } from '../types/api';

describe('cscaCatalog & 12-month cashflow buckets', () => {
  it('infers all 5 canonical CSCA subjects accurately', () => {
    expect(inferSubjectCode('Toán CSCA - Tháng 01/2027 - Lớp 01')).toBe(SUBJECT_MATH);
    expect(inferSubjectCode('Vật lý cơ bản', 'Khóa Lý')).toBe(SUBJECT_PHYSICS);
    expect(inferSubjectCode('Hóa học tổng ôn')).toBe(SUBJECT_CHEMISTRY);
    expect(inferSubjectCode('Tiếng Trung Tự nhiên - Lớp 02')).toBe(SUBJECT_CHINESE_SCI);
    expect(inferSubjectCode('Khóa record TTXH')).toBe(SUBJECT_CHINESE_SOC);
  });

  it('normalizes batch labels and builds chronological Month/Year options', () => {
    expect(normalizeBatchLabel('1/2027')).toBe('Tháng 01/2027');
    expect(normalizeBatchLabel('2026-12')).toBe('Tháng 12/2026');
    const opts = buildBatchOptions(['1/2027'], 'Tháng 01/2027');
    expect(opts).toContain('Tháng 01/2027');
    expect(opts.length).toBeGreaterThanOrEqual(24);
  });

  it('auto-generates incremental class name and course title', () => {
    const existing: CscaClassDto[] = [
      {
        id: '1',
        courseId: 'c1',
        courseTitle: 'Khóa Live Toán CSCA',
        code: 'CSCA-2027-01',
        name: 'Toán CSCA - Tháng 01/2027 - Lớp 01',
        batch: 'Tháng 01/2027',
        schedule: '',
        tuitionFee: 3_000_000,
        isTrial: false,
        classType: 'LIVE',
        molySubjectCode: SUBJECT_MATH,
        status: 'Active',
        studentCount: 5,
        staffCount: 1,
        expectedRevenue: 15_000_000,
        totalDiscountAmount: 0,
        totalRevenue: 15_000_000,
        debtAmount: 0,
        createdAt: '2026-12-01T00:00:00Z',
      },
    ];
    expect(
      generateClassName({
        subjectCode: SUBJECT_MATH,
        batch: 'Tháng 01/2027',
        isTrial: false,
        classType: 'LIVE',
        existingClasses: existing,
      }),
    ).toBe('Toán CSCA - Tháng 01/2027 - Lớp 02');
    expect(generateCourseTitle('RECORD', SUBJECT_CHINESE_SOC, 'Tháng 02/2027')).toBe(
      'Khóa Record Tiếng Trung Xã hội CSCA - Tháng 02/2027',
    );
  });

  it('maps Vietnamese banks to VietQR URLs', () => {
    expect(resolveVietQrBankId('MBBank')).toBe('MB');
    expect(resolveVietQrBankId('Vietcombank')).toBe('VCB');
    const url = buildVietQrImageUrl({
      bankName: 'MBBank',
      accountNumber: '0901234567',
      accountHolder: 'NGUYEN VAN A',
      amount: 2_500_000,
      addInfo: 'MOLYPAY123456',
    });
    expect(url).toContain('img.vietqr.io/image/MB-0901234567-compact2.png');
    expect(url).toContain('amount=2500000');
  });

  it('normalizes UTC month timestamps (+7h VN) into 12 strict calendar buckets without duplicates', () => {
    const apiMonths: FinanceWorkspaceMonthDto[] = [
      // 2025-12-31T17:00:00Z is 2026-01-01 00:00:00 VN -> must land in T1/2026!
      {
        month: '2025-12-31T17:00:00Z',
        kind: 'Actual',
        openingCash: 0,
        totalInflow: 10_000_000,
        totalOutflow: 2_000_000,
        actualInflow: 10_000_000,
        actualOutflow: 2_000_000,
        studentCollections: 10_000_000,
        teacherPayments: 2_000_000,
        plannedIncome: 0,
        plannedExpense: 0,
        closingCash: 8_000_000,
      },
      {
        month: '2026-11-30T17:00:00Z', // 2026-12-01 VN -> T12/2026
        kind: 'Actual',
        openingCash: 8_000_000,
        totalInflow: 28_800_000,
        totalOutflow: 4_000_000,
        actualInflow: 28_800_000,
        actualOutflow: 4_000_000,
        studentCollections: 28_800_000,
        teacherPayments: 4_000_000,
        plannedIncome: 0,
        plannedExpense: 0,
        closingCash: 32_800_000,
      },
      {
        month: '2026-12-31T17:00:00Z', // 2027-01-01 VN -> must NOT pollute 2026!
        kind: 'Actual',
        openingCash: 32_800_000,
        totalInflow: 99_000_000,
        totalOutflow: 1_000_000,
        actualInflow: 99_000_000,
        actualOutflow: 1_000_000,
        studentCollections: 99_000_000,
        teacherPayments: 1_000_000,
        plannedIncome: 0,
        plannedExpense: 0,
        closingCash: 130_800_000,
      },
    ];

    const buckets2026 = buildFullYearBuckets(apiMonths, 2026);
    expect(buckets2026).toHaveLength(12);
    expect(buckets2026[0]!.inflow).toBe(10_000_000);
    expect(buckets2026[0]!.outflow).toBe(2_000_000);
    expect(buckets2026[11]!.inflow).toBe(28_800_000);
    expect(buckets2026[11]!.net).toBe(24_800_000);

    const buckets2027 = buildFullYearBuckets(apiMonths, 2027);
    expect(buckets2027[0]!.inflow).toBe(99_000_000);
  });
});
