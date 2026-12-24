/**
 * Page Header มาตรฐานของทุกบทบาท (อาจารย์ที่ปรึกษา / นักศึกษา / ผู้ดูแลระบบ)
 * - ฝั่งซ้าย: กล่องไอคอนสี่เหลี่ยมมน + หัวข้อหลัก (h1) + คำบรรยายย่อย
 * - ฝั่งขวา (Optional): ป้ายสถานะ (pill) หรือ action/badge เพิ่มเติม (right)
 * เส้นคั่นใต้หัวและสี Light/Dark คุมจาก .unified-card-* ใน theme-system.css
 */
const PageHeader = ({ icon: Icon, title, subtitle, pill, right, className = '' }) => (
  <header className={`unified-card-head ${className}`.trim()}>
    <div className="unified-card-title-wrap">
      {Icon && (
        <span className="unified-card-icon">
          <Icon className="w-5 h-5" aria-hidden="true" />
        </span>
      )}
      <div className="min-w-0">
        <h1 className="unified-card-title">{title}</h1>
        {subtitle && <p className="unified-card-sub">{subtitle}</p>}
      </div>
    </div>
    {(right || pill) && (
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {right}
        {pill && (
          <div className="unified-card-user">
            <span className="unified-card-dot" aria-hidden="true" />
            <span className="truncate">{pill}</span>
          </div>
        )}
      </div>
    )}
  </header>
);

export default PageHeader;
