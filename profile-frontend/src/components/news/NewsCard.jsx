import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Megaphone, Paperclip, Pin } from 'lucide-react';
import { fileUrl } from '../../services/api';
import { formatThaiDate } from '../MonthlyNewsSection';
import './news.css';

export function NewsCover({ url }) {
  const [failed, setFailed] = useState('');
  return (
    <div className="news-cover">
      {url && failed !== url
        ? <img src={fileUrl(url)} alt="" loading="lazy" onError={() => setFailed(url)} />
        : <span className="news-cover-empty"><Megaphone aria-hidden="true" /></span>}
    </div>
  );
}

export function NewsBadges({ news, children }) {
  return (
    <div className="news-badges">
      {news.is_pinned && <span className="news-badge is-pin"><Pin aria-hidden="true" />ปักหมุด</span>}
      <span className={`news-badge${news.category === 'ด่วน' ? ' is-urgent' : ''}`}>{news.category}</span>
      {children}
    </div>
  );
}

/** การ์ดข่าว ใช้ทั้งหน้ารวมข่าวและตัวอย่างก่อนเผยแพร่ (ไม่ส่ง to = ไม่เป็นลิงก์) */
export default function NewsCard({ news, to }) {
  const Wrapper = to ? Link : 'article';
  return (
    <Wrapper className="news-card" {...(to ? { to } : {})}>
      <NewsCover url={news.cover_image} />
      <div className="news-card-body">
        <NewsBadges news={news} />
        <h3>{news.title || 'หัวข้อข่าว'}</h3>
        {news.summary && <p>{news.summary}</p>}
        <div className="news-meta">
          <span><Calendar aria-hidden="true" />{formatThaiDate(news.published_at)}</span>
          {news.attachments?.length > 0 && <span><Paperclip aria-hidden="true" />{news.attachments.length} ไฟล์แนบ</span>}
        </div>
      </div>
    </Wrapper>
  );
}
