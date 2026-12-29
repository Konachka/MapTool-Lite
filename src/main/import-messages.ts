import { z } from 'zod';
import { IMPORT_FAILURES, MapInfoSchema } from '@shared/maps';

export const ImportRequestSchema = z.object({ source: z.string(), library: z.string() });
export type ImportRequest = z.infer<typeof ImportRequestSchema>;

export const ImportMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('progress'), fraction: z.number() }),
  z.object({ type: z.literal('done'), map: MapInfoSchema }),
  z.object({ type: z.literal('failed'), reason: z.enum(IMPORT_FAILURES) }),
]);
export type ImportMessage = z.infer<typeof ImportMessageSchema>;
