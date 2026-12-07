import { Router } from 'express';
import { env } from '../../config/env.js';
import { isValidTestEmail, sendTestEmail } from '../../integrations/smtp/smtpClient.js';
import { requireAuth } from '../../middleware/auth.js';
import {
  generateEmailWithAiService,
  validateEmailWithAiService,
} from '../../services/aiClient.js';
import { AppError, asyncHandler } from '../../utils/errors.js';
import { validateBody } from '../../utils/validate.js';
import {
  createEmailDraft,
  getDraftMessageContext,
  getMessageForSend,
  listConversationsWithMessages,
  loadEmailGenerationContext,
  recordMessageSendFailure,
  recordMessageSent,
  syncRepliesWithImap,
  updateEmailDraft,
} from './emails.repository.js';
import {
  aiEmailGenerateResponseSchema,
  aiEmailValidateResponseSchema,
  emailIdParamSchema,
  generateEmailBodySchema,
  syncRepliesBodySchema,
  updateEmailDraftSchema,
} from './emails.schemas.js';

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
      smtpConfigured: Boolean(env.smtp.user && env.smtp.pass),
      imapConfigured: Boolean(env.imap.user && env.imap.pass),
      conversations,
    });
  })
);

router.post(
  '/generate',
  validateBody(generateEmailBodySchema),
  asyncHandler(async (req, res) => {
    const { founderId, contactType, outreachPurpose, contactEmail } = req.validatedBody;
    const ctx = await loadEmailGenerationContext(req.user.id, founderId);
    if (!ctx) {
      throw new AppError(404, 'FOUNDER_NOT_FOUND', 'Founder not found');
    }

    const bestContact = ctx.contacts[0] || null;
    const intendedEmail =
      contactEmail || bestContact?.email || `unverified@${ctx.startup.domain}`;
    const actualTestRecipient = env.testEmail || req.user.email;
    const effectiveContactType = contactType || ctx.founder.contactType || 'founder';

    const rawAngle = ctx.founder.dossier?.outreach_angle || '';
    const angleMentionsOtherProject = ctx.otherProjects.some((other) => {
      const short = other.split(':')[0].trim().toLowerCase();
      return short.length >= 4 && rawAngle.toLowerCase().includes(short);
    });
    const safeOutreachAngle = angleMentionsOtherProject ? '' : rawAngle;

    const rawAi = await generateEmailWithAiService({
      candidate_name: ctx.user.name,
      candidate_headline: ctx.profile?.headline || '',
      candidate_skills: [
        ...(ctx.profile?.skills || []),
        ...(ctx.profile?.demonstrated_skills || []),
      ],
      selected_project_name: ctx.selectedProject?.name || '',
      selected_project_description: ctx.selectedProject?.description || '',
      selected_project_technologies: ctx.selectedProject?.technologies || [],
      other_project_names: ctx.otherProjects,
      startup_name: ctx.startup.name,
      startup_industry: ctx.startup.industry,
      startup_description: ctx.startup.description,
      startup_product: ctx.startup.product,
      hiring_status: ctx.startup.hiringStatus,
      founder_name: ctx.founder.name,
      founder_role: ctx.founder.role,
      contact_type: effectiveContactType,
      founder_bio: ctx.founder.bio,
      outreach_angle: safeOutreachAngle,
      outreach_purpose: outreachPurpose,
      evidence_claims: ctx.evidenceClaims,
    });

    const parsed = aiEmailGenerateResponseSchema.safeParse(rawAi);
    if (!parsed.success) {
      throw new AppError(
        502,
        'AI_RESPONSE_INVALID',
        'AI service returned an invalid email generation response',
        parsed.error.issues
      );
    }

    const saved = await createEmailDraft({
      userId: req.user.id,
      founderId: ctx.founder.id,
      startupId: ctx.startup.id,
      intendedEmail,
      actualTestRecipient,
      outreachAngle: parsed.data.explanation.outreach_angle,
      personalisationEvidence: ctx.evidenceClaims.slice(0, 5),
      subject: parsed.data.subject,
      body: parsed.data.body,
      evidenceUsed: {
        explanation: parsed.data.explanation,
        validation: parsed.data.validation,
        intendedContactStatus: bestContact?.verification_status || 'unverified',
        intendedContactConfidence: bestContact?.confidence_score ?? 0,
      },
    });

    res.status(201).json({
      conversation: saved.conversation,
      message: saved.message,
      explanation: parsed.data.explanation,
      validation: parsed.data.validation,
    });
  })
);

router.patch(
  '/:id',
  validateBody(updateEmailDraftSchema),
  asyncHandler(async (req, res) => {
    const idCheck = emailIdParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new AppError(400, 'INVALID_ID', 'Invalid email draft ID');
    }

    const ctx = await getDraftMessageContext(idCheck.data, req.user.id);
    if (!ctx) {
      throw new AppError(404, 'DRAFT_NOT_FOUND', 'Email draft not found');
    }
    if (ctx.status !== 'draft') {
      throw new AppError(400, 'DRAFT_LOCKED', 'Only draft messages can be edited');
    }

    const { subject, body } = req.validatedBody;
    const rawVal = await validateEmailWithAiService({
      subject,
      body,
      founder_name: ctx.founder_name,
      founder_role: ctx.founder_role,
      startup_name: ctx.startup_name,
      startup_description: `${ctx.startup_description || ''} ${ctx.startup_product || ''}`,
      hiring_status: ctx.startup_hiring_status || 'unknown',
      selected_project_name: ctx.evidence_used?.explanation?.selected_project || '',
      other_project_names: [],
      evidence_claims: [],
    });

    const parsedVal = aiEmailValidateResponseSchema.safeParse(rawVal);
    if (!parsedVal.success) {
      throw new AppError(502, 'AI_RESPONSE_INVALID', 'Invalid validation report from AI service');
    }

    const updated = await updateEmailDraft({
      messageId: idCheck.data,
      userId: req.user.id,
      subject,
      body,
      validationReport: parsedVal.data,
    });

    res.json({
      message: updated,
      validation: parsedVal.data,
    });
  })
);

router.post(
  '/:id/send',
  asyncHandler(async (req, res) => {
    const idCheck = emailIdParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new AppError(400, 'INVALID_ID', 'Invalid email message ID');
    }

    const msg = await getMessageForSend(idCheck.data, req.user.id);
    if (!msg) {
      throw new AppError(404, 'DRAFT_NOT_FOUND', 'Email message not found');
    }
    if (msg.direction !== 'outbound') {
      throw new AppError(400, 'INVALID_DIRECTION', 'Only outbound messages can be sent');
    }
    if (msg.status === 'sent') {
      throw new AppError(409, 'ALREADY_SENT', 'This email has already been sent');
    }

    const intendedRecipient = msg.intended_recipient || msg.conversation_intended_email;

    let delivery;
    try {
      delivery = await sendTestEmail({
        subject: msg.subject,
        body: msg.body,
        intendedRecipient,
        fromName: msg.candidate_name || 'Proofr Candidate',
      });
    } catch (err) {
      if (err.code === 'SMTP_SEND_FAILED') {
        await recordMessageSendFailure({
          messageId: msg.id,
          userId: req.user.id,
          errorMessage: err.message,
        });
      }
      throw err;
    }

    const saved = await recordMessageSent({
      messageId: msg.id,
      conversationId: msg.conversation_id,
      userId: req.user.id,
      smtpMessageId: delivery.messageId,
      actualRecipient: delivery.actualRecipient,
      intendedRecipient: delivery.intendedRecipient,
    });

    res.json({
      conversation: saved.conversation,
      message: saved.message,
      delivery,
    });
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
