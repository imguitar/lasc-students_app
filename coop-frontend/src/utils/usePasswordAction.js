import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/** เปิดจากปุ่มในหน้า หรือจากลิงก์ ?action=password; ปิดแล้วเอา action ออกจาก URL เพื่อไม่ให้เด้งซ้ำตอนรีเฟรช */
export const usePasswordAction = () => {
  const [params, setParams] = useSearchParams();
  const setOpen = useCallback((open) => setParams((current) => {
    const next = new URLSearchParams(current);
    if (open) next.set('action', 'password');
    else next.delete('action');
    return next;
  }, { replace: true }), [setParams]);
  return [params.get('action') === 'password', setOpen];
};
