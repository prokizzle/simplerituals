import { createMachine, assign } from 'xstate';

export type RitualCompletionEvent =
  | { type: 'TOGGLE'; ritualId: string }
  | { type: 'POSTPONE'; ritualId: string }
  | { type: 'UNDO'; ritualId: string }
  | { type: 'COMPLETE_ALL' }
  | { type: 'RESET' };

export interface RitualCompletionContext {
  completedIds: Set<string>;
  postponedIds: Set<string>;
  totalCount: number;
  streakDay: string;
}

export const ritualCompletionMachine = createMachine({
  types: {} as {
    context: RitualCompletionContext;
    events: RitualCompletionEvent;
  },
  id: 'ritualCompletion',
  initial: 'active',
  context: {
    completedIds: new Set<string>(),
    postponedIds: new Set<string>(),
    totalCount: 0,
    streakDay: '',
  },
  states: {
    active: {
      on: {
        TOGGLE: {
          actions: assign({
            completedIds: ({ context, event }) => {
              const next = new Set(context.completedIds);
              if (next.has(event.ritualId)) {
                next.delete(event.ritualId);
              } else {
                next.add(event.ritualId);
              }
              return next;
            },
          }),
        },
        POSTPONE: {
          actions: assign({
            postponedIds: ({ context, event }) => {
              const next = new Set(context.postponedIds);
              next.add(event.ritualId);
              return next;
            },
          }),
        },
        UNDO: {
          actions: assign({
            completedIds: ({ context, event }) => {
              const next = new Set(context.completedIds);
              next.delete(event.ritualId);
              return next;
            },
            postponedIds: ({ context, event }) => {
              const next = new Set(context.postponedIds);
              next.delete(event.ritualId);
              return next;
            },
          }),
        },
        COMPLETE_ALL: {
          target: 'allDone',
        },
        RESET: {
          actions: assign({
            completedIds: () => new Set<string>(),
            postponedIds: () => new Set<string>(),
          }),
        },
      },
    },
    allDone: {
      on: {
        RESET: {
          target: 'active',
          actions: assign({
            completedIds: () => new Set<string>(),
            postponedIds: () => new Set<string>(),
          }),
        },
      },
    },
  },
});
