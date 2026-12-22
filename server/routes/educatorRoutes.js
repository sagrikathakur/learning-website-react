import express from 'express';
import {
  addCourse,
  educatorDashboardData,
  getEducatorCourses,
  getEnrolledStudentsData,
  updateRoleToEducator,
} from '../controllers/educatorController.js';
import upload from '../configs/multer.js';
import { protectEducator, protectUser } from '../middlewares/authMiddleware.js';

const educatorRouter = express.Router();

// Add Educator role
educatorRouter.get('/update-role', protectUser, updateRoleToEducator);

// Educator-protected routes
educatorRouter.post('/add-course', protectEducator, upload.single('image'), addCourse);
educatorRouter.get('/courses', protectEducator, getEducatorCourses);
educatorRouter.get('/dashboard', protectEducator, educatorDashboardData);
educatorRouter.get('/enrolled-students', protectEducator, getEnrolledStudentsData);

export default educatorRouter;
