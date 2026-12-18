import type { CscaClassDto } from '../types/api';

export interface CscaSubjectOption {
  code: string;
  label: string;
  shortLabel: string;
  classPrefix: string;
  accentHex: string;
  softBg: string;
  darkBg: string;
}

export const SUBJECT_ALL = 'ALL';
export const SUBJECT_MATH = 'MATH';
export const SUBJECT_PHYSICS = 'PHYSICS';
export const SUBJECT_CHEMISTRY = 'CHEMISTRY';
export const SUBJECT_CHINESE_SCI = 'CHINESE_SCI';
export const SUBJECT_CHINESE_SOC = 'CHINESE_SOC';

export const CANONICAL_SUBJECTS: readonly CscaSubjectOption[] = [
  {
    code: SUBJECT_MATH,
    label: 'Toán',
    shortLabel: 'Toán',
    classPrefix: 'Toán CSCA',
    accentHex: '#2563eb',
    softBg: '#dbeafe',
    darkBg: 'rgba(59, 130, 246, 0.2)',
  },
  {
    code: SUBJECT_PHYSICS,
    label: 'Vật lý',
    shortLabel: 'Vật lý',
    classPrefix: 'Vật lý CSCA',
    accentHex: '#9333ea',
    softBg: '#f3e8ff',
    darkBg: 'rgba(168, 85, 247, 0.2)',
  },
  {
    code: SUBJECT_CHEMISTRY,
    label: 'Hóa học',
    shortLabel: 'Hóa học',
    classPrefix: 'Hóa học CSCA',
    accentHex: '#059669',
    softBg: '#d1fae5',
    darkBg: 'rgba(16, 185, 129, 0.2)',
  },
  {
    code: SUBJECT_CHINESE_SCI,
    label: 'Tiếng Trung Tự nhiên',
    shortLabel: 'TT Tự nhiên',
    classPrefix: 'Tiếng Trung Tự nhiên',
    accentHex: '#d97706',
    softBg: '#fef3c7',
    darkBg: 'rgba(245, 158, 11, 0.2)',
  },
  {
    code: SUBJECT_CHINESE_SOC,
    label: 'Tiếng Trung Xã hội',
    shortLabel: 'TT Xã hội',
    classPrefix: 'Tiếng Trung Xã hội',
    accentHex: '#db2777',
    softBg: '#fce7f3',
    darkBg: 'rgba(236, 72, 153, 0.2)',
  },
] as const;

export const GENERAL_SUBJECT: CscaSubjectOption = {
  code: SUBJECT_ALL,
  label: 'Tổng hợp nhiều môn',
  shortLabel: 'Tổng hợp',
  classPrefix: 'CSCA Tổng hợp',
  accentHex: '#64748b',
  softBg: '#e2e8f0',
  darkBg: 'rgba(148, 163, 184, 0.2)',
};

export const CLASS_SUBJECT_OPTIONS: readonly CscaSubjectOption[] = [
  ...CANONICAL_SUBJECTS,
  GENERAL_SUBJECT,
];

function normalizeForMatch(input?: string | null): string {
  if (!input) return '';
  return input
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9_]+/g, ' ')
    .trim();
}

