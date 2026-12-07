import { z } from 'zod';

export const meetingIdParamSchema = z.string().uuid('Valid meeting UUID is required');

export const MEETING_STATUSES = ['scheduled', 'completed', 'cancelled', 'rescheduled'];

export const createMeetingSchema = z.object({
  conversationId: z.string().uuid('Valid conversation UUID is required'),
  scheduledAt: z
    .string()
    .trim()
    .refine((val) => !Number.isNaN(Date.parse(val)), 'Valid ISO date/time is required'),
  notes: z.string().trim().max(2000).optional().default(''),
});

export const updateMeetingSchema = z
  .object({
    scheduledAt: z
      .string()
      .trim()
      .refine((val) => !Number.isNaN(Date.parse(val)), 'Valid ISO date/time is required')
      .optional(),
    status: z.enum(MEETING_STATUSES).optional(),
    notes: z.string().trim().max(2000).optional(),
  })
  .refine(
    (obj) => obj.scheduledAt !== undefined || obj.status !== undefined || obj.notes !== undefined,
    { message: 'Provide at least one field (scheduledAt, status, or notes) to update' }
  );
