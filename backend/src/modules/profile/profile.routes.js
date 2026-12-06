import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { AppError, asyncHandler } from '../../utils/errors.js';
import { validateBody } from '../../utils/validate.js';
import { getProfileByUserId, updateProfileByUserId } from './profile.repository.js';
import { updateProfileSchema } from './profile.schemas.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const profile = await getProfileByUserId(req.user.id);
    if (!profile) {
      throw new AppError(404, 'PROFILE_NOT_FOUND', 'Candidate profile not found');
    }
    res.json({ user: req.user, profile });
  })
);

router.patch(
  '/',
  validateBody(updateProfileSchema),
  asyncHandler(async (req, res) => {
    const profile = await updateProfileByUserId(req.user.id, req.validatedBody);
    res.json({ user: req.user, profile });
  })
);

export default router;