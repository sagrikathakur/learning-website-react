import { query } from '../configs/postgres.js';

export const formatCourse = (row, options = {}) => {
  if (!row) return null;

  const course = {
    _id: row.id,
    courseTitle: row.course_title,
    courseDescription: row.course_description,
    courseThumbnail: row.course_thumbnail,
    coursePrice: Number(row.course_price),
    isPublished: row.is_published,
    discount: Number(row.discount),
    courseRatings: row.course_ratings || [],
    educator: row.educator_obj || row.educator_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };

  if (options.includeContent !== false) {
    course.courseContent = row.course_content || [];
  }

  if (options.includeStudents !== false) {
    course.enrolledStudents = row.enrolled_students || [];
  }

  return course;
};

// Shared subqueries for ratings & enrolled students arrays matching frontend JSON shape
const RATINGS_SUBQUERY = `
  COALESCE(
    (SELECT json_agg(json_build_object('userId', cr.user_id, 'rating', cr.rating))
     FROM course_ratings cr
     WHERE cr.course_id = c.id),
    '[]'::json
  ) AS course_ratings
`;

const ENROLLED_SUBQUERY = `
  COALESCE(
    (SELECT json_agg(e.user_id)
     FROM enrollments e
     WHERE e.course_id = c.id),
    '[]'::json
  ) AS enrolled_students
`;

const EDUCATOR_OBJ_SQL = `
  json_build_object('_id', u.id, 'name', u.name, 'imageUrl', u.image_url) AS educator_obj
`;

export const createCourse = async (courseData) => {
  const {
    courseTitle,
    courseDescription,
    courseThumbnail = null,
    coursePrice,
    isPublished = true,
    discount = 0,
    courseContent = [],
    educator,
  } = courseData;

  const { rows } = await query(
    `INSERT INTO courses (
       course_title, course_description, course_thumbnail,
       course_price, is_published, discount, course_content, educator_id
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
     RETURNING *`,
    [
      courseTitle,
      courseDescription,
      courseThumbnail,
      coursePrice,
      isPublished,
      discount,
      JSON.stringify(courseContent),
      educator,
    ]
  );

  return formatCourse(rows[0]);
};

export const findPublishedCourses = async () => {
  const { rows } = await query(
    `SELECT c.id, c.course_title, c.course_description, c.course_thumbnail,
            c.course_price, c.is_published, c.discount, c.educator_id,
            c.created_at, c.updated_at,
            ${EDUCATOR_OBJ_SQL},
            ${RATINGS_SUBQUERY}
     FROM courses c
     JOIN users u ON u.id = c.educator_id
     WHERE c.is_published = TRUE
     ORDER BY c.created_at DESC`
  );

  return rows.map((row) =>
    formatCourse(row, { includeContent: false, includeStudents: false })
  );
};

export const findCourseById = async (id, { populateEducator = false } = {}) => {
  const selectEducator = populateEducator
    ? `JOIN users u ON u.id = c.educator_id`
    : '';
  const educatorCol = populateEducator ? `, ${EDUCATOR_OBJ_SQL}` : '';

  const { rows } = await query(
    `SELECT c.*, ${RATINGS_SUBQUERY}, ${ENROLLED_SUBQUERY}${educatorCol}
     FROM courses c
     ${selectEducator}
     WHERE c.id = $1`,
    [id]
  );

  return formatCourse(rows[0]);
};

export const findCoursesByEducator = async (educatorId) => {
  const { rows } = await query(
    `SELECT c.*, ${RATINGS_SUBQUERY}, ${ENROLLED_SUBQUERY}
     FROM courses c
     WHERE c.educator_id = $1
     ORDER BY c.created_at DESC`,
    [educatorId]
  );

  return rows.map((row) => formatCourse(row));
};

export const findEnrolledCoursesByUser = async (userId) => {
  const { rows } = await query(
    `SELECT c.*, ${RATINGS_SUBQUERY}, ${ENROLLED_SUBQUERY}
     FROM enrollments e
     JOIN courses c ON c.id = e.course_id
     WHERE e.user_id = $1
     ORDER BY e.enrolled_at DESC`,
    [userId]
  );

  return rows.map((row) => formatCourse(row));
};

export const upsertCourseRating = async (userId, courseId, rating) => {
  await query(
    `INSERT INTO course_ratings (user_id, course_id, rating)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id, course_id) DO UPDATE SET
       rating = EXCLUDED.rating,
       updated_at = NOW()`,
    [userId, courseId, rating]
  );
};
