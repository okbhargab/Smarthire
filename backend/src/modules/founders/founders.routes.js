import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { generateDossierWithAiService } from '../../services/aiClient.js';
import { AppError, asyncHandler } from '../../utils/errors.js';
import { getProfileByUserId } from '../profile/profile.repository.js';
import { getFounderDossierById, saveFounderDossier } from './founders.repository.js';
import { dossierResponseSchema } from './founders.schemas.js';

const router = Router();
const uuidSchema = z.string().uuid('Valid founder UUID is required');

router.use(requireAuth);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new AppError(400, 'INVALID_ID', 'Invalid founder ID');
    }

    const data = await getFounderDossierById(idCheck.data);
    if (!data) {
      throw new AppError(404, 'FOUNDER_NOT_FOUND', 'Founder not found');
    }
    res.json(data);
  })
);

router.post(
  '/:id/dossier',
  asyncHandler(async (req, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new AppError(400, 'INVALID_ID', 'Invalid founder ID');
    }

    const data = await getFounderDossierById(idCheck.data);
    if (!data) {
      throw new AppError(404, 'FOUNDER_NOT_FOUND', 'Founder not found');
    }

    const profile = await getProfileByUserId(req.user.id);
    const rawDossier = await generateDossierWithAiService({
      founder_name: data.founder.name,
      founder_role: data.founder.role,
      contact_type: data.founder.contactType,
      founder_bio: data.founder.bio || '',
      startup_name: data.startup?.name || '',
      startup_description: data.startup?.description || '',
      startup_product: data.startup?.product || '',
      startup_technologies: data.startup?.technologies || [],
      candidate_headline: profile?.headline || '',
      candidate_skills: [
        ...(profile?.skills || []),
        ...(profile?.demonstratedSkills || []),
      ],
      candidate_projects: (profile?.projects || []).map((p) => ({
        name: p.name,
        description: p.description,
        technologies: p.technologies,
      })),
      evidence_claims: data.evidence.map((e) => `${e.claim}: ${e.snippet}`),
    });

    const parsed = dossierResponseSchema.safeParse(rawDossier);
    if (!parsed.success) {
      throw new AppError(502, 'AI_RESPONSE_INVALID', 'Invalid dossier response', parsed.error.issues);
    }

    await saveFounderDossier(idCheck.data, parsed.data, req.user.id);
    res.json({ dossier: parsed.data });
  })
);

export default router;