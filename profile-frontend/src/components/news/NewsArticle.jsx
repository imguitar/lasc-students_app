import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import DOMPurify from 'dompurify';
import { Calendar, CalendarClock, Download, ExternalLink, FileText, MapPin, UserRound, X } from 'lucide-react';
import { fileUrl } from '../../services/api';
import { formatThaiDate } from '../MonthlyNewsSection';
import { NewsBadges } from './NewsCard';
import './news.css';

export function Lightbox({ image, onClose }) {
  useEffect(() => {
    // capture: ปิดเฉพาะรูป ไม่ปิดหน้าต่างข่าวที่อยู่ข้างหลัง
    const onKey = (event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return createPortal(
    <div className="news-lightbox" role="dialog" aria-modal="true" aria-label={image.name || 'ดูรูป'} onClick={onClose}>
      <img src={fileUrl(image.url)} alt={image.name || ''} />
      <button type="button" autoFocus aria-label="ปิดรูป" onClick={onClose}><X size={20} /></button>
    </div>,
    document.body
  );
}

const eventTime = (news) => {
  const days = [news.event_date, news.end_date].filter(Boolean).map(formatThaiDate).join(' – ');
  const hours = [news.start_time, news.end_time].filter(Boolean).join(' – ');
  return hours ? `${days} เวลา ${hours} น.` : days;
};

/** เนื้อหาข่าวฉบับเต็ม; backend กรอง HTML ก่อนบันทึกแล้ว และกรองซ้ำที่นี่ก่อนแสดง */
export default function NewsArticle({ news }) {
  const [image, setImage] = useState(null);
  const html = useMemo(() => DOMPurify.sanitize(news.content || '', { ADD_ATTR: ['target'], FORBID_TAGS: ['style', 'img', 'form', 'input'], FORBID_ATTR: ['style'] }), [news.content]);
  return (
    <article className="space-y-4">
      {news.cover_image && <img src={fileUrl(news.cover_image)} alt="" className="w-full max-h-[380px] object-cover rounded-2xl" />}
      <div className="space-y-2">
        <NewsBadges news={news} />
        <h2 className="m-0 text-xl sm:text-2xl font-bold leading-snug text-[var(--pf-text)] [overflow-wrap:anywhere]">{news.title || 'หัวข้อข่าว'}</h2>
        <div className="news-meta">
          <span><Calendar aria-hidden="true" />{formatThaiDate(news.published_at)}</span>
          {news.author && <span><UserRound aria-hidden="true" />{news.author}</span>}
        </div>
      </div>
      {news.event_date && (
        <div className="news-panel news-meta !text-[13.5px] !text-[var(--pf-text)]">
          <span><CalendarClock aria-hidden="true" />{eventTime(news)}</span>
          {news.location && <span><MapPin aria-hidden="true" />{news.location}</span>}
        </div>
      )}
      <div className="news-content" dangerouslySetInnerHTML={{ __html: html }} />
      {news.external_url && (
        <a href={news.external_url} target="_blank" rel="noopener noreferrer" className="news-btn-primary">
          {news.cta_label || 'เปิดลิงก์เพิ่มเติม'}<ExternalLink aria-hidden="true" />
        </a>
      )}
      {news.gallery?.length > 0 && (
        <section className="space-y-2">
          <h3 className="m-0 text-sm font-semibold text-[var(--pf-text)]">รูปภาพ</h3>
          <div className="news-gallery">
            {news.gallery.map((item, index) => (
              <button key={item.url} type="button" onClick={() => setImage(item)} aria-label={`ดูรูปที่ ${index + 1}`}><img src={fileUrl(item.url)} alt="" loading="lazy" /></button>
            ))}
          </div>
        </section>
      )}
      {news.attachments?.length > 0 && (
        <section className="space-y-2">
          <h3 className="m-0 text-sm font-semibold text-[var(--pf-text)]">ไฟล์แนบ</h3>
          {news.attachments.map((file) => (
            <a key={file.url} className="news-file" href={fileUrl(file.download_url || file.url)} download={file.name}>
              <FileText aria-hidden="true" /><span>{file.name}</span><Download aria-hidden="true" />
            </a>
          ))}
        </section>
      )}
      {image && <Lightbox image={image} onClose={() => setImage(null)} />}
    </article>
  );
}
