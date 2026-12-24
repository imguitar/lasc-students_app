import React from 'react';
import { Card, CardContent, Box, Typography } from '@mui/material';

const getBadgeClasses = (title) => {
  const t = String(title || '').toLowerCase();

  // หมวดสำเร็จการศึกษา / ศิษย์เก่า / สถานประกอบการ
  if (t.includes('สำเร็จ') || t.includes('ศิษย์เก่า') || t.includes('บริษัท') || t.includes('สถานประกอบการ')) {
    return 'bg-[var(--coop-info-bg)] text-[var(--coop-info)] border border-[var(--coop-info-border)] rounded-xl p-2.5';
  }

  // หมวดโครงการ / ปริญญานิพนธ์ / ไม่อนุมัติ / แจ้งเตือน
  if (t.includes('โครง') || t.includes('นิพนธ์') || t.includes('ไม่อนุมัติ') || t.includes('ปฏิเสธ') || t.includes('ขาด') || t.includes('สาย')) {
    return 'bg-[var(--coop-danger-bg)] text-[var(--coop-danger)] border border-[var(--coop-danger-border)] rounded-xl p-2.5';
  }

  // หมวดฝึกงาน / สหกิจ / แหล่งฝึก / อนุมัติ / เริ่มฝึก
  if (t.includes('ฝึกงาน') || t.includes('สหกิจ') || t.includes('แหล่งฝึก') || t.includes('อนุมัติ') || t.includes('ผ่าน') || t.includes('เสร็จ')) {
    return 'bg-[var(--coop-success-bg)] text-[var(--coop-success)] border border-[var(--coop-success-border)] rounded-xl p-2.5';
  }

  // หมวดนักศึกษา / ข้อมูลหลัก / ทั่วไป
  return 'bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)] rounded-xl p-2.5';
};

const StatCard = ({
  title,
  label,
  value,
  icon,
  color,
  isText = false,
  onClick,
}) => {
  const cardTitle = title || label;
  const badgeClass = getBadgeClasses(cardTitle);

  return (
    <Card
      elevation={0}
      onClick={onClick}
      className="stat-card"
      sx={{
        borderRadius: '1rem',
        bgcolor: 'var(--coop-surface)',
        border: '1px solid var(--coop-border)',
        boxShadow: 'var(--coop-shadow)',
        transition: 'all 0.2s ease',
        cursor: onClick ? 'pointer' : 'default',
        '&:hover': {
          transform: 'translateY(-2px)',
          borderColor: 'var(--coop-border-strong)',
          boxShadow: 'var(--coop-shadow-lg)',
        },
      }}
    >
      <CardContent sx={{ p: 2.25, '&:last-child': { pb: 2.25 } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.75 }}>
          {icon && (
            <div className={`flex items-center justify-center shrink-0 text-xl font-bold ${badgeClass}`}>
              {icon}
            </div>
          )}
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography
              variant="body2"
              sx={{
                color: 'var(--coop-muted)',
                fontWeight: 600,
                fontSize: '0.8125rem',
                mb: 0.25,
              }}
            >
              {cardTitle}
            </Typography>
            <Typography
              variant={isText ? 'subtitle1' : 'h4'}
              sx={{
                fontWeight: 800,
                color: 'var(--coop-text)',
                fontSize: isText ? '1.1rem' : '1.75rem',
                letterSpacing: '-0.025em',
                lineHeight: 1.15,
                wordBreak: 'break-word',
              }}
            >
              {value}
            </Typography>
          </Box>
        </Box>
      </CardContent>
    </Card>
  );
};

export default StatCard;
