import { ArrowRight } from '@phosphor-icons/react';
import type { DecisionOption, GameAction } from '../../../packages/game/src/types';
import { GameIcon } from './ui';

export const isDiceAction = (action: GameAction) => ['roll', 'effect_roll', 'court_roll', 'jail_roll'].includes(action.type);

export default function GameActions({ options, disabled, onAction }: {
  options: DecisionOption[];
  disabled: boolean;
  onAction: (action: GameAction) => void;
}) {
  const alterations = options.filter(option => option.action.type === 'alter_die');
  const normal = options.filter(option => option.action.type !== 'alter_die' && option.action.type !== 'end_turn');
  return <div className="decision-options">
    {normal.map(option => <button key={option.id} type="button" data-action={option.action.type} className={`button ${option.tone === 'danger' ? 'button-danger' : option.tone === 'primary' ? 'button-primary' : 'button-secondary'} option-button`} disabled={disabled} onClick={() => onAction(option.action)}>
      <span>{option.label}{option.description && <small>{option.description}</small>}</span>
      {isDiceAction(option.action) ? <GameIcon name="dice" size={22} /> : <ArrowRight size={17} />}
    </button>)}
    {alterations.length > 0 && <div className="die-edit"><span>Ubah dadu dengan Main Dukun</span>{[...new Set(alterations.map(option => option.action.index))].map(index => <select key={index} aria-label={`Ubah dadu ${(index || 0) + 1}`} value="" disabled={disabled} onChange={event => {
      const chosen = alterations.find(option => option.id === event.target.value);
      if (chosen) onAction(chosen.action);
    }}><option value="">Dadu {(index || 0) + 1}: pilih angka</option>{alterations.filter(option => option.action.index === index).map(option => <option key={option.id} value={option.id}>{option.label}</option>)}</select>)}</div>}
  </div>;
}
