import {
  AlignLeft,
  Calendar,
  CheckSquare,
  ChevronDown,
  CircleDot,
  Clock,
  Hash,
  History,
  Link2,
  ArrowUpRight,
  Sigma,
  FunctionSquare,
  List,
  Type,
  type LucideIcon,
} from 'lucide-react';
import type { PropType } from '@/core/model/database';

/** One glyph per property type (decorative: the type name is always available as text). */
export const PROP_ICONS: Readonly<Record<PropType, LucideIcon>> = {
  title: Type,
  text: AlignLeft,
  number: Hash,
  select: ChevronDown,
  multiSelect: List,
  status: CircleDot,
  date: Calendar,
  checkbox: CheckSquare,
  url: Link2,
  createdTime: Clock,
  updatedTime: History,
  relation: ArrowUpRight,
  rollup: Sigma,
  formula: FunctionSquare,
};
