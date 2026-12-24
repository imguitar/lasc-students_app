const { randomUUID } = require('node:crypto');
const prisma = require('../prismaClient');
const { emitNotification } = require('../socket');

// การแจ้งเตือนทุกระบบอยู่ในกล่องเดียวของ lasc-erp (notification.inbox) แยกระบบด้วยคำนำหน้า type
const TYPE_PREFIX = 'profile:';
const ownedBy = (userId) => ({ account_id: userId, type: { startsWith: TYPE_PREFIX } });
const isUuid = (id) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(id));

const present = (row) => ({
  id: row.id,
  user_id: row.account_id,
  type: row.type.slice(TYPE_PREFIX.length),
  title: row.title,
  message: row.message,
  link: row.link_path,
  request_id: row.reference_id,
  is_read: row.is_read,
  created_at: row.created_at
});

const toRow = ({ userId, type, title, message, link, requestId }) => ({
  id: randomUUID(),
  account_id: userId,
  type: TYPE_PREFIX + type,
  title,
  message: message || '',
  link_path: link || null,
  reference_id: requestId ? String(requestId) : null,
  created_at: new Date()
});

/**
 * ดึงรายการแจ้งเตือนของผู้ใช้
 */
const getUserNotifications = async ({ userId, page = 1, limit = 50, unreadOnly = false }) => {
  try {
    const where = {
      ...ownedBy(userId),
      ...(unreadOnly ? { is_read: false } : {})
    };

    const take = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 100);
    const skip = Math.max((parseInt(page, 10) - 1) * take, 0);

    const [notifications, total, unreadCount] = await Promise.all([
      prisma.inbox.findMany({
        where,
        orderBy: { created_at: 'desc' },
        take,
        skip
      }),
      prisma.inbox.count({ where }),
      prisma.inbox.count({
        where: {
          ...ownedBy(userId),
          is_read: false
        }
      })
    ]);

    return {
      notifications: notifications.map(present),
      total,
      unreadCount,
      page: parseInt(page, 10) || 1,
      totalPages: Math.ceil(total / take) || 1
    };
  } catch (error) {
    console.error('[NotificationService] Error getting user notifications:', error);
    throw error;
  }
};

/**
 * ดึงจำนวนการแจ้งเตือนที่ยังไม่ได้อ่าน
 */
const getUnreadCount = async (userId) => {
  try {
    return await prisma.inbox.count({
      where: {
        ...ownedBy(userId),
        is_read: false
      }
    });
  } catch (error) {
    console.error('[NotificationService] Error getting unread count:', error);
    return 0;
  }
};

/**
 * ทำเครื่องหมายการแจ้งเตือนรายการเดียวว่าอ่านแล้ว
 */
const markAsRead = async (notificationId, userId) => {
  if (!isUuid(notificationId)) return false;
  try {
    const updated = await prisma.inbox.updateMany({
      where: {
        id: notificationId,
        ...ownedBy(userId)
      },
      data: {
        is_read: true,
        read_at: new Date()
      }
    });
    return updated.count > 0;
  } catch (error) {
    console.error('[NotificationService] Error marking notification as read:', error);
    throw error;
  }
};

/**
 * ทำเครื่องหมายการแจ้งเตือนทั้งหมดว่าอ่านแล้ว
 */
const markAllAsRead = async (userId) => {
  try {
    const updated = await prisma.inbox.updateMany({
      where: {
        ...ownedBy(userId),
        is_read: false
      },
      data: {
        is_read: true,
        read_at: new Date()
      }
    });
    return updated.count;
  } catch (error) {
    console.error('[NotificationService] Error marking all notifications as read:', error);
    throw error;
  }
};

/**
 * ลบการแจ้งเตือนรายการเดียว
 */
const deleteNotification = async (notificationId, userId) => {
  if (!isUuid(notificationId)) return false;
  try {
    const deleted = await prisma.inbox.deleteMany({
      where: {
        id: notificationId,
        ...ownedBy(userId)
      }
    });
    return deleted.count > 0;
  } catch (error) {
    console.error('[NotificationService] Error deleting notification:', error);
    throw error;
  }
};

/**
 * สร้างการแจ้งเตือนเดี่ยว พร้อม Real-time push
 * ฟังก์ชันนี้ปลอดภัย (safe) — หากล้มเหลวจะไม่ throw ขัดขวาง logic หลัก
 */
const createNotification = async ({ userId, type, title, message = null, link = null, requestId = null }) => {
  if (!userId || !type || !title) return null;
  try {
    const notification = present(await prisma.inbox.create({ data: toRow({ userId, type, title, message, link, requestId }) }));

    // Real-time Push ผ่าน Socket.IO
    try {
      emitNotification(userId, notification);
    } catch (socketErr) {
      console.warn('[NotificationService] Socket emit error:', socketErr.message);
    }

    return notification;
  } catch (error) {
    console.error('[NotificationService] Error creating notification:', error.message);
    return null;
  }
};

/**
 * สร้างการแจ้งเตือนแบบกลุ่ม (Batch) พร้อม Real-time push
 * ใช้ transaction หรือ loop เพื่อความปลอดภัยและ emit รายบุคคล
 */
const createBatchNotifications = async (items) => {
  if (!Array.isArray(items) || items.length === 0) return [];
  try {
    const validItems = items.filter(i => (i.userId || i.user_id) && i.type && i.title);
    if (validItems.length === 0) return [];

    const rows = validItems.map(item => toRow({
      ...item,
      userId: item.userId || item.user_id,
      requestId: item.requestId || item.request_id
    }));
    await prisma.inbox.createMany({ data: rows });
    const createdNotifications = rows.map(row => present({ ...row, is_read: false }));

    // Push แจ้งเตือน real-time ให้ผู้ใช้แต่ละคน
    createdNotifications.forEach(notification => {
      try {
        emitNotification(notification.user_id, notification);
      } catch (err) {
        // ignore socket errors during batch
      }
    });

    return createdNotifications;
  } catch (error) {
    console.error('[NotificationService] Error creating batch notifications:', error.message);
    return [];
  }
};

/** ผู้ที่เคยได้รับแจ้งเตือนเรื่องนี้แล้ว (กันส่งซ้ำ) */
const findNotifiedUserIds = async ({ types, requestId }) => {
  const rows = await prisma.inbox.findMany({
    where: { reference_id: String(requestId), type: { in: types.map((type) => TYPE_PREFIX + type) } },
    select: { account_id: true }
  });
  return new Set(rows.map((row) => row.account_id));
};

module.exports = {
  findNotifiedUserIds,
  getUserNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  createNotification,
  createBatchNotifications
};
