import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import {
  embedTextsWithAiService,
  explainMatchWithAiService,
  scoreMatchesWithAiService,
} from '../../services/aiClient.js';
import { AppError, asyncHandler } from '../../utils/errors.js';
import { validateBody } from '../../utils/validate.js';
import {
  listMatchesByProfileId,
  loadCandidateForMatching,
  loadStartupsForMatching,
  saveComputedEmbeddings,
  saveStartupMatches,
} from './matching.repository.js';
import {
  matchExplainResponseSchema,
  matchScoreResponseSchema,
  runMatchingSchema,
} from './matching.schemas.js';

const router = Router();

router.use(requireAuth);

function buildCandidateEmbedText(c) {
  return [
    c.headline,
    [...c.interests, ...c.inferredInterests].join(' '),
    c.preferredRoles.join(' '),
    [...c.skills, ...c.demonstratedSkills, ...c.technologies].join(' '),
    c.projects.slice(0, 5).map((p) => `${p.name} ${p.description}`).join(' '),
  ]
    .filter(Boolean)
    .join(' | ') || 'software candidate';
}

function buildStartupEmbedText(s) {
  return [s.name, s.industry, s.description, s.product, s.problemSolved, s.technologies.join(' ')]
    .filter(Boolean)
    .join(' | ') || s.name;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const candidate = await loadCandidateForMatching(req.user.id);
    if (!candidate) {
      throw new AppError(404, 'PROFILE_NOT_FOUND', 'Candidate profile not found');
    }
    const matches = await listMatchesByProfileId(candidate.id);
    res.json({ matches, count: matches.length });
  })
);

router.post(
  '/run',
  validateBody(runMatchingSchema),
  asyncHandler(async (req, res) => {
    const candidate = await loadCandidateForMatching(req.user.id);
    if (!candidate) {
      throw new AppError(404, 'PROFILE_NOT_FOUND', 'Candidate profile not found');
    }

    const startups = await loadStartupsForMatching();
    if (startups.length === 0) {
      throw new AppError(
        400,
        'NO_STARTUPS_AVAILABLE',
        'No active startups found in PostgreSQL. Ingest startups before running matching.'
      );
    }

    // 1. Compute and persist any missing nomic-embed-text vectors into pgvector
    const pendingTexts = [];
    const pendingRefs = [];

    if (!candidate.embedding) {
      pendingTexts.push(buildCandidateEmbedText(candidate));
      pendingRefs.push({ kind: 'profile', id: candidate.id });
    }
    for (const proj of candidate.projects) {
      if (!proj.embedding) {
        pendingTexts.push(`${proj.name}. ${proj.description}. Technologies: ${proj.technologies.join(', ')}`);
        pendingRefs.push({ kind: 'project', id: proj.id, item: proj });
      }
    }
    for (const st of startups) {
      if (!st.embedding) {
        pendingTexts.push(buildStartupEmbedText(st));
        pendingRefs.push({ kind: 'startup', id: st.id, item: st });
      }
    }

    if (pendingTexts.length > 0) {
      const embedRes = await embedTextsWithAiService(pendingTexts);
      const vectors = embedRes.embeddings || [];
      let profileVec = null;
      const projectVecs = [];
      const startupVecs = [];

      pendingRefs.forEach((ref, idx) => {
        const vec = vectors[idx];
        if (!Array.isArray(vec) || vec.length === 0) return;
        if (ref.kind === 'profile') {
          profileVec = vec;
          candidate.embedding = vec;
        } else if (ref.kind === 'project') {
          projectVecs.push({ id: ref.id, vec });
          ref.item.embedding = vec;
        } else if (ref.kind === 'startup') {
          startupVecs.push({ id: ref.id, vec });
          ref.item.embedding = vec;
        }
      });

      await saveComputedEmbeddings({
        profileId: candidate.id,
        profileVec,
        projectVecs,
        startupVecs,
      });
    }

    // 2. Deterministic + semantic weighted scoring via FastAPI
    const { weights, explainTopN } = req.validatedBody;
    const rawScore = await scoreMatchesWithAiService({
      candidate: {
        headline: candidate.headline,
        skills: candidate.skills,
        demonstrated_skills: candidate.demonstratedSkills,
        technologies: candidate.technologies,
        interests: candidate.interests,
        inferred_interests: candidate.inferredInterests,
        preferred_roles: candidate.preferredRoles,
        experience: candidate.experience,
        embedding: candidate.embedding,
        projects: candidate.projects.map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          technologies: p.technologies,
          embedding: p.embedding,
        })),
      },
      startups: startups.map((s) => ({
        id: s.id,
        name: s.name,
        industry: s.industry,
        description: s.description,
        product: s.product,
        problem_solved: s.problemSolved,
        technologies: s.technologies,
        location: s.location,
        hiring_status: s.hiringStatus,
        embedding: s.embedding,
      })),
      ...(weights ? { weights } : {}),
    });

    const parsedScores = matchScoreResponseSchema.safeParse(rawScore);
    if (!parsedScores.success) {
      throw new AppError(502, 'AI_RESPONSE_INVALID', 'Invalid matching score response', parsedScores.error.issues);
    }

    const startupById = new Map(startups.map((s) => [s.id, s]));
    const projectById = new Map(candidate.projects.map((p) => [p.id, p]));

    // 3. Generate grounded Ollama explanations for top N ranked startups
    const matchesToSave = [];
    for (let i = 0; i < parsedScores.data.results.length; i += 1) {
      const r = parsedScores.data.results[i];
      const st = startupById.get(r.startup_id);
      const proj = r.best_project_id ? projectById.get(r.best_project_id) : null;

      let explanation = r.evidence_used.join(' • ');
      let evidenceUsed = [...r.evidence_used];

      if (i < explainTopN && st) {
        const rawExplain = await explainMatchWithAiService({
          candidate_headline: candidate.headline,
          candidate_skills: [...candidate.skills, ...candidate.demonstratedSkills],
          best_project_name: r.best_project_name || null,
          best_project_description: proj?.description || '',
          startup_name: st.name,
          startup_industry: st.industry,
          startup_description: st.description,
          startup_product: st.product,
          hiring_status: st.hiringStatus,
          score: r.score,
          score_breakdown: r.score_breakdown,
          evidence_used: r.evidence_used,
        });

        const parsedExplain = matchExplainResponseSchema.safeParse(rawExplain);
        if (parsedExplain.success) {
          explanation = parsedExplain.data.explanation;
          evidenceUsed = [
            ...r.evidence_used,
            ...parsedExplain.data.key_reasons,
            ...(parsedExplain.data.speculative_note ? [parsedExplain.data.speculative_note] : []),
          ];
        }
      }

      matchesToSave.push({
        startupId: r.startup_id,
        relevantProjectId: r.best_project_id || null,
        score: r.score,
        scoreBreakdown: r.score_breakdown,
        explanation,
        evidenceUsed,
      });
    }

    const savedMatches = await saveStartupMatches(candidate.id, req.user.id, matchesToSave);
    res.json({
      count: savedMatches.length,
      matches: savedMatches,
    });
  })
);

export default router;
