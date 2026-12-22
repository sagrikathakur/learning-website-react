import { clerkClient } from '@clerk/express';

export const getAuthUserId = (req) => {
  const auth = typeof req.auth === 'function' ? req.auth() : req.auth;
  return auth?.userId || null;
};

// Verify the requester is authenticated
export const protectUser = (req, res, next) => {
  const userId = getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }
  req.userId = userId;
  next();
};

// Verify the requester is authenticated and has the educator role in Clerk
export const protectEducator = async (req, res, next) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const user = await clerkClient.users.getUser(userId);
    if (user.publicMetadata?.role !== 'educator') {
      return res.status(403).json({ success: false, message: 'Unauthorized Access' });
    }

    req.userId = userId;
    next();
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
