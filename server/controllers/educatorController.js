import { clerkClient } from '@clerk/express';
import { createCourse, findCoursesByEducator } from '../models/Course.js';
import {
  getEducatorCompletedEarnings,
  getEducatorEnrolledStudents,
} from '../models/Purchase.js';
import { query } from '../configs/postgres.js';
import { uploadBufferToCloudinary } from '../configs/cloudinary.js';

// Update authenticated user role to educator
export const updateRoleToEducator = async (req, res) => {
  try {
    const userId = req.userId;
    await clerkClient.users.updateUserMetadata(userId, {
      publicMetadata: { role: 'educator' },
    });

    res.json({ success: true, message: 'You can publish a course now' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Add new course (multipart/form-data with 'image' file and 'courseData' JSON string)
export const addCourse = async (req, res) => {
  try {
    const { courseData } = req.body;
    const imageFile = req.file;
    const educatorId = req.userId;

    if (!imageFile) {
      return res.status(400).json({ success: false, message: 'Thumbnail not attached' });
    }

    if (!courseData) {
      return res.status(400).json({ success: false, message: 'Course data is required' });
    }

    const parsedCourseData = JSON.parse(courseData);
    parsedCourseData.educator = educatorId;

    const imageUpload = await uploadBufferToCloudinary(imageFile.buffer);
    parsedCourseData.courseThumbnail = imageUpload.secure_url;

    const newCourse = await createCourse(parsedCourseData);

    res.status(201).json({ success: true, message: 'Course added', course: newCourse });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get all courses belonging to the logged-in educator
export const getEducatorCourses = async (req, res) => {
  try {
    const courses = await findCoursesByEducator(req.userId);
    res.json({ success: true, courses });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get educator dashboard metrics (totalEarnings, enrolledStudentsData, totalCourses)
export const educatorDashboardData = async (req, res) => {
  try {
    const educatorId = req.userId;

    const [courses, totalEarnings, enrolledRes] = await Promise.all([
      findCoursesByEducator(educatorId),
      getEducatorCompletedEarnings(educatorId),
      query(
        `SELECT c.course_title, u.id AS student_id, u.name AS student_name, u.image_url AS student_image_url
         FROM enrollments e
         JOIN courses c ON c.id = e.course_id
         JOIN users u ON u.id = e.user_id
         WHERE c.educator_id = $1
         ORDER BY e.enrolled_at DESC`,
        [educatorId]
      ),
    ]);

    const enrolledStudentsData = enrolledRes.rows.map((row) => ({
      courseTitle: row.course_title,
      student: {
        _id: row.student_id,
        name: row.student_name,
        imageUrl: row.student_image_url,
      },
    }));

    res.json({
      success: true,
      dashboardData: {
        totalEarnings,
        enrolledStudentsData,
        totalCourses: courses.length,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get enrolled students list with purchase date
export const getEnrolledStudentsData = async (req, res) => {
  try {
    const enrolledStudents = await getEducatorEnrolledStudents(req.userId);
    res.json({ success: true, enrolledStudents });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
