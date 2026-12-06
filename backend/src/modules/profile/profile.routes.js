import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { requireAuth } from '../../middleware/auth.js';
import { parseResumeWithAiService } from '../../services/aiClient.js';
import { AppError, asyncHandler } from '../../utils/errors.js';
import { validateBody } from '../../utils/validate.js';
import {
  getProfileByUserId,
  saveParsedResumeByUserId,
  updateProfileByUserId,
} from './profile.repository.js';
import { parsedResumeResponseSchema, updateProfileSchema } from './profile.schemas.js';

const router = Router();
const uploadsDir = path.resolve(process.cwd(), 'uploads');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const isPdfMime = file.mimetype === 'application/pdf';
    const isPdfExt = (file.originalname || '').toLowerCase().endsWith('.pdf');
    if (isPdfMime || isPdfExt) {
      cb(null, true);
    } else {
      cb(new AppError(400, 'INVALID_FILE_TYPE', 'Only PDF files are allowed'));
    }
  },
});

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

router.post(
  '/resume',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError(400, 'FILE_REQUIRED', 'Please attach a PDF file in the "file" field');
    }

    const rawParsed = await parseResumeWithAiService({
      buffer: req.file.buffer,
      originalname: req.file.originalname,
    });

    const validated = parsedResumeResponseSchema.safeParse(rawParsed);
    if (!validated.success) {
      throw new AppError(
        502,
        'AI_RESPONSE_INVALID',
        'AI service returned an unexpected resume schema',
        validated.error.issues
      );
    }

    fs.mkdirSync(uploadsDir, { recursive: true });
    const safeFilename = `${req.user.id}-${Date.now()}.pdf`;
    const savedPath = path.join(uploadsDir, safeFilename);
    fs.writeFileSync(savedPath, req.file.buffer);

    const profile = await saveParsedResumeByUserId(req.user.id, {
      rawResumePath: `uploads/${safeFilename}`,
      parsed: validated.data,
      originalFilename: req.file.originalname,
    });

    res.status(200).json({
      user: req.user,
      profile,
      warnings: validated.data.warnings,
    });
  })
);

export default router;