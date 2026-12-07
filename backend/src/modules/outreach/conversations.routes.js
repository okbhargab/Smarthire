import { Router } from 'express';
import { env } from '../../config/env.js';
import { isValidTestEmail } from '../../integrations/smtp/smtpClient.js';
import { requireAuth } from '../../middleware/auth.js';
import { AppError, asyncHandler } from '../../utils/errors.js';
import { validateBody } from '../../utils/validate.js';
import {
  getConversationThread,
  listConversationsWithMessages,
  syncRepliesWithImap,
} from '../emails/emails.repository.js';
import {
  conversationIdParamSchema,
  syncRepliesBodySchema,
} from '../emails/emails.schemas.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const conversations = await listConversationsWithMessages(req.user.id);
    res.json({
      testModeEnforced: env.testMode,
      configuredTestEmail: env.testEmail || '',
      testEmailConfigured: isValidTestEmail(env.testEmail),
      conversations,
    });
  })
);

router.get(
  '/:id/messages',
  asyncHandler(async (req, res) => {
    const idCheck = conversationIdParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new AppError(400, 'INVALID_ID', 'Invalid conversation ID');
    }

    const thread = await getConversationThread(idCheck.data, req.user.id);
    if (!thread) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
    }

    res.json(thread);
  })
);

router.post(
  '/sync-replies',
  validateBody(syncRepliesBodySchema),
  asyncHandler(async (req, res) => {
    const result = await syncRepliesWithImap({
      userId: req.user.id,
      sinceDays: req.validatedBody.sinceDays,
    });
    res.json(result);
  })
);

export default router;
