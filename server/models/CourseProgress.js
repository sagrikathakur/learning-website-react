import { query } from '../configs/postgres.js';

export const formatCourseProgress = (row) => {
  if (!row) return null;
  return {
    userId: row.user_id,
    courseId: row.course_id,
    completed: row.completed,
    lectureCompleted: row.lecture_completed || [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

export const findCourseProgress = async (userId, courseId) => {
  const { rows } = await query(
    'SELECT * FROM course_progress WHERE user_id = $1 AND course_id = $2',
    [userId, courseId]
  );
  return formatCourseProgress(rows[0]);
};

export const markLectureCompleted = async (userId, courseId, lectureId) => {
  const existing = await findCourseProgress(userId, courseId);

  if (existing) {
    if (existing.lectureCompleted.includes(lectureId)) {
      return { alreadyCompleted: true, progress: existing };
    }

    const updatedLectures = [...existing.lectureCompleted, lectureId];
    const { rows } = await query(
      `UPDATE course_progress
       SET lecture_completed = $3::jsonb, updated_at = NOW()
       WHERE user_id = $1 AND course_id = $2
       RETURNING *`,
      [userId, courseId, JSON.stringify(updatedLectures)]
    );
    return { alreadyCompleted: false, progress: formatCourseProgress(rows[0]) };
  }

  const { rows } = await query(
    `INSERT INTO course_progress (user_id, course_id, lecture_completed)
     VALUES ($1, $2, $3::jsonb)
     RETURNING *`,
    [userId, courseId, JSON.stringify([lectureId])]
  );
  return { alreadyCompleted: false, progress: formatCourseProgress(rows[0]) };
};
