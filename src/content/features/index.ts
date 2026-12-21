import type { Feature } from '../engine';
import { pointer } from './pointer';
import { textSize } from './textsize';
import { typography } from './typography';
import { vision } from './vision';

/** Render order matters only for cost: cheap CSS-only features go first. */
export const features: Feature[] = [vision, typography, pointer, textSize];
