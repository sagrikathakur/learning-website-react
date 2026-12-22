import { isValidUUID } from '../configs/postgres.js';
import { findCourseById, findPublishedCourses } from '../models/Course.js';

// Get all published courses (public catalog)
export const getAllCourses = async (req, res) => {
  try {
    const courses = await findPublishedCourses();
    res.json({ success: true, courses });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get course by ID (hides non-preview lecture URLs for public view)
export const getCourseById = async (req, res) => {
  const { id } = req.params;

  if (!isValidUUID(id)) {
    return res.status(400).json({ success: false, message: 'Invalid course ID' });
  }

  try {
    const courseData = await findCourseById(id, { populateEducator: true });

    if (!courseData) {
      return res.status(404).json({ success: false, message: 'Course not found' });
    }

    const sanitizedCourse = {
      ...courseData,
      courseContent: (courseData.courseContent || []).map((chapter) => ({
        ...chapter,
        chapterContent: (chapter.chapterContent || []).map((lecture) => ({
          ...lecture,
          lectureUrl: lecture.isPreviewFree ? lecture.lectureUrl : '',
        })),
      })),
    };

    res.json({ success: true, courseData: sanitizedCourse });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