function containsWord(text: string, word: string): boolean {
  if (!text) return false;
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`).test(text);
}

export function normalizeSubjectCode(raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  const upper = raw.trim().toUpperCase();
  if (upper === '*' || upper === SUBJECT_ALL) return SUBJECT_ALL;
  return CANONICAL_SUBJECTS.some((s) => s.code === upper) ? upper : null;
}

export function inferSubjectCode(
  className?: string | null,
  courseTitle?: string | null,
  classCode?: string | null,
): string | null {
  const inferText = (text: string): string | null => {
    if (!text) return null;
    if (
      text.includes('ttxh') ||
      text.includes('chinese_soc') ||
      text.includes('xa hoi') ||
      text.includes('tieng trung xh')
    ) {
      return SUBJECT_CHINESE_SOC;
    }
    if (
      text.includes('tttn') ||
      text.includes('chinese_sci') ||
      text.includes('tu nhien') ||
      text.includes('tieng trung tn')
    ) {
      return SUBJECT_CHINESE_SCI;
    }
    if (containsWord(text, 'toan') || containsWord(text, 'math')) {
      return SUBJECT_MATH;
    }
    if (
      containsWord(text, 'vat ly') ||
      containsWord(text, 'vat li') ||
      containsWord(text, 'physics') ||
      containsWord(text, 'ly')
    ) {
      return SUBJECT_PHYSICS;
    }
    if (
      containsWord(text, 'hoa hoc') ||
      containsWord(text, 'chemistry') ||
      containsWord(text, 'hoa')
    ) {
      return SUBJECT_CHEMISTRY;
    }
    return null;
  };

  return (
    inferText(normalizeForMatch(className)) ??
    inferText(normalizeForMatch(`${courseTitle ?? ''} ${classCode ?? ''}`))
  );
}

export function getEffectiveSubjectCode(
  cls: Pick<CscaClassDto, 'molySubjectCode' | 'name' | 'courseTitle' | 'code'>,
): string {
  return (
    normalizeSubjectCode(cls.molySubjectCode) ??
    inferSubjectCode(cls.name, cls.courseTitle, cls.code) ??
    SUBJECT_ALL
  );
}

export function getSubjectOption(code?: string | null): CscaSubjectOption {
  const norm = normalizeSubjectCode(code);
  if (!norm || norm === SUBJECT_ALL) return GENERAL_SUBJECT;
  return CANONICAL_SUBJECTS.find((s) => s.code === norm) ?? GENERAL_SUBJECT;
}

export function formatBatch(year: number, month: number): string {
  return `Tháng ${String(month).padStart(2, '0')}/${year}`;
}

export function getDefaultBatch(referenceDate: Date = new Date()): string {
  const target = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
  if (referenceDate.getDate() >= 20) {
    target.setMonth(target.getMonth() + 1);
  }
  return formatBatch(target.getFullYear(), target.getMonth() + 1);
}

export function tryParseBatchMonth(text?: string | null): { year: number; month: number } | null {
  if (!text?.trim()) return null;
  const raw = text.trim();

  const fullMatch = raw.match(/(?:th[aá]ng\s*)?(1[0-2]|0?[1-9])\s*[/\-]\s*(20\d{2})\b/i);
  if (fullMatch) {
    return {
      month: Number.parseInt(fullMatch[1]!, 10),
      year: Number.parseInt(fullMatch[2]!, 10),
    };
  }

  const revMatch = raw.match(/\b(20\d{2})\s*[/\-]\s*(1[0-2]|0?[1-9])\b/i);
  if (revMatch) {
    return {
      year: Number.parseInt(revMatch[1]!, 10),
      month: Number.parseInt(revMatch[2]!, 10),
    };
  }

  const monthOnly = raw.match(/th[aá]ng\s*(1[0-2]|0?[1-9])\b/i);
  if (monthOnly) {
    const month = Number.parseInt(monthOnly[1]!, 10);
    const now = new Date();
    const year = month < now.getMonth() + 1 - 2 ? now.getFullYear() + 1 : now.getFullYear();
    return { year, month };
  }

  return null;
}

export function normalizeBatchLabel(raw?: string | null): string {
  if (!raw?.trim()) return '';
  const parsed = tryParseBatchMonth(raw);
  if (parsed) return formatBatch(parsed.year, parsed.month);
  return raw.trim();
}

export function buildBatchOptions(
  existingBatches?: readonly (string | null | undefined)[],
  currentBatch?: string | null,
): string[] {
  const now = new Date();
  const anchor = new Date(now.getFullYear(), now.getMonth(), 1);
  const seen = new Map<string, string>();

  const add = (value?: string | null) => {
    const trimmed = value?.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) seen.set(key, trimmed);
  };

  for (let offset = -6; offset <= 18; offset += 1) {
    const dt = new Date(anchor.getFullYear(), anchor.getMonth() + offset, 1);
    add(formatBatch(dt.getFullYear(), dt.getMonth() + 1));
  }

  if (existingBatches) {
    for (const raw of existingBatches) {
      if (raw?.trim()) add(normalizeBatchLabel(raw));
    }
  }
  if (currentBatch?.trim()) {
    add(normalizeBatchLabel(currentBatch));
  }

  return [...seen.values()].sort((a, b) => {
    const pa = tryParseBatchMonth(a);
    const pb = tryParseBatchMonth(b);
    const va = pa ? pa.year * 100 + pa.month : 0;
    const vb = pb ? pb.year * 100 + pb.month : 0;
    if (va !== vb) return vb - va;
    return a.localeCompare(b, 'vi');
  });
}

export function generateClassName(params: {
  subjectCode?: string | null;
  batch?: string | null;
  isTrial: boolean;
  classType: 'LIVE' | 'RECORDING';
  existingClasses: readonly CscaClassDto[];
  excludeClassId?: string;
}): string {
  const normalizedSubject = normalizeSubjectCode(params.subjectCode) ?? SUBJECT_ALL;
  const subjectOpt = getSubjectOption(normalizedSubject);
  const subjectPrefix = normalizedSubject === SUBJECT_ALL ? 'CSCA' : subjectOpt.classPrefix;
  const normalizedBatch = params.batch?.trim()
    ? normalizeBatchLabel(params.batch)
    : getDefaultBatch();
  const isRecording = !params.isTrial && params.classType === 'RECORDING';

  const modePrefix = params.isTrial ? 'Học thử ' : isRecording ? 'Record ' : '';

  const matching = params.existingClasses.filter((c) => {
    if (params.excludeClassId && c.id === params.excludeClassId) return false;
    const sameSubject = getEffectiveSubjectCode(c) === normalizedSubject;
    const sameBatch =
      normalizeBatchLabel(c.batch).toLowerCase() === normalizedBatch.toLowerCase();
    const clsTrial = c.isTrial || c.tuitionFee <= 0;
    const sameTrial = clsTrial === params.isTrial;
    const sameRecord = !clsTrial && (c.classType.toUpperCase() === 'RECORDING') === isRecording;
    return sameSubject && sameBatch && sameTrial && (params.isTrial || sameRecord);
  });

  let maxNum = 0;
  for (const cls of matching) {
    const m = cls.name.match(/l[ơớởỡợo]p\s*0*(\d+)\b/i);
    if (m) {
      const parsed = Number.parseInt(m[1]!, 10);
      if (parsed > maxNum) maxNum = parsed;
    }
  }
  const nextNumber = Math.max(maxNum + 1, matching.length + 1);
  return `${modePrefix}${subjectPrefix} - ${normalizedBatch} - Lớp ${String(nextNumber).padStart(2, '0')}`;
}

export function generateCourseTitle(
  courseKind: 'LIVE' | 'RECORD' | 'TRIAL' | 'COMBO',
  subjectCode?: string | null,
  batch?: string | null,
): string {
  const normalized = normalizeSubjectCode(subjectCode);
  const subjectLabel =
    !normalized || normalized === SUBJECT_ALL ? null : getSubjectOption(normalized).label;
  const batchSuffix = batch?.trim() ? ` - ${normalizeBatchLabel(batch)}` : '';

  switch (courseKind) {
    case 'RECORD':
      return subjectLabel
        ? `Khóa Record ${subjectLabel} CSCA${batchSuffix}`
        : `Khóa Record Tổng hợp CSCA${batchSuffix}`;
    case 'TRIAL':
      return subjectLabel
        ? `Khóa Học thử ${subjectLabel} CSCA${batchSuffix}`
        : `Khóa Học thử CSCA${batchSuffix}`;
    case 'COMBO':
      return subjectLabel
        ? `Combo ${subjectLabel} CSCA${batchSuffix}`
        : `Combo Khóa học CSCA${batchSuffix}`;
    default:
      return subjectLabel
        ? `Khóa Live ${subjectLabel} CSCA${batchSuffix}`
        : `Khóa học CSCA${batchSuffix}`;
  }
}

export function generateCourseDescription(
  courseKind: 'LIVE' | 'RECORD' | 'TRIAL' | 'COMBO',
  subjectCode?: string | null,
  batch?: string | null,
): string {
  const normalized = normalizeSubjectCode(subjectCode);
  const subjectPart =
    !normalized || normalized === SUBJECT_ALL
      ? 'tổng hợp các môn CSCA'
      : `môn ${getSubjectOption(normalized).label}`;
  const batchPart = batch?.trim() ? `, đợt ${normalizeBatchLabel(batch)}` : '';

  switch (courseKind) {
    case 'RECORD':
      return `Khóa học video Record ${subjectPart}${batchPart}. Học viên chủ động xem lại bài giảng và tài liệu.`;
    case 'TRIAL':
      return `Khóa học thử miễn phí ${subjectPart}${batchPart} giúp học viên trải nghiệm phương pháp giảng dạy CSCA.`;
    case 'COMBO':
      return `Gói lộ trình Combo ${subjectPart}${batchPart} tối ưu chi phí và mục tiêu điểm số CSCA.`;
    default:
      return `Khóa học Live tương tác trực tiếp ${subjectPart}${batchPart} theo lịch cố định cùng giảng viên MOLY.`;
  }
}

/**
 * Maps common Vietnamese bank names / abbreviations to VietQR bank short-code / BIN
 * for instant QR generation via img.vietqr.io.
 */
const VIETQR_BANK_MAP: ReadonlyArray<[RegExp, string]> = [
  [/vietcombank|\bvcb\b/i, 'VCB'],
  [/techcombank|\btcb\b/i, 'TCB'],
  [/mbbank|\bmb\b|quan\s*doi/i, 'MB'],
  [/vietinbank|\bctg\b|\bicb\b/i, 'ICB'],
  [/\bbidv\b|dau\s*tu/i, 'BIDV'],
  [/agribank|\bvba\b/i, 'VBA'],
  [/\bacb\b|a\s*chau/i, 'ACB'],
  [/vpbank|\bvpb\b/i, 'VPB'],
  [/tpbank|\btpb\b|tien\s*phong/i, 'TPB'],
  [/sacombank|\bstb\b/i, 'STB'],
  [/hdbank|\bhdb\b/i, 'HDB'],
  [/vib\b|quoc\s*te/i, 'VIB'],
  [/shb\b|sai\s*gon\s*ha\s*noi/i, 'SHB'],
  [/ocb\b|phuong\s*dong/i, 'OCB'],
  [/msb\b|hang\s*hai/i, 'MSB'],
  [/seabank/i, 'SEAB'],
  [/eximbank|\beib\b/i, 'EIB'],
  [/lpbank|lien\s*viet/i, 'LPB'],
  [/nam\s*a|\bnab\b/i, 'NAB'],
  [/cake/i, 'CAKE'],
  [/timo/i, 'TIMO'],
];

export function resolveVietQrBankId(bankName?: string | null): string | null {
  if (!bankName?.trim()) return null;
  const cleaned = bankName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
  for (const [pattern, code] of VIETQR_BANK_MAP) {
    if (pattern.test(cleaned)) return code;
  }
  const alnum = cleaned.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return alnum.length >= 2 && alnum.length <= 10 ? alnum : null;
}

export function buildVietQrImageUrl(params: {
  bankName?: string | null;
  accountNumber?: string | null;
  accountHolder?: string | null;
  amount: number;
  addInfo: string;
}): string | null {
  const bankId = resolveVietQrBankId(params.bankName);
  const accNo = params.accountNumber?.replace(/\s+/g, '');
  if (!bankId || !accNo) return null;

  const qs = new URLSearchParams();
  if (params.amount > 0) qs.set('amount', String(Math.round(params.amount)));
  if (params.addInfo.trim()) qs.set('addInfo', params.addInfo.trim().slice(0, 60));
  if (params.accountHolder?.trim()) qs.set('accountName', params.accountHolder.trim());
  return `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(accNo)}-compact2.png?${qs.toString()}`;
}
