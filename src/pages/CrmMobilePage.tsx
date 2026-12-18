import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BottomNav } from '../components/BottomNav';
import { bffApi } from '../lib/apiClient';
import { formatVnd } from '../lib/tuition';
import {
  CRM_ACTIVITY_TYPES,
  CRM_INTEREST_TYPES,
  CRM_LEAD_SOURCES,
  type CrmLeadDto,
} from '../types/api';

const STAGE_FILTERS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'dueToday', label: 'Cần gọi hôm nay' },
  { key: 'New', label: 'Mới' },
  { key: 'Contacted', label: 'Đang tư vấn' },
  { key: 'TrialScheduled', label: 'Học thử' },
  { key: 'Quoted', label: 'Báo giá' },
  { key: 'Won', label: 'Chốt' },
] as const;

const STAGE_LABELS: Record<string, string> = {
  New: 'Mới',
  Contacted: 'Đang tư vấn',
  TrialScheduled: 'Học thử',
  Quoted: 'Báo giá',
  Won: 'Chốt thành công',
  Lost: 'Thất bại',
};

const NEXT_STAGE: Record<string, string | null> = {
  New: 'Contacted',
  Contacted: 'TrialScheduled',
  TrialScheduled: 'Quoted',
  Quoted: 'Won',
  Won: null,
  Lost: null,
};

