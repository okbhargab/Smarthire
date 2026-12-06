import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import {
  discoverYcStartupsWithAiService,
  extractStartupWithAiService,
  fetchYcCandidatesWithAiService,
} from '../../services/aiClient.js';
import { AppError, asyncHandler } from '../../utils/errors.js';
import { validateBody } from '../../utils/validate.js';
import {
  findStartupByDomain,
  getStartupById,
  insertStartupIfNew,
  listStartups,
  updateStartupStatus,
} from './startups.repository.js';
import {
  extractedStartupSchema,
  ingestManualSchema,
  ingestYcSchema,
  updateStartupStatusSchema,
  uuidParamSchema,
} from './startups.schemas.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const startups = await listStartups({
      q: String(req.query.q || ''),
      industry: String(req.query.industry || ''),
      verificationStatus: String(req.query.verificationStatus || ''),
    });
    res.json({ startups, count: startups.length });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const idCheck = uuidParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new AppError(400, 'INVALID_ID', 'Invalid startup ID');
    }

    const detail = await getStartupById(idCheck.data);
    if (!detail) {
      throw new AppError(404, 'STARTUP_NOT_FOUND', 'Startup not found');
    }
    res.json(detail);
  })
);

router.post(
  '/yc-candidates',
  validateBody(ingestYcSchema),
  asyncHandler(async (req, res) => {
    const data = await fetchYcCandidatesWithAiService({ limit: req.validatedBody.limit });
    res.json(data);
  })
);

router.post(
  '/ingest/manual',
  validateBody(ingestManualSchema),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;

    let normalizedHost = '';
    try {
      const rawUrl = body.website.startsWith('http') ? body.website : `https://${body.website}`;
      normalizedHost = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      normalizedHost = '';
    }

    if (normalizedHost) {
      const existing = await findStartupByDomain(normalizedHost);
      if (existing) {
        return res.status(200).json({
          status: 'duplicate',
          startup: existing,
          warnings: ['Startup domain already exists in PostgreSQL.'],
        });
      }
    }

    const raw = await extractStartupWithAiService({
      name: body.name,
      website: body.website,
      source: body.source,
      source_url: body.sourceUrl || body.website,
      seed_description: body.seedDescription,
      seed_industry: body.seedIndustry,
      seed_location: body.seedLocation,
      use_llm: body.useLlm,
    });

    const parsed = extractedStartupSchema.safeParse(raw);
    if (!parsed.success) {
      throw new AppError(
        502,
        'AI_RESPONSE_INVALID',
        'Invalid startup extraction payload',
        parsed.error.issues
      );
    }

    const saved = await insertStartupIfNew(parsed.data, req.user.id);
    res.status(saved.status === 'accepted' ? 201 : 200).json({
      status: saved.status,
      startup: saved.startup,
      warnings: parsed.data.warnings,
    });
  })
);

router.post(
  '/ingest/yc',
  validateBody(ingestYcSchema),
  asyncHandler(async (req, res) => {
    const { limit, useLlm } = req.validatedBody;
    const discovery = await discoverYcStartupsWithAiService({ limit, use_llm: useLlm });

    const acceptedStartups = [];
    let duplicateCount = 0;

    for (const item of discovery.startups || []) {
      const parsed = extractedStartupSchema.safeParse(item);
      if (!parsed.success) continue;
      const saved = await insertStartupIfNew(parsed.data, req.user.id);
      if (saved.status === 'duplicate') {
        duplicateCount += 1;
      } else {
        acceptedStartups.push(saved.startup);
      }
    }

    res.status(200).json({
      report: {
        discovered: discovery.discovered_count || 0,
        accepted: acceptedStartups.length,
        rejected: discovery.rejected_count || 0,
        duplicates: duplicateCount,
      },
      rejectedDetails: discovery.rejected || [],
      startups: acceptedStartups,
    });
  })
);

router.patch(
  '/:id/status',
  validateBody(updateStartupStatusSchema),
  asyncHandler(async (req, res) => {
    const idCheck = uuidParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new AppError(400, 'INVALID_ID', 'Invalid startup ID');
    }

    const updated = await updateStartupStatus(
      idCheck.data,
      req.validatedBody.verificationStatus,
      req.user.id
    );
    if (!updated) {
      throw new AppError(404, 'STARTUP_NOT_FOUND', 'Startup not found');
    }
    res.json({ startup: updated });
  })
);

export default router;