import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BottomNav } from '../components/BottomNav';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { bffApi } from '../lib/apiClient';
import { formatVnd } from '../lib/tuition';
import {
  PaymentStatus,
  PERMISSIONS,
  type InterviewCustomerDto,
  type PaymentStatusValue,
} from '../types/api';

type OpsTab = 'interview' | 'questions' | 'edtech' | 'internal';

export default function OperationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();

  const canViewInterview = hasPermission(PERMISSIONS.InterviewCustomersView);
  const canManageInterview = hasPermission(PERMISSIONS.InterviewCustomersManage);
  const canViewQuestions = hasPermission(PERMISSIONS.QuestionsView);
  const canManageQuestions = hasPermission(PERMISSIONS.QuestionsManage);
  const canPublishQuestions = hasPermission(PERMISSIONS.QuestionsPublish);
  const canViewEdTech = hasPermission(PERMISSIONS.EdTechCustomersView);
  const canViewInternalCust = hasPermission(PERMISSIONS.InternalCustomersView);
  const canManageInternalCust = hasPermission(PERMISSIONS.InternalCustomersManage);
  const canViewInternalRes = hasPermission(PERMISSIONS.InternalResourcesView);
  const canManageInternalRes = hasPermission(PERMISSIONS.InternalResourcesManage);

  const availableTabs: Array<{ id: OpsTab; label: string }> = useMemo(() => {
    const list: Array<{ id: OpsTab; label: string }> = [];
    if (canViewInterview) list.push({ id: 'interview', label: 'Interview' });
    if (canViewQuestions) list.push({ id: 'questions', label: 'Câu hỏi' });
    if (canViewEdTech) list.push({ id: 'edtech', label: 'EdTech' });
    if (canViewInternalCust || canViewInternalRes) list.push({ id: 'internal', label: 'Nội bộ' });
    return list;
  }, [canViewInterview, canViewQuestions, canViewEdTech, canViewInternalCust, canViewInternalRes]);

  const [tab, setTab] = useState<OpsTab>(() => availableTabs[0]?.id ?? 'interview');
  const [search, setSearch] = useState('');
  const [edtechMode, setEdtechMode] = useState<'customers' | 'subscriptions'>('customers');
  const [internalMode, setInternalMode] = useState<'customers' | 'resources'>('customers');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);

  // Interview sheet state
  const [ivSheetOpen, setIvSheetOpen] = useState(false);
  const [editingIv, setEditingIv] = useState<InterviewCustomerDto | null>(null);
  const [ivName, setIvName] = useState('');
  const [ivEmail, setIvEmail] = useState('');
  const [ivPhone, setIvPhone] = useState('');
  const [ivPkg, setIvPkg] = useState('Mock Interview 1-1');
  const [ivSessions, setIvSessions] = useState('1');
  const [ivPaid, setIvPaid] = useState('0');
  const [ivStatus, setIvStatus] = useState<PaymentStatusValue>(PaymentStatus.Paid);

  // Question sheet state
  const [qSheetOpen, setQSheetOpen] = useState(false);
  const [qBank, setQBank] = useState('CSCA');
  const [qSubject, setQSubject] = useState('Toán');
  const [qDifficulty, setQDifficulty] = useState('Medium');
  const [qContent, setQContent] = useState('');
  const [qChoiceA, setQChoiceA] = useState('');
  const [qChoiceB, setQChoiceB] = useState('');
  const [qCorrect, setQCorrect] = useState<'A' | 'B'>('A');

  // Internal Customer/Resource sheet state
  const [intCustSheet, setIntCustSheet] = useState(false);
  const [icCode, setIcCode] = useState('');
  const [icName, setIcName] = useState('');
  const [icPhone, setIcPhone] = useState('');
  const [icEmail, setIcEmail] = useState('');
  const [icNotes, setIcNotes] = useState('');

  const [intResSheet, setIntResSheet] = useState(false);
  const [irCode, setIrCode] = useState('');
  const [irTitle, setIrTitle] = useState('');
  const [irType, setIrType] = useState('DOCUMENT');
  const [irUri, setIrUri] = useState('');
  const [irNotes, setIrNotes] = useState('');

  const interviewQuery = useQuery({
    queryKey: ['interview-customers'],
    queryFn: () => bffApi.getInterviewCustomers({ pageSize: 100 }),
    enabled: canViewInterview && tab === 'interview',
    staleTime: 20_000,
  });

  const interviewSummaryQuery = useQuery({
    queryKey: ['interview-summary'],
    queryFn: () => bffApi.getInterviewFinancialSummary(),
    enabled: canViewInterview && tab === 'interview',
    staleTime: 20_000,
  });

  const questionsQuery = useQuery({
    queryKey: ['edtech-questions'],
    queryFn: () => bffApi.getQuestions({ pageSize: 50 }),
    enabled: canViewQuestions && tab === 'questions',
    staleTime: 20_000,
  });

  const edtechCustomersQuery = useQuery({
    queryKey: ['edtech-customers'],
    queryFn: () => bffApi.getEdTechCustomers(),
    enabled: canViewEdTech && tab === 'edtech' && edtechMode === 'customers',
    staleTime: 20_000,
  });

  const edtechSubsQuery = useQuery({
    queryKey: ['edtech-subscriptions'],
    queryFn: () => bffApi.getEdTechSubscriptions(),
    enabled: canViewEdTech && tab === 'edtech' && edtechMode === 'subscriptions',
    staleTime: 20_000,
  });

  const internalCustomersQuery = useQuery({
    queryKey: ['internal-customers'],
    queryFn: () => bffApi.getInternalCustomers('cong-nghe-giao-duc'),
    enabled: canViewInternalCust && tab === 'internal' && internalMode === 'customers',
    staleTime: 20_000,
  });

  const internalResourcesQuery = useQuery({
    queryKey: ['internal-resources'],
    queryFn: () => bffApi.getInternalResources('cong-nghe-giao-duc'),
    enabled: canViewInternalRes && tab === 'internal' && internalMode === 'resources',
    staleTime: 20_000,
  });

  const q = search.trim().toLowerCase();

  const openInterviewCreate = () => {
    setEditingIv(null);
    setIvName('');
    setIvEmail('');
    setIvPhone('');
    setIvPkg('Mock Interview 1-1');
    setIvSessions('1');
    setIvPaid('0');
    setIvStatus(PaymentStatus.Paid);
    setIvSheetOpen(true);
  };

  const openInterviewEdit = (c: InterviewCustomerDto) => {
    setEditingIv(c);
    setIvName(c.fullName);
    setIvEmail(c.email);
    setIvPhone(c.phone ?? '');
    setIvPkg(c.packageName);
    setIvSessions(String(c.sessionCount));
    setIvPaid(String(c.paidAmount));
    setIvStatus(c.status);
    setIvSheetOpen(true);
  };

  const handleSaveInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ivName.trim() || !ivEmail.trim() || !ivPkg.trim()) {
      setBanner({ type: 'danger', text: 'Vui lòng điền họ tên, email và tên gói Interview.' });
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      const payload = {
        fullName: ivName.trim(),
        email: ivEmail.trim(),
        phone: ivPhone.trim() || null,
        packageName: ivPkg.trim(),
        sessionCount: Math.max(1, Number(ivSessions || '1')),
        paidAmount: Math.max(0, Number(ivPaid || '0')),
        status: ivStatus,
      };
      if (editingIv) {
        await bffApi.updateInterviewCustomer(editingIv.id, payload);
        setBanner({ type: 'success', text: `Đã cập nhật khách hàng ${payload.fullName}.` });
      } else {
        await bffApi.createInterviewCustomer(payload);
        setBanner({ type: 'success', text: `Đã thêm khách hàng Interview ${payload.fullName}.` });
      }
      setIvSheetOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['interview-customers'] }),
        queryClient.invalidateQueries({ queryKey: ['interview-summary'] }),
      ]);
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Lưu khách Interview thất bại.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qContent.trim() || !qChoiceA.trim() || !qChoiceB.trim()) {
      setBanner({ type: 'danger', text: 'Nhập nội dung câu hỏi và ít nhất 2 phương án A, B.' });
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      await bffApi.createQuestion({
        bankName: qBank.trim() || 'CSCA',
        subjectName: qSubject.trim() || null,
        difficultyLevel: qDifficulty,
        contentHtml: qContent.trim(),
        choices: [
          { label: 'A', contentHtml: qChoiceA.trim(), isCorrect: qCorrect === 'A', orderIndex: 0 },
          { label: 'B', contentHtml: qChoiceB.trim(), isCorrect: qCorrect === 'B', orderIndex: 1 },
        ],
      });
      setQSheetOpen(false);
      setQContent('');
      setQChoiceA('');
      setQChoiceB('');
      setBanner({ type: 'success', text: 'Đã thêm câu hỏi mới vào ngân hàng đề.' });
      await queryClient.invalidateQueries({ queryKey: ['edtech-questions'] });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Tạo câu hỏi thất bại.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePublishQuestion = async (versionId: string) => {
    setBusy(true);
    setBanner(null);
    try {
      await bffApi.publishQuestionVersion(versionId);
      setBanner({ type: 'success', text: 'Đã xuất bản phiên bản câu hỏi.' });
      await queryClient.invalidateQueries({ queryKey: ['edtech-questions'] });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Xuất bản câu hỏi thất bại.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveInternalCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!icCode.trim() || !icName.trim()) {
      setBanner({ type: 'danger', text: 'Vui lòng nhập mã và tên khách hàng nội bộ.' });
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      await bffApi.createInternalCustomer({
        code: icCode.trim(),
        name: icName.trim(),
        phone: icPhone.trim() || null,
        email: icEmail.trim() || null,
        status: 'ACTIVE',
        notes: icNotes.trim() || null,
      });
      setIntCustSheet(false);
      setIcCode('');
      setIcName('');
      setIcPhone('');
      setIcEmail('');
      setIcNotes('');
      setBanner({ type: 'success', text: 'Đã tạo khách hàng nội bộ.' });
      await queryClient.invalidateQueries({ queryKey: ['internal-customers'] });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Tạo khách nội bộ thất bại.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveInternalResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!irCode.trim() || !irTitle.trim() || !irUri.trim()) {
      setBanner({ type: 'danger', text: 'Vui lòng nhập mã, tiêu đề và đường dẫn tài liệu.' });
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      await bffApi.createInternalResource({
        code: irCode.trim(),
        title: irTitle.trim(),
        resourceType: irType,
        storageUri: irUri.trim(),
        status: 'PUBLISHED',
        notes: irNotes.trim() || null,
      });
      setIntResSheet(false);
      setIrCode('');
      setIrTitle('');
      setIrUri('');
      setIrNotes('');
      setBanner({ type: 'success', text: 'Đã lưu metadata tài liệu nội bộ.' });
      await queryClient.invalidateQueries({ queryKey: ['internal-resources'] });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Lưu tài liệu nội bộ thất bại.',
      });
    } finally {
      setBusy(false);
    }
  };

  const interviewItems = (interviewQuery.data?.items ?? []).filter(
    (c) =>
      !q ||
      c.fullName.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      c.packageName.toLowerCase().includes(q),
  );

  const questionItems = (questionsQuery.data?.items ?? []).filter(
    (item) =>
      !q ||
      item.contentHtml.toLowerCase().includes(q) ||
      item.bankName.toLowerCase().includes(q) ||
      (item.subjectName || '').toLowerCase().includes(q),
  );

  const edtechCustomers = (edtechCustomersQuery.data?.items ?? []).filter(
    (c) => !q || c.fullName.toLowerCase().includes(q) || c.email.toLowerCase().includes(q),
  );

  const edtechSubs = (edtechSubsQuery.data?.items ?? []).filter(
    (s) => !q || s.customerName.toLowerCase().includes(q) || s.packageName.toLowerCase().includes(q),
  );

  const internalCustomers = (internalCustomersQuery.data?.items ?? []).filter(
    (c) => !q || c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q),
  );

  const internalResources = (internalResourcesQuery.data?.items ?? []).filter(
    (r) => !q || r.title.toLowerCase().includes(q) || r.code.toLowerCase().includes(q),
  );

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
            <div className="eyebrow">08 · EDTECH · INTERVIEW · NỘI BỘ</div>
            <h1 className="app-topbar__title">Vận hành học vụ & nội bộ</h1>
          </div>
        </div>
        {tab === 'interview' && canManageInterview && (
          <button type="button" className="btn btn--primary btn--sm" onClick={openInterviewCreate}>
            + Khách
          </button>
        )}
        {tab === 'questions' && canManageQuestions && (
          <button type="button" className="btn btn--primary btn--sm" onClick={() => setQSheetOpen(true)}>
            + Câu hỏi
          </button>
        )}
        {tab === 'internal' && internalMode === 'customers' && canManageInternalCust && (
          <button type="button" className="btn btn--primary btn--sm" onClick={() => setIntCustSheet(true)}>
            + Khách
          </button>
        )}
        {tab === 'internal' && internalMode === 'resources' && canManageInternalRes && (
          <button type="button" className="btn btn--primary btn--sm" onClick={() => setIntResSheet(true)}>
            + Tài liệu
          </button>
        )}
      </header>

      <main className="page-content">
        {availableTabs.length === 0 ? (
          <div className="alert alert--warning">
            Tài khoản hiện tại chưa được cấp quyền cho nhóm Interview, Ngân hàng câu hỏi, EdTech hoặc Nội bộ.
          </div>
        ) : (
          <>
            {banner && (
              <div className={`alert alert--${banner.type}`} role="status">
                {banner.text}
              </div>
            )}

            <div className="segmented-tabs" role="tablist" aria-label="Phân mục vận hành">
              {availableTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  className={`segmented-tabs__item ${tab === t.id ? 'segmented-tabs__item--active' : ''}`}
                  onClick={() => {
                    setTab(t.id);
                    setSearch('');
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <input
              type="search"
              className="field__input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm kiếm nhanh trong mục hiện tại..."
            />

            {/* TAB 1: INTERVIEW */}
            {tab === 'interview' && canViewInterview && (
              <>
                {interviewSummaryQuery.data && (
                  <section className="metric-grid">
                    <div className="metric-card">
                      <span className="metric-card__label">Khách Interview</span>
                      <span className="metric-card__value">
                        {interviewSummaryQuery.data.totalCustomers}
                      </span>
                      <span className="metric-card__sub">
                        {interviewSummaryQuery.data.paidCustomers} đã thanh toán
                      </span>
                    </div>
                    <div className="metric-card">
                      <span className="metric-card__label">Doanh thu Mock</span>
                      <span className="metric-card__value" style={{ fontSize: 16, color: 'var(--moly-brand)' }}>
                        {formatVnd(interviewSummaryQuery.data.totalRevenue)}
                      </span>
                    </div>
                  </section>
                )}

                {interviewQuery.isLoading ? (
                  <div className="card empty-state">Đang tải danh sách khách Interview...</div>
                ) : interviewItems.length === 0 ? (
                  <div className="card empty-state">Chưa có khách hàng Interview nào.</div>
                ) : (
                  <div className="list-stack">
                    {interviewItems.map((c) => (
                      <div key={c.id} className="card" style={{ padding: '12px 14px', gap: 6 }}>
                        <div className="header-row">
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 14.5 }}>{c.fullName}</div>
                            <div className="card__hint" style={{ marginTop: 2 }}>
                              {c.packageName} · {c.sessionCount} buổi · {c.email}
                            </div>
                          </div>
                          <StatusBadge status={c.status} />
                        </div>
                        <div className="header-row">
                          <span style={{ fontWeight: 700, color: 'var(--moly-brand)', fontSize: 13.5 }}>
                            {formatVnd(c.paidAmount)}
                          </span>
                          {canManageInterview && (
                            <button
                              type="button"
                              className="btn btn--ghost btn--sm"
                              onClick={() => openInterviewEdit(c)}
                            >
                              Sửa
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* TAB 2: QUESTION BANK */}
            {tab === 'questions' && canViewQuestions && (
              <>
                {questionsQuery.isLoading ? (
                  <div className="card empty-state">Đang tải ngân hàng câu hỏi...</div>
                ) : questionItems.length === 0 ? (
                  <div className="card empty-state">Chưa có câu hỏi nào khớp tìm kiếm.</div>
                ) : (
                  <div className="list-stack">
                    {questionItems.map((item) => (
                      <div key={item.id} className="card" style={{ padding: '12px 14px', gap: 6 }}>
                        <div className="header-row">
                          <span className="card__hint" style={{ margin: 0 }}>
                            {item.bankName}
                            {item.subjectName ? ` · ${item.subjectName}` : ''} · v{item.currentVersionNumber}
                          </span>
                          <span
                            className={`pill ${item.status === 'Published' ? 'pill--success' : 'pill--warning'}`}
                          >
                            {item.status === 'Published' ? 'Đã xuất bản' : item.status}
                          </span>
                        </div>
                        <div style={{ fontSize: 14, lineHeight: 1.4 }}>
                          {item.contentHtml.replace(/<[^>]+>/g, '').slice(0, 180)}
                        </div>
                        <div className="header-row">
                          <span className="pill pill--neutral">{item.difficultyLevel}</span>
                          {canPublishQuestions &&
                            item.status !== 'Published' &&
                            item.currentVersionId && (
                              <button
                                type="button"
                                className="btn btn--secondary btn--sm"
                                disabled={busy}
                                onClick={() => handlePublishQuestion(item.currentVersionId!)}
                              >
                                Xuất bản
                              </button>
                            )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* TAB 3: EDTECH READ-ONLY */}
            {tab === 'edtech' && canViewEdTech && (
              <>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className={`chip ${edtechMode === 'customers' ? 'chip--active' : ''}`}
                    onClick={() => setEdtechMode('customers')}
                  >
                    Học viên EdTech
                  </button>
                  <button
                    type="button"
                    className={`chip ${edtechMode === 'subscriptions' ? 'chip--active' : ''}`}
                    onClick={() => setEdtechMode('subscriptions')}
                  >
                    Gói thuê bao
                  </button>
                </div>

                {edtechMode === 'customers' ? (
                  edtechCustomersQuery.isLoading ? (
                    <div className="card empty-state">Đang tải học viên EdTech...</div>
                  ) : edtechCustomers.length === 0 ? (
                    <div className="card empty-state">Chưa có khách hàng EdTech đồng bộ.</div>
                  ) : (
                    <div className="list-stack">
                      {edtechCustomers.map((c) => (
                        <div key={c.id} className="card" style={{ padding: '12px 14px', gap: 4 }}>
                          <div className="header-row">
                            <span style={{ fontWeight: 700, fontSize: 14.5 }}>{c.fullName}</span>
                            <span style={{ fontWeight: 700, color: 'var(--moly-brand)', fontSize: 13.5 }}>
                              {formatVnd(c.totalPaidAmount)}
                            </span>
                          </div>
                          <div className="card__hint">
                            {c.email} · {c.subscriptionCount} gói
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                ) : edtechSubsQuery.isLoading ? (
                  <div className="card empty-state">Đang tải gói thuê bao...</div>
                ) : edtechSubs.length === 0 ? (
                  <div className="card empty-state">Chưa có gói thuê bao EdTech nào.</div>
                ) : (
                  <div className="list-stack">
                    {edtechSubs.map((s) => (
                      <div key={s.id} className="card" style={{ padding: '12px 14px', gap: 4 }}>
                        <div className="header-row">
                          <span style={{ fontWeight: 700, fontSize: 14.5 }}>{s.customerName}</span>
                          <span className="pill pill--soft">{s.status}</span>
                        </div>
                        <div className="card__hint">
                          {s.packageName} · Hết hạn {s.expiresAt.slice(0, 10)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* TAB 4: INTERNAL DATA (CONG-NGHE-GIAO-DUC) */}
            {tab === 'internal' && (canViewInternalCust || canViewInternalRes) && (
              <>
                <div style={{ display: 'flex', gap: 6 }}>
                  {canViewInternalCust && (
                    <button
                      type="button"
                      className={`chip ${internalMode === 'customers' ? 'chip--active' : ''}`}
                      onClick={() => setInternalMode('customers')}
                    >
                      Khách nội bộ
                    </button>
                  )}
                  {canViewInternalRes && (
                    <button
                      type="button"
                      className={`chip ${internalMode === 'resources' ? 'chip--active' : ''}`}
                      onClick={() => setInternalMode('resources')}
                    >
                      Kho tài liệu
                    </button>
                  )}
                </div>

                {internalMode === 'customers' ? (
                  internalCustomersQuery.isLoading ? (
                    <div className="card empty-state">Đang tải khách nội bộ...</div>
                  ) : internalCustomers.length === 0 ? (
                    <div className="card empty-state">Chưa có khách hàng nội bộ mảng Giáo dục.</div>
                  ) : (
                    <div className="list-stack">
                      {internalCustomers.map((c) => (
                        <div key={c.id} className="card" style={{ padding: '12px 14px', gap: 4 }}>
                          <div className="header-row">
                            <span style={{ fontWeight: 700, fontSize: 14.5 }}>
                              {c.code} · {c.name}
                            </span>
                            <span className="pill pill--soft">{c.statusName || c.status}</span>
                          </div>
                          <div className="card__hint">
                            {[c.phone, c.email, c.notes].filter(Boolean).join(' · ') || '—'}
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                ) : internalResourcesQuery.isLoading ? (
                  <div className="card empty-state">Đang tải kho tài liệu...</div>
                ) : internalResources.length === 0 ? (
                  <div className="card empty-state">Chưa có tài liệu nội bộ nào.</div>
                ) : (
                  <div className="list-stack">
                    {internalResources.map((r) => (
                      <div key={r.id} className="card" style={{ padding: '12px 14px', gap: 6 }}>
                        <div className="header-row">
                          <span style={{ fontWeight: 700, fontSize: 14.5 }}>
                            {r.code} · {r.title}
                          </span>
                          <span className="pill pill--neutral">{r.resourceTypeName || r.resourceType}</span>
                        </div>
                        {/^https?:\/\//i.test(r.storageUri) ? (
                          <a
                            href={r.storageUri}
                            target="_blank"
                            rel="noreferrer"
                            style={{ fontSize: 12.5, color: 'var(--moly-brand)', wordBreak: 'break-all' }}
                          >
                            Mở đường dẫn tài liệu ↗
                          </a>
                        ) : (
                          <div className="card__hint" style={{ wordBreak: 'break-all' }}>
                            {r.storageUri}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </main>

      {/* Interview Customer Sheet */}
      {ivSheetOpen && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Khách hàng Interview">
          <div className="sheet" style={{ maxHeight: '88dvh', overflowY: 'auto' }}>
            <div className="sheet__handle" />
            <div className="header-row">
              <h2 className="sheet__title" style={{ margin: 0 }}>
                {editingIv ? 'Sửa khách Interview' : 'Thêm khách Interview'}
              </h2>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setIvSheetOpen(false)}>
                Đóng
              </button>
            </div>
            <form onSubmit={handleSaveInterview} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <label className="field">
                <span className="field__label">Họ tên *</span>
                <input className="field__input" required value={ivName} onChange={(e) => setIvName(e.target.value)} />
              </label>
              <div className="field-row">
                <label className="field">
                  <span className="field__label">Email *</span>
                  <input className="field__input" type="email" required value={ivEmail} onChange={(e) => setIvEmail(e.target.value)} />
                </label>
                <label className="field">
                  <span className="field__label">SĐT</span>
                  <input className="field__input" type="tel" value={ivPhone} onChange={(e) => setIvPhone(e.target.value)} />
                </label>
              </div>
              <label className="field">
                <span className="field__label">Gói Interview *</span>
                <input className="field__input" required value={ivPkg} onChange={(e) => setIvPkg(e.target.value)} />
              </label>
              <div className="field-row">
                <label className="field">
                  <span className="field__label">Số buổi</span>
                  <input className="field__input" type="number" min={1} value={ivSessions} onChange={(e) => setIvSessions(e.target.value)} />
                </label>
                <label className="field">
                  <span className="field__label">Đã đóng (đ)</span>
                  <input className="field__input" type="number" min={0} step={10000} value={ivPaid} onChange={(e) => setIvPaid(e.target.value)} />
                </label>
              </div>
              <label className="field">
                <span className="field__label">Trạng thái thanh toán</span>
                <select
                  className="field__input"
                  value={ivStatus}
                  onChange={(e) => setIvStatus(Number(e.target.value) as PaymentStatusValue)}
                >
                  <option value={PaymentStatus.Paid}>Đã đóng đủ</option>
                  <option value={PaymentStatus.Partial}>Đóng một phần</option>
                  <option value={PaymentStatus.Pending}>Chưa đóng</option>
                  <option value={PaymentStatus.Refunded}>Đã hoàn</option>
                  <option value={PaymentStatus.Cancelled}>Đã hủy</option>
                </select>
              </label>
              <button type="submit" className="btn btn--primary btn--full" disabled={busy}>
                {busy ? 'Đang lưu...' : 'Lưu khách Interview'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Create Question Sheet */}
      {qSheetOpen && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Tạo câu hỏi">
          <div className="sheet" style={{ maxHeight: '88dvh', overflowY: 'auto' }}>
            <div className="sheet__handle" />
            <div className="header-row">
              <h2 className="sheet__title" style={{ margin: 0 }}>
                Thêm câu hỏi mới
              </h2>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setQSheetOpen(false)}>
                Đóng
              </button>
            </div>
            <form onSubmit={handleSaveQuestion} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field-row">
                <label className="field">
                  <span className="field__label">Ngân hàng *</span>
                  <input className="field__input" value={qBank} onChange={(e) => setQBank(e.target.value)} />
                </label>
                <label className="field">
                  <span className="field__label">Môn học</span>
                  <input className="field__input" value={qSubject} onChange={(e) => setQSubject(e.target.value)} />
                </label>
              </div>
              <label className="field">
                <span className="field__label">Độ khó</span>
                <select className="field__input" value={qDifficulty} onChange={(e) => setQDifficulty(e.target.value)}>
                  <option value="Easy">Dễ (Easy)</option>
                  <option value="Medium">Trung bình (Medium)</option>
                  <option value="Hard">Khó (Hard)</option>
                </select>
              </label>
              <label className="field">
                <span className="field__label">Nội dung câu hỏi *</span>
                <textarea className="field__input" rows={3} required value={qContent} onChange={(e) => setQContent(e.target.value)} />
              </label>
              <label className="field">
                <span className="field__label">Phương án A *</span>
                <input className="field__input" required value={qChoiceA} onChange={(e) => setQChoiceA(e.target.value)} />
              </label>
              <label className="field">
                <span className="field__label">Phương án B *</span>
                <input className="field__input" required value={qChoiceB} onChange={(e) => setQChoiceB(e.target.value)} />
              </label>
              <label className="field">
                <span className="field__label">Đáp án đúng</span>
                <select className="field__input" value={qCorrect} onChange={(e) => setQCorrect(e.target.value as 'A' | 'B')}>
                  <option value="A">Phương án A</option>
                  <option value="B">Phương án B</option>
                </select>
              </label>
              <button type="submit" className="btn btn--primary btn--full" disabled={busy}>
                {busy ? 'Đang tạo...' : 'Lưu câu hỏi'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Internal Customer Sheet */}
      {intCustSheet && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Thêm khách nội bộ">
          <div className="sheet">
            <div className="sheet__handle" />
            <div className="header-row">
              <h2 className="sheet__title" style={{ margin: 0 }}>
                Thêm khách hàng nội bộ
              </h2>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setIntCustSheet(false)}>
                Đóng
              </button>
            </div>
            <form onSubmit={handleSaveInternalCustomer} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field-row">
                <label className="field">
                  <span className="field__label">Mã khách *</span>
                  <input className="field__input" required value={icCode} onChange={(e) => setIcCode(e.target.value)} />
                </label>
                <label className="field">
                  <span className="field__label">SĐT</span>
                  <input className="field__input" type="tel" value={icPhone} onChange={(e) => setIcPhone(e.target.value)} />
                </label>
              </div>
              <label className="field">
                <span className="field__label">Tên khách hàng *</span>
                <input className="field__input" required value={icName} onChange={(e) => setIcName(e.target.value)} />
              </label>
              <label className="field">
                <span className="field__label">Email</span>
                <input className="field__input" type="email" value={icEmail} onChange={(e) => setIcEmail(e.target.value)} />
              </label>
              <label className="field">
                <span className="field__label">Ghi chú</span>
                <input className="field__input" value={icNotes} onChange={(e) => setIcNotes(e.target.value)} />
              </label>
              <button type="submit" className="btn btn--primary btn--full" disabled={busy}>
                {busy ? 'Đang lưu...' : 'Lưu khách nội bộ'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Internal Resource Sheet */}
      {intResSheet && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Thêm tài liệu nội bộ">
          <div className="sheet">
            <div className="sheet__handle" />
            <div className="header-row">
              <h2 className="sheet__title" style={{ margin: 0 }}>
                Thêm tài liệu nội bộ
              </h2>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setIntResSheet(false)}>
                Đóng
              </button>
            </div>
            <form onSubmit={handleSaveInternalResource} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field-row">
                <label className="field">
                  <span className="field__label">Mã tài liệu *</span>
                  <input className="field__input" required value={irCode} onChange={(e) => setIrCode(e.target.value)} />
                </label>
                <label className="field">
                  <span className="field__label">Loại</span>
                  <select className="field__input" value={irType} onChange={(e) => setIrType(e.target.value)}>
                    <option value="DOCUMENT">Tài liệu</option>
                    <option value="EXAM">Đề thi / Đề bài</option>
                    <option value="CURRICULUM">Giáo trình</option>
                    <option value="TEMPLATE">Biểu mẫu</option>
                  </select>
                </label>
              </div>
              <label className="field">
                <span className="field__label">Tiêu đề *</span>
                <input className="field__input" required value={irTitle} onChange={(e) => setIrTitle(e.target.value)} />
              </label>
              <label className="field">
                <span className="field__label">Đường dẫn lưu trữ (URL/Drive) *</span>
                <input className="field__input" required value={irUri} onChange={(e) => setIrUri(e.target.value)} placeholder="https://..." />
              </label>
              <label className="field">
                <span className="field__label">Ghi chú</span>
                <input className="field__input" value={irNotes} onChange={(e) => setIrNotes(e.target.value)} />
              </label>
              <button type="submit" className="btn btn--primary btn--full" disabled={busy}>
                {busy ? 'Đang lưu...' : 'Lưu tài liệu'}
              </button>
            </form>
          </div>
        </div>
      )}

      <BottomNav />
    </>
  );
}
