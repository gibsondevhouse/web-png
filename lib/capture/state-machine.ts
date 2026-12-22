import { isJobState, type JobState } from './types';

export const TERMINAL_JOB_STATES = [
  'ready',
  'failed',
  'canceled',
] as const satisfies readonly JobState[];

export const JOB_STATE_TRANSITIONS: Readonly<Record<JobState, readonly JobState[]>> = {
  preparing: ['capturing', 'failed', 'canceled'],
  capturing: ['composing', 'failed', 'canceled'],
  composing: ['ready', 'failed', 'canceled'],
  ready: [],
  failed: [],
  canceled: [],
};

export function isTerminalJobState(state: JobState): boolean {
  return (TERMINAL_JOB_STATES as readonly string[]).includes(state);
}

export function canTransitionJobState(from: JobState, to: JobState): boolean {
  return JOB_STATE_TRANSITIONS[from].includes(to);
}

export type StateTransitionResult =
  | { ok: true; from: JobState; state: JobState }
  | { ok: false; from: JobState; to: JobState; reason: 'terminal_state' | 'illegal_transition' };

export function transitionJobState(from: JobState, to: JobState): StateTransitionResult {
  if (canTransitionJobState(from, to)) return { ok: true, from, state: to };
  return {
    ok: false,
    from,
    to,
    reason: isTerminalJobState(from) ? 'terminal_state' : 'illegal_transition',
  };
}

export class JobStateMachine {
  #state: JobState;

  constructor(initial: JobState = 'preparing') {
    if (!isJobState(initial)) throw new RangeError(`Unknown job state: ${String(initial)}`);
    this.#state = initial;
  }

  get state(): JobState {
    return this.#state;
  }

  canTransitionTo(next: JobState): boolean {
    return canTransitionJobState(this.#state, next);
  }

  transitionTo(next: JobState): StateTransitionResult {
    const result = transitionJobState(this.#state, next);
    if (result.ok) this.#state = next;
    return result;
  }
}
