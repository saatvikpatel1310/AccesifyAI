import type { Feature } from '../engine';
import { clutter } from './clutter';
import { fixation } from './fixation';
import { lens } from './lens';
import { motion } from './motion';
import { pointer } from './pointer';
import { ruler } from './ruler';
import { spotlight } from './spotlight';
import { textSize } from './textsize';
import { typography } from './typography';
import { vision } from './vision';

/**
 * Render order matters only for cost: cheap CSS-only features first, then
 * overlays, then the features that walk the DOM.
 */
export const features: Feature[] = [
  vision,
  typography,
  pointer,
  motion,
  clutter,
  ruler,
  lens,
  spotlight,
  textSize,
  fixation,
];
