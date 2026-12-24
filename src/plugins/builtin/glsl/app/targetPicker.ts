import { chooseDialog } from '@/features/project/dialogs';
import { ALL_STAGES } from '../engine/targets';
import type { ShaderStage } from '../engine/targets';
import { presetById, TARGET_PRESETS } from '../editor/targets';
import { activeController } from './session';

export async function chooseTarget(path: string): Promise<void> {
  const controller = activeController();
  if (!controller) return;
  const current = controller.targetFor(path);
  const picked = await chooseDialog({
    title: 'Shader target',
    message: 'Applies to this file. A #version or #pragma shader_stage in the file still wins.',
    options: [
      { id: 'auto', label: 'Automatic (from the file and settings)' },
      ...TARGET_PRESETS.map((p) => ({ id: p.id, label: p.label })),
      ...ALL_STAGES.filter((s) => s !== 'unknown').map((s) => ({ id: `stage:${s}`, label: `Stage override: ${s.replace(/_/g, ' ')}` })),
      { id: 'workspace', label: 'Make this file’s target the workspace default' },
    ],
  });
  if (!picked) return;
  if (picked === 'auto') await controller.setTarget(path, null);
  else if (picked === 'workspace') await controller.setTarget(path, { ...current, stage: undefined }, 'workspace');
  else if (picked.startsWith('stage:')) await controller.setTarget(path, { ...current, stage: picked.slice(6) as ShaderStage });
  else {
    const preset = presetById(picked);
    if (preset) await controller.setTarget(path, { ...preset.choice, stage: current.stage });
  }
}
