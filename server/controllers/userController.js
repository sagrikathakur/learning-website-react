import Stripe from 'stripe';
import { isValidUUID } from '../configs/postgres.js';
import { findUserById, isUserEnrolled } from '../models/User.js';
import {
  findCourseById,
  findEnrolledCoursesByUser,
  upsertCourseRating,
} from '../models/Course.js';
import { createPurchase } from '../models/Purchase.js';
import {
  findCourseProgress,
  markLectureCompleted,
} from '../models/CourseProgress.js';

// Get logged-in user data
export const getUserData = async (req, res) => {
  try {
    const user = await findUserById(req.userId);

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    res.json({ success: true, user });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get user enrolled courses with full lecture links
export const userEnrolledCourses = async (req, res) => {
  try {
    const userData = await findUserById(req.userId);
    if (!userData) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const enrolledCourses = await findEnrolledCoursesByUser(req.userId);
    res.json({ success: true, enrolledCourses });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Create Stripe Checkout session to purchase a course
export const purchaseCourse = async (req, res) => {
  try {
    const { courseId } = req.body;
    const origin = req.headers.origin || process.env.CLIENT_URL || 'http://localhost:5173';
    const userId = req.userId;

    if (!isValidUUID(courseId)) {
      return res.status(400).json({ success: false, message: 'Invalid course ID' });
    }

    const [userData, courseData] = await Promise.all([
      findUserById(userId),
      findCourseById(courseId),
    ]);

    if (!userData || !courseData) {
      return res.status(404).json({ success: false, message: 'User or course not found' });
    }

    if (courseData.enrolledStudents.includes(userId)) {
      return res.status(400).json({ success: false, message: 'Already enrolled in this course' });
    }

    if (!process.env.STRIPE_SECRET_KEY) {
      return res
        .status(500)
        .json({ success: false, message: 'Stripe is not configured on the server' });
    }

    const amount = Number(
      (courseData.coursePrice - (courseData.discount * courseData.coursePrice) / 100).toFixed(2)
    );

    const newPurchase = await createPurchase({
      courseId: courseData._id,
      userId,
      amount,
    });

    const stripeInstance = new Stripe(process.env.STRIPE_SECRET_KEY);
    const currency = (process.env.CURRENCY || 'usd').toLowerCase();

    const lineItems = [
      {
        price_data: {
          currency,
          product_data: {
            name: courseData.courseTitle,
          },
          unit_amount: Math.round(amount * 100),
        },
        quantity: 1,
      },
    ];

    const session = await stripeInstance.checkout.sessions.create({
      success_url: `${origin}/loading/my-enrollments`,
      cancel_url: `${origin}/course/${courseData._id}`,
      line_items: lineItems,
      mode: 'payment',
      metadata: {
        purchaseId: newPurchase._id,
      },
      payment_intent_data: {
        metadata: {
          purchaseId: newPurchase._id,
        },
      },
    });

    res.json({ success: true, session_url: session.url });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Update user lecture completion progress
export const updateUserCourseProgress = async (req, res) => {
  try {
    const userId = req.userId;
    const { courseId, lectureId } = req.body;

    if (!courseId || !isValidUUID(courseId) || !lectureId) {
      return res
        .status(400)
        .json({ success: false, message: 'Valid courseId and lectureId are required' });
    }

    const { alreadyCompleted } = await markLectureCompleted(userId, courseId, lectureId);
    res.json({
      success: true,
      message: alreadyCompleted ? 'Lecture already completed' : 'Progress updated',
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get user progress for a specific course
export const getUserCourseProgress = async (req, res) => {
  try {
    const userId = req.userId;
    const { courseId } = req.body;

    if (!courseId || !isValidUUID(courseId)) {
      return res.status(400).json({ success: false, message: 'Valid courseId is required' });
    }

    const progressData = await findCourseProgress(userId, courseId);
    res.json({ success: true, progressData });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Add or update a user's course rating (1–5)
export const addUserRating = async (req, res) => {
  const userId = req.userId;
  const { courseId, rating } = req.body;

  if (!courseId || !isValidUUID(courseId) || !rating || rating < 1 || rating > 5) {
    return res.status(400).json({ success: false, message: 'Invalid details' });
  }

  try {
    const course = await findCourseById(courseId);
    if (!course) {
      return res.status(404).json({ success: false, message: 'Course not found' });
    }

    const enrolled = await isUserEnrolled(userId, courseId);
    if (!enrolled) {
      return res
        .status(403)
        .json({ success: false, message: 'User has not purchased this course' });
    }

    await upsertCourseRating(userId, courseId, Math.round(rating));
    res.json({ success: true, message: 'Rating added' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
