import { query } from '../configs/postgres.js';

export const formatUser = (row, enrolledCourses = []) => {
  if (!row) return null;
  return {
    _id: row.id,
    name: row.name,
    email: row.email,
    imageUrl: row.image_url,
    enrolledCourses,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

export const upsertUser = async ({ id, name, email, imageUrl }) => {
  const { rows } = await query(
    `INSERT INTO users (id, name, email, image_url)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (id) DO UPDATE SET
       name = EXCLUDED.name,
       email = EXCLUDED.email,
       image_url = EXCLUDED.image_url,
       updated_at = NOW()
     RETURNING *`,
    [id, name, email, imageUrl]
  );
  return formatUser(rows[0]);
};

export const deleteUserById = async (id) => {
  await query('DELETE FROM users WHERE id = $1', [id]);
};

export const findUserById = async (id) => {
  const { rows } = await query('SELECT * FROM users WHERE id = $1', [id]);
  if (!rows[0]) return null;

  const enrolledRes = await query(
    'SELECT course_id FROM enrollments WHERE user_id = $1 ORDER BY enrolled_at DESC',
    [id]
  );
  const enrolledCourseIds = enrolledRes.rows.map((r) => r.course_id);
  return formatUser(rows[0], enrolledCourseIds);
};

export const isUserEnrolled = async (userId, courseId) => {
  const { rowCount } = await query(
    'SELECT 1 FROM enrollments WHERE user_id = $1 AND course_id = $2',
    [userId, courseId]
  );
  return rowCount > 0;
};
