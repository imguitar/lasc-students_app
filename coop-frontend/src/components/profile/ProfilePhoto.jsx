import { useRef, useState } from 'react';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import { avatarUrl, errorMessage, removeAvatar, saveAvatar } from '../../utils/ownAccount';

/** รูปโปรไฟล์ของตนเอง: เลือกไฟล์แล้วบันทึกทันที */
const ProfilePhoto = ({ avatar, name, onChange, onError, disabled = false }) => {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [broken, setBroken] = useState(null);
  const src = avatarUrl(avatar);

  const run = async (task) => {
    setBusy(true);
    onError('');
    try {
      onChange(await task());
    } catch (error) {
      onError(errorMessage(error, 'บันทึกรูปไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'));
    } finally {
      setBusy(false);
    }
  };
  const pick = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) run(() => saveAvatar(file));
  };
  const action = 'inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border-0 bg-transparent text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

  return (
    <div className="flex flex-col items-center" aria-busy={busy}>
      <div className="w-28 h-28 rounded-full overflow-hidden shadow-lg bg-gradient-to-tr from-purple-600 to-indigo-500 text-white flex items-center justify-center">
        {src && broken !== src
          ? <img src={src} alt={`รูปโปรไฟล์ของ ${name}`} onError={() => setBroken(src)} className="w-full h-full object-cover" />
          : <span className="text-4xl font-extrabold" aria-hidden="true">{(name || 'U').charAt(0).toUpperCase()}</span>}
      </div>
      <div className="flex flex-wrap justify-center mt-1">
        <button type="button" disabled={busy || disabled} onClick={() => input.current?.click()} className={`${action} text-[var(--coop-primary)]`}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Camera className="w-4 h-4" aria-hidden="true" />} {busy ? 'กำลังบันทึก...' : 'เปลี่ยนรูป'}
        </button>
        {avatar && (
          <button type="button" disabled={busy || disabled} onClick={() => run(async () => { await removeAvatar(); return null; })} className={`${action} text-[var(--coop-danger)]`}>
            <Trash2 className="w-4 h-4" aria-hidden="true" /> ลบรูป
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" onChange={pick} className="hidden" aria-label="เลือกรูปโปรไฟล์" />
    </div>
  );
};

export default ProfilePhoto;
