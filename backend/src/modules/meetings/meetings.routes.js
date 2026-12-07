import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { AppError, asyncHandler } from '../../utils/errors.js';
import { validateBody } from '../../utils/validate.js';
import {
  createMeetingForUser,
  listMeetingsForUser,
  updateMeetingForUser,
} from './meetings.repository.js';
import {
  createMeetingSchema,
  meetingIdParamSchema,
  updateMeetingSchema,
} from './meetings.schemas.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const meetings = await listMeetingsForUser(req.user.id);
    res.json({ meetings });
  })
);

router.post(
  '/',
  validateBody(createMeetingSchema),
  asyncHandler(async (req, res) => {
    const meeting = await createMeetingForUser({
      userId: req.user.id,
      ...req.validatedBody,
    });
    if (!meeting) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
    }
    res.status(201).json({ meeting });
  })
);

router.patch(
  '/:id',
  validateBody(updateMeetingSchema),
  asyncHandler(async (req, res) => {
    const idCheck = meetingIdParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new AppError(400, 'INVALID_ID', 'Invalid meeting ID');
    }

    const meeting = await updateMeetingForUser({
      meetingId: idCheck.data,
      userId: req.user.id,
      ...req.validatedBody,
    });
    if (!meeting) {
      throw new AppError(404, 'MEETING_NOT_FOUND', 'Meeting not found');
    }
    res.json({ meeting });
  })
);

export default router;