export default function CrmMobilePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [activeLeadForLog, setActiveLeadForLog] = useState<CrmLeadDto | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create Lead form state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [source, setSource] = useState<string>('Facebook');
  const [interestType, setInterestType] = useState<string>('CSCA_CLASS');
  const [subjectCode, setSubjectCode] = useState('');
  const [estimatedValue, setEstimatedValue] = useState('6500000');
  const [notes, setNotes] = useState('');

  // Activity Log form state
  const [activityType, setActivityType] = useState<string>('Call');
  const [activityContent, setActivityContent] = useState('');

  const leadsQuery = useQuery({
    queryKey: ['crm-leads', filter, search],
    queryFn: () =>
      bffApi.getCrmLeads({
        stage: filter !== 'all' && filter !== 'dueToday' ? filter : undefined,
        followUpTodayOnly: filter === 'dueToday',
        search: search.trim() || undefined,
        pageSize: 80,
      }),
    staleTime: 15_000,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      bffApi.createCrmLead({
        fullName: fullName.trim(),
        phone: phone.trim() || null,
        email: email.trim() || null,
        source,
        interestType,
        interestedSubjectCode: subjectCode.trim() || null,
        estimatedValue: Number(estimatedValue) || 0,
        notes: notes.trim() || null,
        businessSegment: interestType === 'FASHION_ORDER' ? 'FASHION' : 'TECHNOLOGY_EDUCATION',
      }),
    onSuccess: (created) => {
      setShowCreate(false);
      setFullName('');
      setPhone('');
      setEmail('');
      setSubjectCode('');
      setNotes('');
      setFeedback(`Đã thêm Lead ${created.leadCode} — ${created.fullName}`);
      void qc.invalidateQueries({ queryKey: ['crm-leads'] });
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  const stageMutation = useMutation({
    mutationFn: ({ id, nextStage }: { id: string; nextStage: string }) =>
      bffApi.updateCrmLeadStage(id, { stage: nextStage, note: 'Cập nhật nhanh từ Mobile PWA' }),
    onSuccess: (updated) => {
      setFeedback(`Đã chuyển ${updated.fullName} → ${STAGE_LABELS[updated.stage] || updated.stage}`);
      void qc.invalidateQueries({ queryKey: ['crm-leads'] });
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  const logMutation = useMutation({
    mutationFn: () => {
      if (!activeLeadForLog) throw new Error('Chưa chọn Lead.');
      return bffApi.addCrmLeadActivity(activeLeadForLog.id, {
        activityType,
        content: activityContent.trim(),
      });
    },
    onSuccess: () => {
      setActiveLeadForLog(null);
      setActivityContent('');
      setFeedback('Đã lưu lịch sử chăm sóc khách hàng.');
      void qc.invalidateQueries({ queryKey: ['crm-leads'] });
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  const leads = leadsQuery.data?.items ?? [];

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar__title-wrap">
          <button type="button" className="text-link-btn" onClick={() => navigate('/')}>
            ← Tổng quan
          </button>
          <h1 className="app-topbar__title">CRM · Khách tiềm năng</h1>
        </div>
        <button
          type="button"
          className="btn btn--primary btn--sm"
          onClick={() => setShowCreate((v) => !v)}
        >
          {showCreate ? 'Đóng' : '+ Thêm Lead'}
        </button>
      </header>

      <main className="page-content">
        {feedback && (
          <div className="card" style={{ padding: '10px 12px', fontSize: 13 }}>
            <span>{feedback}</span>
          </div>
        )}

        {/* QUICK CREATE LEAD FORM */}
        {showCreate && (
          <section className="card" style={{ gap: 10 }}>
            <h2 className="card-title">Thêm khách tiềm năng mới</h2>
            <input
              className="input"
              placeholder="Họ và tên khách hàng *"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input
                className="input"
                placeholder="Số điện thoại"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <input
                className="input"
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <select className="input" value={source} onChange={(e) => setSource(e.target.value)}>
                {CRM_LEAD_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    Nguồn: {s}
                  </option>
                ))}
              </select>
              <select
                className="input"
                value={interestType}
                onChange={(e) => setInterestType(e.target.value)}
              >
                {CRM_INTEREST_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input
                className="input"
                placeholder="Môn học / SP (VD: TOAN)"
                value={subjectCode}
                onChange={(e) => setSubjectCode(e.target.value)}
              />
              <input
                className="input"
                type="number"
                placeholder="Giá trị dự kiến (VND)"
                value={estimatedValue}
                onChange={(e) => setEstimatedValue(e.target.value)}
              />
            </div>
            <textarea
              className="input"
              rows={2}
              placeholder="Ghi chú nhu cầu khách hàng..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <button
              type="button"
              className="btn btn--primary"
              disabled={!fullName.trim() || createMutation.isPending}
              onClick={() => createMutation.mutate()}
            >
              {createMutation.isPending ? 'Đang lưu...' : 'Lưu khách tiềm năng'}
            </button>
          </section>
        )}

        {/* LOG ACTIVITY PANEL */}
        {activeLeadForLog && (
          <section className="card" style={{ gap: 10 }}>
            <div className="card-heading">
              <h2 className="card-title">Ghi chăm sóc · {activeLeadForLog.fullName}</h2>
              <button
                type="button"
                className="text-link-btn"
                onClick={() => setActiveLeadForLog(null)}
              >
                Hủy
              </button>
            </div>
            <select
              className="input"
              value={activityType}
              onChange={(e) => setActivityType(e.target.value)}
            >
              {CRM_ACTIVITY_TYPES.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
            <textarea
              className="input"
              rows={3}
              placeholder="Nội dung trao đổi / phản hồi của khách..."
              value={activityContent}
              onChange={(e) => setActivityContent(e.target.value)}
            />
            <button
              type="button"
              className="btn btn--primary"
              disabled={!activityContent.trim() || logMutation.isPending}
              onClick={() => logMutation.mutate()}
            >
              {logMutation.isPending ? 'Đang lưu...' : 'Lưu nhật ký tư vấn'}
            </button>
          </section>
        )}

        {/* SEARCH & FILTER CHIPS */}
        <section className="card" style={{ gap: 10 }}>
          <input
            className="input"
            placeholder="Tìm tên, SĐT, email, mã Lead..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {STAGE_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                className={`btn btn--sm ${filter === f.key ? 'btn--primary' : 'btn--secondary'}`}
                onClick={() => setFilter(f.key)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </section>

        {/* LEAD CARDS */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {leadsQuery.isLoading ? (
            <div className="card empty-state">Đang tải danh sách khách tiềm năng...</div>
          ) : leads.length === 0 ? (
            <div className="card empty-state">Chưa có Lead phù hợp với bộ lọc hiện tại.</div>
          ) : (
            leads.map((lead) => {
              const next = NEXT_STAGE[lead.stage] ?? null;
              return (
                <article key={lead.id} className="card" style={{ gap: 8 }}>
                  <div className="student-card__top">
                    <div>
                      <div className="student-card__name">
                        {lead.fullName}
                      </div>
                      <div className="student-card__meta">
                        {lead.leadCode} · {lead.source}
                        {lead.interestedSubjectCode ? ` · ${lead.interestedSubjectCode}` : ''}
                      </div>
                    </div>
                    <span className="pill">{STAGE_LABELS[lead.stage] || lead.stage}</span>
                  </div>

                  <div className="student-card__bottom">
                    <span className="student-card__meta">
                      {[lead.phone, lead.email].filter(Boolean).join(' · ') || 'Chưa có liên hệ'}
                    </span>
                    <span className="student-card__money" style={{ color: 'var(--moly-success)' }}>
                      {lead.estimatedValue > 0 ? formatVnd(lead.estimatedValue) : '—'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      style={{ flex: 1 }}
                      onClick={() => setActiveLeadForLog(lead)}
                    >
                      + Ghi chăm sóc
                    </button>
                    {next && (
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        style={{ flex: 1 }}
                        disabled={stageMutation.isPending}
                        onClick={() => stageMutation.mutate({ id: lead.id, nextStage: next })}
                      >
                        → {STAGE_LABELS[next]}
                      </button>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </section>
      </main>
      <BottomNav />
    </>
  );
}
