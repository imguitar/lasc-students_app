import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import {
  MapPinIcon,
  CalendarIcon,
  ClockIcon,
  ChevronRightIcon,
  ArrowLeftIcon,
  MegaphoneIcon,
  LinkIcon,
  PrinterIcon,
  DocumentArrowDownIcon,
  CheckIcon,
} from '@heroicons/react/24/outline';

const categoryPill = {
  'ประชาสัมพันธ์': 'bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)]',
  'ฝึกประสบการณ์วิชาชีพ': 'bg-[var(--coop-success-bg)] text-[var(--coop-success)] border border-[var(--coop-success-border)]',
  'รับสมัคร': 'bg-[var(--coop-success-bg)] text-[var(--coop-success)] border border-[var(--coop-success-border)]',
  'ประกาศ': 'bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)]',
  'กิจกรรม': 'bg-[var(--coop-info-bg)] text-[var(--coop-info)] border border-[var(--coop-info-border)]',
  'วิชาการ': 'bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)]',
  'ศิษย์เก่า': 'bg-[var(--coop-warning-bg)] text-[var(--coop-warning)] border border-[var(--coop-warning-border)]',
  'ด่วน': 'bg-[var(--coop-danger-bg)] text-[var(--coop-danger)] border border-[var(--coop-danger-border)]',
  'ทั่วไป': 'bg-[var(--coop-surface-nested)] text-[var(--coop-text-secondary)] border border-[var(--coop-border)]',
};

const AnnouncementDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [news, setNews] = useState(null);
  const [related, setRelated] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setLoading(true);
    setNews(null);
    api.get(`/public/announcements/${id}`)
      .then(res => {
        if (res.data.success) setNews(res.data.data);
        else setError('ไม่พบข่าวนี้');
      })
      .catch(() => setError('ไม่พบข่าวนี้ หรือลิงก์ไม่ถูกต้อง'))
      .finally(() => setLoading(false));

    api.get('/public/announcements')
      .then(res => {
        const list = (res.data.data || []).filter(a => String(a.id) !== String(id));
        setRelated(list.slice(0, 3));
      })
      .catch(() => setRelated([]));
  }, [id]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('คัดลอกลิงก์นี้:', window.location.href);
    }
  };

  if (loading) return (
    <div className="min-h-screen bg-[var(--coop-surface-nested)] flex items-center justify-center">
      <div className="w-10 h-10 rounded-full border-4 border-[var(--coop-primary-soft-border)] border-t-purple-600 animate-spin" />
    </div>
  );

  if (error || !news) return (
    <div className="min-h-screen bg-[var(--coop-surface-nested)] flex flex-col items-center justify-center gap-4 px-4">
      <div className="w-16 h-16 rounded-full bg-[var(--coop-primary-soft)] text-purple-400 flex items-center justify-center">
        <MegaphoneIcon className="w-8 h-8" />
      </div>
      <p className="text-[var(--coop-muted)] font-medium">{error || 'ไม่พบข่าว'}</p>
      <Link to="/" className="text-sm font-semibold text-[var(--coop-primary)] hover:text-[var(--coop-primary)] no-underline">
        ← กลับหน้าแรก
      </Link>
    </div>
  );

  const catClass = categoryPill[news.category] || categoryPill['ทั่วไป'];
  const dateSource = news.published_at || news.created_at;
  const dateStr = dateSource ? new Date(dateSource).toLocaleDateString('th-TH', {
    year: 'numeric', month: 'long', day: 'numeric',
  }) : '';
  const timeStr = dateSource ? new Date(dateSource).toLocaleTimeString('th-TH', {
    hour: '2-digit', minute: '2-digit',
  }) : '';
  const authorName = news.author && news.author.toLowerCase() !== 'admin'
    ? news.author
    : 'งานฝึกประสบการณ์วิชาชีพ';
  const coverImage = news.cover_image || news.coverImage || null;
  const gallery = Array.isArray(news.gallery) ? news.gallery : [];
  const attachments = Array.isArray(news.attachments) && news.attachments.length > 0
    ? news.attachments
    : (news.attachment_url || news.attachment ? [{ url: news.attachment_url || news.attachment, download_url: news.attachment_url || news.attachment, name: (news.attachment_url || news.attachment).split('/').pop() }] : []);
  const isHtmlContent = typeof news.content === 'string' && /<[a-z][\s\S]*>/i.test(news.content);

  return (
    <div className="min-h-screen bg-[var(--coop-surface-nested)]">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-10">

        {/* Breadcrumb */}
        <nav className="flex items-center gap-1.5 text-xs text-[var(--coop-muted)] mb-4">
          <Link to="/" className="hover:text-[var(--coop-primary)] no-underline text-[var(--coop-muted)] transition-colors">หน้าแรก</Link>
          <ChevronRightIcon className="w-3.5 h-3.5" />
          <Link to="/news" className="hover:text-[var(--coop-primary)] no-underline text-[var(--coop-muted)] transition-colors">ข่าวสารและประกาศ</Link>
          <ChevronRightIcon className="w-3.5 h-3.5" />
          <span className="text-[var(--coop-primary)] font-medium">รายละเอียดข่าว</span>
        </nav>

        <Link
          to="/news"
          className="text-[var(--coop-primary)] hover:text-[var(--coop-primary)] font-medium inline-flex items-center gap-2 transition-colors text-sm no-underline mb-6"
        >
          <ArrowLeftIcon className="w-4 h-4" /> ย้อนกลับไปหน้ารวมข่าว
        </Link>

        {/* Article Card */}
        <article className="bg-[var(--coop-surface)] rounded-3xl shadow-xl shadow-purple-950/5 border border-[var(--coop-primary-soft-border)] overflow-hidden">
          {/* Cover / Placeholder Banner */}
          {coverImage ? (
            <div className="rounded-none overflow-hidden">
              <img
                src={coverImage}
                referrerPolicy="no-referrer"
                alt={news.title}
                className="w-full h-auto max-h-[480px] object-cover"
              />
            </div>
          ) : (
            <div className="h-36 sm:h-44 bg-gradient-to-br from-purple-700 via-indigo-700 to-purple-900 relative overflow-hidden flex items-center justify-center">
              <div className="absolute -top-10 -right-10 w-48 h-48 bg-white/10 rounded-full blur-2xl" />
              <div className="absolute -bottom-12 -left-8 w-56 h-56 bg-fuchsia-400/20 rounded-full blur-3xl" />
              <MegaphoneIcon className="w-12 h-12 text-white/40 relative" />
            </div>
          )}

          <div className="p-6 sm:p-10">
            {/* Badges */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`font-semibold px-3 py-1 rounded-full text-xs ${catClass}`}>
                {news.category}
              </span>
              {news.is_pinned ? (
                <span className="bg-[var(--coop-warning-bg)] text-[var(--coop-warning)] border border-[var(--coop-warning-border)] px-3 py-1 rounded-full text-xs font-medium flex items-center gap-1">
                  <MapPinIcon className="w-3.5 h-3.5" /> ปักหมุด
                </span>
              ) : null}
            </div>

            {/* Title */}
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-[var(--coop-text)] tracking-tight leading-tight mt-3 mb-4">
              {news.title}
            </h1>

            {/* Author & Timestamp Bar */}
            <div className="flex items-center gap-3 pb-6 mb-2 border-b border-[var(--coop-primary-soft-border)]">
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-500 to-indigo-600 text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-md shadow-purple-500/20">
                {authorName.charAt(0)}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[var(--coop-text)]">{authorName}</div>
                <div className="flex items-center gap-3 text-xs text-[var(--coop-muted)] mt-0.5">
                  <span className="inline-flex items-center gap-1">
                    <CalendarIcon className="w-3.5 h-3.5" /> {dateStr}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <ClockIcon className="w-3.5 h-3.5" /> {timeStr} น.
                  </span>
                </div>
              </div>
            </div>

            {/* Summary */}
            {news.summary && (
              <p className="mt-4 mb-2 rounded-2xl border border-[var(--coop-primary-soft-border)] bg-[var(--coop-primary-soft)] px-4 py-3 text-sm sm:text-base font-medium text-[var(--coop-text)] leading-relaxed">
                {news.summary}
              </p>
            )}

            {/* Body (sanitized HTML from profile-backend or plain text fallback) */}
            {isHtmlContent ? (
              <div
                className="text-[var(--coop-text-secondary)] text-base sm:text-lg leading-relaxed font-normal min-h-[120px] py-4 space-y-3 [&_a]:text-[var(--coop-primary)] [&_a]:underline [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:border-l-4 [&_blockquote]:border-[var(--coop-primary-soft-border)] [&_blockquote]:pl-4 [&_blockquote]:italic"
                dangerouslySetInnerHTML={{ __html: news.content }}
              />
            ) : (
              <div className="text-[var(--coop-text-secondary)] text-base sm:text-lg leading-relaxed font-normal min-h-[120px] py-4 whitespace-pre-wrap">
                {news.content ? news.content.split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
                  part.match(/(https?:\/\/[^\s]+)/g)
                    ? <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="text-[var(--coop-primary)] hover:text-[var(--coop-primary)] underline underline-offset-2 break-all">{part}</a>
                    : part
                ) : null}
              </div>
            )}

            {/* Gallery */}
            {gallery.length > 0 && (
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {gallery.map((img, idx) => (
                  <a
                    key={img.url || idx}
                    href={img.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block rounded-2xl overflow-hidden border border-[var(--coop-border)] bg-[var(--coop-surface-nested)]"
                  >
                    <img
                      src={img.url}
                      alt={img.name || `รูปประกอบ ${idx + 1}`}
                      className="w-full h-44 object-cover hover:scale-105 transition-transform duration-300"
                    />
                  </a>
                ))}
              </div>
            )}

            {/* External CTA link */}
            {news.external_url && (
              <div className="mt-5">
                <a
                  href={news.external_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-[var(--coop-primary)] text-white text-sm font-semibold no-underline hover:opacity-90 transition"
                >
                  <LinkIcon className="w-4 h-4" />
                  <span>{news.cta_label || 'เปิดลิงก์เพิ่มเติม'}</span>
                </a>
              </div>
            )}

            {/* Attachment Cards (mobile download friendly via download_url) */}
            {attachments.length > 0 && (
              <div className="mt-5 space-y-3">
                {attachments.map((file, idx) => {
                  const href = file.download_url || file.url;
                  const label = file.name || (file.url || '').split('/').pop() || 'เอกสารแนบ';
                  return (
                    <a
                      key={href || idx}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-center gap-4 rounded-2xl border border-[var(--coop-primary-soft-border)] bg-[var(--coop-primary-soft)] p-4 sm:p-5 no-underline transition-all"
                    >
                      <div className="w-11 h-11 rounded-xl bg-[var(--coop-surface)] border border-[var(--coop-primary-soft-border)] text-[var(--coop-primary)] flex items-center justify-center shrink-0 shadow-sm">
                        <DocumentArrowDownIcon className="w-6 h-6" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-[var(--coop-text)] group-hover:text-[var(--coop-primary)] transition-colors truncate">
                          {label}
                        </div>
                        <div className="text-xs text-[var(--coop-muted)] mt-0.5">เอกสารแนบประกอบประกาศ</div>
                      </div>
                      <span className="shrink-0 text-xs font-bold text-[var(--coop-primary)] bg-[var(--coop-surface)] border border-[var(--coop-primary-soft-border)] group-hover:bg-[var(--coop-primary)] group-hover:text-white px-3.5 py-2 rounded-xl transition-all">
                        ดาวน์โหลด
                      </span>
                    </a>
                  );
                })}
              </div>
            )}

            {/* Footer Actions */}
            <div className="border-t border-[var(--coop-primary-soft-border)] mt-8 pt-6 flex flex-wrap items-center gap-3">
              <button
                onClick={handleCopyLink}
                className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--coop-text-secondary)] bg-[var(--coop-surface)] border border-[var(--coop-border)] hover:border-[var(--coop-primary-soft-border)] hover:text-[var(--coop-primary)] px-4 py-2.5 rounded-xl transition-all cursor-pointer"
              >
                {copied ? <CheckIcon className="w-4 h-4 text-[var(--coop-success)]" /> : <LinkIcon className="w-4 h-4" />}
                {copied ? 'คัดลอกลิงก์แล้ว' : 'คัดลอกลิงก์ประกาศ'}
              </button>
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--coop-text-secondary)] bg-[var(--coop-surface)] border border-[var(--coop-border)] hover:border-[var(--coop-primary-soft-border)] hover:text-[var(--coop-primary)] px-4 py-2.5 rounded-xl transition-all cursor-pointer"
              >
                <PrinterIcon className="w-4 h-4" /> พิมพ์เอกสาร
              </button>
            </div>
          </div>
        </article>

        {/* Related News */}
        {related.length > 0 && (
          <section className="mt-10">
            <div className="mb-5">
              <h2 className="text-xl font-bold text-[var(--coop-text)] m-0">ข่าวสารอื่นที่น่าสนใจ</h2>
              <div className="h-1 w-12 bg-gradient-to-r from-purple-600 to-indigo-600 rounded-full mt-2" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {related.map(item => (
                <div
                  key={item.id}
                  onClick={() => navigate(`/news/${item.id}`)}
                  className="group rounded-2xl border border-[var(--coop-border)] bg-[var(--coop-surface)] hover:border-[var(--coop-primary-soft-border)] hover:shadow-xl hover:-translate-y-1 transition-all duration-300 overflow-hidden flex flex-col cursor-pointer"
                >
                  {(item.cover_image || item.coverImage) ? (
                    <img src={item.cover_image || item.coverImage} alt={item.title} referrerPolicy="no-referrer" className="w-full h-32 object-cover" />
                  ) : (
                    <div className="w-full h-32 bg-gradient-to-br from-[var(--coop-primary-soft)] via-[var(--coop-primary-soft)] to-[var(--coop-primary-soft)] flex items-center justify-center text-purple-400">
                      <MegaphoneIcon className="w-8 h-8" />
                    </div>
                  )}
                  <div className="p-4 flex flex-col gap-2 flex-1">
                    <div className="flex items-center gap-2">
                      <span className={`font-semibold px-2.5 py-0.5 rounded-full text-[10px] ${categoryPill[item.category] || categoryPill['ทั่วไป']}`}>
                        {item.category}
                      </span>
                      <span className="text-[11px] text-[var(--coop-muted)]">
                        {new Date(item.published_at || item.created_at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                    </div>
                    <h3 className="m-0 text-sm font-bold text-[var(--coop-text)] group-hover:text-[var(--coop-primary)] line-clamp-2 leading-snug transition-colors">
                      {item.title}
                    </h3>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

export default AnnouncementDetailPage;
