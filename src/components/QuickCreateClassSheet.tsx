import { useEffect, useMemo, useState } from 'react';
import { bffApi } from '../lib/apiClient';
import {
  buildBatchOptions,
  CLASS_SUBJECT_OPTIONS,
  generateClassName,
  generateCourseDescription,
  generateCourseTitle,
  getDefaultBatch,
  SUBJECT_MATH,
} from '../lib/cscaCatalog';
import { formatMoneyInput, parseMoneyInput } from '../lib/tuition';
import type { CourseDto, CscaClassDto } from '../types/api';

interface Props {
  courses: CourseDto[];
  liveClasses: CscaClassDto[];
  existingClasses?: CscaClassDto[];
  canCreateCourse: boolean;
  canCreateClass: boolean;
  onClose: () => void;
  onClassCreated: (created: CscaClassDto) => void;
  onCourseCreated: (created: CourseDto) => void;
}

export function QuickCreateClassSheet({
  courses,
  liveClasses,
  existingClasses = [],
  canCreateCourse,
  canCreateClass,
  onClose,
  onClassCreated,
  onCourseCreated,
}: Props) {
  const [mode, setMode] = useState<'class' | 'course'>(canCreateClass ? 'class' : 'course');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const defaultBatch = useMemo(() => getDefaultBatch(), []);
  const batchOptions = useMemo(
    () =>
      buildBatchOptions(
        existingClasses.map((c) => c.batch),
        defaultBatch,
      ),
    [existingClasses, defaultBatch],
  );

  // Smart Course fields
  const [courseKind, setCourseKind] = useState<'LIVE' | 'RECORD' | 'TRIAL' | 'COMBO'>('LIVE');
  const [courseSubject, setCourseSubject] = useState<string>(SUBJECT_MATH);
  const [courseBatch, setCourseBatch] = useState<string>(defaultBatch);
  const [courseTitle, setCourseTitle] = useState<string>(() =>
    generateCourseTitle('LIVE', SUBJECT_MATH, defaultBatch),
  );
  const [coursePriceText, setCoursePriceText] = useState('0');
  const [courseDesc, setCourseDesc] = useState<string>(() =>
    generateCourseDescription('LIVE', SUBJECT_MATH, defaultBatch),
  );
  const [courseManualTitle, setCourseManualTitle] = useState(false);

  // Smart Class fields
  const [courseId, setCourseId] = useState<string>(courses[0]?.id ?? '');
  const [subjectCode, setSubjectCode] = useState<string>(SUBJECT_MATH);
  const [code, setCode] = useState('');
  const [batch, setBatch] = useState<string>(defaultBatch);
  const [classType, setClassType] = useState<'LIVE' | 'RECORDING'>('LIVE');
  const [recordingMode, setRecordingMode] = useState<'MIRROR' | 'INDEPENDENT'>('MIRROR');
  const [sourceClassId, setSourceClassId] = useState<string>(liveClasses[0]?.id ?? '');
  const [isTrial, setIsTrial] = useState(false);
  const [name, setName] = useState<string>(() =>
    generateClassName({
      subjectCode: SUBJECT_MATH,
      batch: defaultBatch,
      isTrial: false,
      classType: 'LIVE',
      existingClasses,
    }),
  );
  const [manualName, setManualName] = useState(false);
  const [schedule, setSchedule] = useState('');
  const [tuitionText, setTuitionText] = useState(() =>
    courses[0]?.price ? formatMoneyInput(courses[0].price) : '0',
  );
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    if (!courseId && courses[0]?.id) {
      setCourseId(courses[0].id);
      if (courses[0].price > 0 && parseMoneyInput(tuitionText) === 0) {
        setTuitionText(formatMoneyInput(courses[0].price));
      }
    }
  }, [courseId, courses, tuitionText]);

  // Auto-update class name whenever subject/batch/type/trial changes unless manually edited
  useEffect(() => {
    if (!manualName) {
      setName(
        generateClassName({
          subjectCode,
          batch,
          isTrial,
          classType,
          existingClasses,
        }),
      );
    }
  }, [subjectCode, batch, isTrial, classType, existingClasses, manualName]);

  // Auto-update smart course title/description
  useEffect(() => {
    if (!courseManualTitle) {
      setCourseTitle(generateCourseTitle(courseKind, courseSubject, courseBatch));
      setCourseDesc(generateCourseDescription(courseKind, courseSubject, courseBatch));
    }
  }, [courseKind, courseSubject, courseBatch, courseManualTitle]);

  useEffect(() => {
    if (mode === 'class' && !code && canCreateClass) {
      bffApi
        .getNextClassCode()
        .then((nextCode) => {
          if (nextCode) setCode(nextCode);
        })
        .catch(() => {
          // Allow manual entry if auto-code fails
        });
    }
  }, [mode, code, canCreateClass]);

  const handleCourseSelectChange = (nextCourseId: string) => {
    setCourseId(nextCourseId);
    const chosen = courses.find((c) => c.id === nextCourseId);
    if (chosen && chosen.price > 0 && !isTrial) {
      setTuitionText(formatMoneyInput(chosen.price));
    }
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!courseTitle.trim()) {
      setError('Vui lòng nhập tên khóa học.');
      return;
    }
    const price = courseKind === 'TRIAL' ? 0 : parseMoneyInput(coursePriceText);
    setSaving(true);
    try {
      const created = await bffApi.createCourse({
        title: courseTitle.trim(),
        price,
        description: courseDesc.trim() || null,
        status: 'Published',
      });
      onCourseCreated(created);
      setCourseId(created.id);
      if (price > 0) setTuitionText(formatMoneyInput(price));
      setSubjectCode(courseSubject);
      setBatch(courseBatch);
      setCourseManualTitle(false);
      if (canCreateClass) {
        setMode('class');
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo khóa học.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!code.trim() || !name.trim()) {
      setError('Vui lòng nhập mã lớp và tên lớp.');
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      setError('Ngày kết thúc không được trước ngày bắt đầu.');
      return;
    }
    const fee = isTrial ? 0 : parseMoneyInput(tuitionText);
    if (classType === 'RECORDING') {
      if (isTrial) {
        setError('Lớp Record không thể là lớp học thử.');
        return;
      }
      if (fee <= 0) {
        setError('Lớp Record phải có học phí lớn hơn 0.');
        return;
      }
      if (recordingMode === 'MIRROR' && !sourceClassId) {
        setError('Lớp Record kế thừa bắt buộc chọn lớp LIVE nguồn.');
        return;
      }
    }

    setSaving(true);
    try {
      const created = await bffApi.createClass({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        batch: batch.trim(),
        schedule: schedule.trim(),
        tuitionFee: fee,
        isTrial: classType === 'RECORDING' ? false : isTrial,
        classType,
        recordingContentMode: classType === 'RECORDING' ? recordingMode : null,
        sourceClassId:
          classType === 'RECORDING' && recordingMode === 'MIRROR' ? sourceClassId || null : null,
        courseId: courseId || null,
        molySubjectCode: subjectCode || null,
        startDate: startDate ? `${startDate}T00:00:00Z` : null,
        endDate: endDate ? `${endDate}T00:00:00Z` : null,
        status: 'Active',
      });
      onClassCreated(created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo lớp học.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Tạo lớp hoặc khóa mới">
      <div className="sheet">
        <div className="sheet__handle" aria-hidden="true" />
        <div className="header-row">
          <h2 className="page-title" style={{ fontSize: 19 }}>
            {mode === 'class' ? 'Tạo lớp thông minh' : 'Tạo khóa học thông minh'}
          </h2>
          <button type="button" className="text-link-btn" onClick={onClose}>
            Đóng
          </button>
        </div>

        {canCreateClass && canCreateCourse && (
          <div className="chip-row">
            <button
              type="button"
              className={`chip chip--sm ${mode === 'class' ? 'chip--active' : ''}`}
              onClick={() => {
                setError(null);
                setMode('class');
              }}
            >
              Lớp CSCA
            </button>
            <button
              type="button"
              className={`chip chip--sm ${mode === 'course' ? 'chip--active' : ''}`}
              onClick={() => {
                setError(null);
                setMode('course');
              }}
            >
              + Khóa học mới
            </button>
          </div>
        )}

        {error && (
          <div className="alert alert--danger" role="alert">
            {error}
          </div>
        )}

        {mode === 'course' ? (
          <form onSubmit={handleSaveCourse} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="row-2">
              <label className="field">
                <span className="field__label">Loại khóa</span>
                <select
                  className="field__select"
                  value={courseKind}
                  onChange={(e) => {
                    setCourseKind(e.target.value as 'LIVE' | 'RECORD' | 'TRIAL' | 'COMBO');
                    setCourseManualTitle(false);
                  }}
                >
                  <option value="LIVE">Khóa Live</option>
                  <option value="RECORD">Khóa Record</option>
                  <option value="TRIAL">Khóa Học thử</option>
                  <option value="COMBO">Combo trọn gói</option>
                </select>
              </label>
              <label className="field">
                <span className="field__label">Môn học</span>
                <select
                  className="field__select"
                  value={courseSubject}
                  onChange={(e) => {
                    setCourseSubject(e.target.value);
                    setCourseManualTitle(false);
                  }}
                >
                  {CLASS_SUBJECT_OPTIONS.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="row-2">
              <label className="field">
                <span className="field__label">Đợt tự động (Tháng/Năm)</span>
                <select
                  className="field__select"
                  value={courseBatch}
                  onChange={(e) => {
                    setCourseBatch(e.target.value);
                    setCourseManualTitle(false);
                  }}
                >
                  {batchOptions.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field__label">Giá niêm yết (VNĐ)</span>
                <input
                  className="field__input"
                  inputMode="numeric"
                  disabled={courseKind === 'TRIAL'}
                  value={courseKind === 'TRIAL' ? '0' : coursePriceText}
                  onChange={(e) => setCoursePriceText(formatMoneyInput(parseMoneyInput(e.target.value)))}
                />
              </label>
            </div>

            <label className="field">
              <span className="field__label">Tên khóa học (tự gợi ý) *</span>
              <input
                className="field__input"
                value={courseTitle}
                onChange={(e) => {
                  setCourseTitle(e.target.value);
                  setCourseManualTitle(true);
                }}
                placeholder="Nhập tên khóa học"
                required
              />
            </label>
            <label className="field">
              <span className="field__label">Mô tả</span>
              <textarea
                className="field__textarea"
                value={courseDesc}
                onChange={(e) => {
                  setCourseDesc(e.target.value);
                  setCourseManualTitle(true);
                }}
                placeholder="Ghi chú ngắn về chương trình"
              />
            </label>
            <button type="submit" className="btn btn--primary btn--full" disabled={saving}>
              {saving ? 'Đang tạo khóa...' : 'Tạo khóa học'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSaveClass} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="row-2">
              <label className="field">
                <span className="field__label">Môn học *</span>
                <select
                  className="field__select"
                  value={subjectCode}
                  onChange={(e) => {
                    setSubjectCode(e.target.value);
                    setManualName(false);
                  }}
                >
                  {CLASS_SUBJECT_OPTIONS.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field__label">Đợt tuyển sinh (tự động) *</span>
                <select
                  className="field__select"
                  value={batch}
                  onChange={(e) => {
                    setBatch(e.target.value);
                    setManualName(false);
                  }}
                >
                  {batchOptions.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="field">
              <span className="field__label">Khóa học</span>
              <select
                className="field__select"
                value={courseId}
                onChange={(e) => handleCourseSelectChange(e.target.value)}
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>

            <div className="chip-row">
              <button
                type="button"
                className={`chip chip--sm ${classType === 'LIVE' ? 'chip--active' : ''}`}
                onClick={() => {
                  setClassType('LIVE');
                  setManualName(false);
                }}
              >
                LIVE
              </button>
              <button
                type="button"
                className={`chip chip--sm ${classType === 'RECORDING' ? 'chip--active' : ''}`}
                onClick={() => {
                  setClassType('RECORDING');
                  setIsTrial(false);
                  setManualName(false);
                }}
              >
                RECORDING
              </button>
              {classType === 'LIVE' && (
                <button
                  type="button"
                  className={`chip chip--sm ${isTrial ? 'chip--preset-active' : ''}`}
                  onClick={() => {
                    setIsTrial((v) => !v);
                    setManualName(false);
                  }}
                >
                  {isTrial ? '✓ Lớp học thử (0 ₫)' : 'Lớp học thử (0 ₫)'}
                </button>
              )}
            </div>

            {classType === 'RECORDING' && (
              <>
                <div className="chip-row">
                  <button
                    type="button"
                    className={`chip chip--sm ${recordingMode === 'MIRROR' ? 'chip--preset-active' : ''}`}
                    onClick={() => setRecordingMode('MIRROR')}
                  >
                    Record kế thừa LIVE
                  </button>
                  <button
                    type="button"
                    className={`chip chip--sm ${recordingMode === 'INDEPENDENT' ? 'chip--preset-active' : ''}`}
                    onClick={() => setRecordingMode('INDEPENDENT')}
                  >
                    Video độc lập
                  </button>
                </div>
                {recordingMode === 'MIRROR' && (
                  <label className="field">
                    <span className="field__label">Lớp LIVE nguồn *</span>
                    <select
                      className="field__select"
                      value={sourceClassId}
                      onChange={(e) => setSourceClassId(e.target.value)}
                    >
                      <option value="">-- Chọn lớp LIVE nguồn --</option>
                      {liveClasses.map((lc) => (
                        <option key={lc.id} value={lc.id}>
                          {lc.code} · {lc.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}

            <div className="row-2">
              <label className="field">
                <span className="field__label">Mã lớp (tự sinh) *</span>
                <input
                  className="field__input"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="CSCA-2026-xx"
                  required
                />
              </label>
              <label className="field">
                <span className="field__label">Học phí lớp (VNĐ)</span>
                <input
                  className="field__input"
                  inputMode="numeric"
                  disabled={isTrial}
                  value={isTrial ? '0' : tuitionText}
                  onChange={(e) => setTuitionText(formatMoneyInput(parseMoneyInput(e.target.value)))}
                />
              </label>
            </div>

            <label className="field">
              <div className="header-row">
                <span className="field__label">Tên lớp (tự sinh theo môn &amp; đợt) *</span>
                {manualName && (
                  <button
                    type="button"
                    className="text-link-btn"
                    style={{ padding: 0, fontSize: 12 }}
                    onClick={() => setManualName(false)}
                  >
                    Tự điền lại
                  </button>
                )}
              </div>
              <input
                className="field__input"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setManualName(true);
                }}
                placeholder="Nhập tên lớp"
                required
              />
            </label>

            <label className="field">
              <span className="field__label">Mô tả lịch học</span>
              <input
                className="field__input"
                value={schedule}
                onChange={(e) => setSchedule(e.target.value)}
                placeholder="VD: T3, T5 (19:30 - 21:30)"
              />
            </label>

            <div className="row-2">
              <label className="field">
                <span className="field__label">Ngày bắt đầu</span>
                <input
                  className="field__input"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field__label">Ngày kết thúc</span>
                <input
                  className="field__input"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </label>
            </div>

            <button type="submit" className="btn btn--primary btn--full" disabled={saving}>
              {saving ? 'Đang tạo lớp...' : 'Tạo lớp học'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
