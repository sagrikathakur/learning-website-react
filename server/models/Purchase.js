import { pool, query } from '../configs/postgres.js';

export const formatPurchase = (row) => {
  if (!row) return null;
  return {
    _id: row.id,
    courseId: row.course_id,
    userId: row.user_id,
    amount: Number(row.amount),
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

export const createPurchase = async ({ courseId, userId, amount }) => {
  const { rows } = await query(
    `INSERT INTO purchases (course_id, user_id, amount, status)
     VALUES ($1, $2, $3, 'pending')
     RETURNING *`,
    [courseId, userId, amount]
  );
  return formatPurchase(rows[0]);
};

export const findPurchaseById = async (id) => {
  const { rows } = await query('SELECT * FROM purchases WHERE id = $1', [id]);
  return formatPurchase(rows[0]);
};

export const updatePurchaseStatus = async (id, status) => {
  const { rows } = await query(
    `UPDATE purchases
     SET status = $2, updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [id, status]
  );
  return formatPurchase(rows[0]);
};

// Atomically mark a purchase completed and enroll the student (idempotent)
export const completePurchaseAndEnroll = async (purchaseId) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      'SELECT * FROM purchases WHERE id = $1 FOR UPDATE',
      [purchaseId]
    );
    const purchase = rows[0];

    if (!purchase) {
      await client.query('ROLLBACK');
      return null;
    }

    if (purchase.status !== 'completed') {
      await client.query(
        `INSERT INTO enrollments (user_id, course_id)
         VALUES ($1, $2)
         ON CONFLICT (user_id, course_id) DO NOTHING`,
        [purchase.user_id, purchase.course_id]
      );
      await client.query(
        `UPDATE purchases
         SET status = 'completed', updated_at = NOW()
         WHERE id = $1`,
        [purchaseId]
      );
    }

    await client.query('COMMIT');
    return formatPurchase({ ...purchase, status: 'completed' });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

export const getEducatorCompletedEarnings = async (educatorId) => {
  const { rows } = await query(
    `SELECT COALESCE(SUM(p.amount), 0) AS total_earnings
     FROM purchases p
     JOIN courses c ON c.id = p.course_id
     WHERE c.educator_id = $1 AND p.status = 'completed'`,
    [educatorId]
  );
  return Number(Number(rows[0].total_earnings).toFixed(2));
};

export const getEducatorEnrolledStudents = async (educatorId) => {
  const { rows } = await query(
    `SELECT u.id AS student_id, u.name AS student_name, u.image_url AS student_image_url,
            c.course_title, p.created_at AS purchase_date
     FROM purchases p
     JOIN courses c ON c.id = p.course_id
     JOIN users u ON u.id = p.user_id
     WHERE c.educator_id = $1 AND p.status = 'completed'
     ORDER BY p.created_at DESC`,
    [educatorId]
  );

  return rows.map((row) => ({
    student: {
      _id: row.student_id,
      name: row.student_name,
      imageUrl: row.student_image_url,
    },
    courseTitle: row.course_title,
    purchaseDate: row.purchase_date,
  }));
};
