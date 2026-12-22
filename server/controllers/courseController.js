import mongoose from 'mongoose';
import Course from '../models/Course.js';

// Get all published courses (public catalog)
export const getAllCourses = async (req, res) => {
  try {
    const courses = await Course.find({ isPublished: true })
      .select(['-courseContent', '-enrolledStudents'])
      .populate({ path: 'educator', select: 'name imageUrl' })
      .sort({ createdAt: -1 });

    res.json({ success: true, courses });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get course by ID (hides non-preview lecture URLs for public view)
export const getCourseById = async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ success: false, message: 'Invalid course ID' });
  }

  try {
    const courseData = await Course.findById(id).populate({
      path: 'educator',
      select: 'name imageUrl',
    });

    if (!courseData) {
      return res.status(404).json({ success: false, message: 'Course not found' });
    }

    const sanitizedCourse = courseData.toObject();
    sanitizedCourse.courseContent.forEach((chapter) => {
      chapter.chapterContent.forEach((lecture) => {
        if (!lecture.isPreviewFree) {
          lecture.lectureUrl = '';
        }
      });
    });

    res.json({ success: true, courseData: sanitizedCourse });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
