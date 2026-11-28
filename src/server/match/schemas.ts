import 'server-only';
import { z } from 'zod';

export const createMatchSchema = z.object({
  gridSize: z.union([z.literal(6), z.literal(7)], { error: 'grid must be 6×6 or 7×7' }),
  difficulty: z.enum(['easy', 'medium', 'hard', 'mix'], { error: 'pick easy, medium, hard or mix' }),
  totalRounds: z
    .number({ error: 'how many rounds?' })
    .int('rounds must be a whole number')
    .min(2, 'rounds must be between 2 and 99')
    .max(99, 'rounds must be between 2 and 99'),
});

export const respondSchema = z.object({ accept: z.boolean({ error: 'accept must be true or false' }) });

const cell = z.number().int().min(0).max(80);

export const finishSchema = z.object({
  path: z.array(cell, { error: 'send your path' }).min(1).max(81),
  backtracks: z.number().int().min(0).max(100_000).optional().default(0),
});

export const hintSchema = z.object({
  path: z.array(cell).max(81).optional().default([]),
});
