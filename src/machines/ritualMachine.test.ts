import { describe, it, expect } from 'vitest';
import { createActor } from 'xstate';
import { ritualCompletionMachine } from './ritualMachine';

function freshSnapshot() {
  const actor = createActor(ritualCompletionMachine);
  actor.start();
  return actor.getSnapshot();
}

describe('ritualCompletionMachine', () => {
  describe('initial state', () => {
    it('starts in active state', () => {
      const snapshot = freshSnapshot();
      expect(snapshot.matches('active')).toBe(true);
    });

    it('has empty completedIds', () => {
      const snapshot = freshSnapshot();
      expect(snapshot.context.completedIds.size).toBe(0);
    });

    it('has empty postponedIds', () => {
      const snapshot = freshSnapshot();
      expect(snapshot.context.postponedIds.size).toBe(0);
    });
  });

  describe('TOGGLE', () => {
    it('adds ritualId to completedIds when not present', () => {
      const actor = createActor(ritualCompletionMachine);
      actor.start();
      actor.send({ type: 'TOGGLE', ritualId: 'r1' });
      const snapshot = actor.getSnapshot();
      expect(snapshot.context.completedIds.has('r1')).toBe(true);
    });

    it('removes ritualId from completedIds when already present', () => {
      const actor = createActor(ritualCompletionMachine);
      actor.start();
      actor.send({ type: 'TOGGLE', ritualId: 'r1' });
      expect(actor.getSnapshot().context.completedIds.has('r1')).toBe(true);
      actor.send({ type: 'TOGGLE', ritualId: 'r1' });
      expect(actor.getSnapshot().context.completedIds.has('r1')).toBe(false);
    });

    it('does not mutate the previous completedIds set', () => {
      const actor = createActor(ritualCompletionMachine);
      actor.start();
      const prevSet = actor.getSnapshot().context.completedIds;
      actor.send({ type: 'TOGGLE', ritualId: 'r1' });
      const nextSet = actor.getSnapshot().context.completedIds;
      expect(prevSet.has('r1')).toBe(false);
      expect(nextSet.has('r1')).toBe(true);
      expect(nextSet).not.toBe(prevSet);
    });

    it('stays in active state after toggle', () => {
      const actor = createActor(ritualCompletionMachine);
      actor.start();
      actor.send({ type: 'TOGGLE', ritualId: 'r1' });
      expect(actor.getSnapshot().matches('active')).toBe(true);
    });
  });

  describe('POSTPONE', () => {
    it('adds ritualId to postponedIds', () => {
      const actor = createActor(ritualCompletionMachine);
      actor.start();
      actor.send({ type: 'POSTPONE', ritualId: 'r2' });
      expect(actor.getSnapshot().context.postponedIds.has('r2')).toBe(true);
    });

    it('does not mutate previous postponedIds set', () => {
      const actor = createActor(ritualCompletionMachine);
      actor.start();
      const prevSet = actor.getSnapshot().context.postponedIds;
      actor.send({ type: 'POSTPONE', ritualId: 'r2' });
      expect(prevSet.has('r2')).toBe(false);
      expect(actor.getSnapshot().context.postponedIds.has('r2')).toBe(true);
    });

    it('stays in active state', () => {
      const actor = createActor(ritualCompletionMachine);
      actor.start();
      actor.send({ type: 'POSTPONE', ritualId: 'r1' });
      expect(actor.getSnapshot().matches('active')).toBe(true);
    });
  });

  describe('UNDO', () => {
    it('removes ritualId from completedIds', () => {
      const actor = createActor(ritualCompletionMachine);
      actor.start();
      actor.send({ type: 'TOGGLE', ritualId: 'r1' });
      expect(actor.getSnapshot().context.completedIds.has('r1')).toBe(true);
      actor.send({ type: 'UNDO', ritualId: 'r1' });
      expect(actor.getSnapshot().context.completedIds.has('r1')).toBe(false);
    });

    it('removes ritualId from postponedIds', () => {
      const actor = createActor(ritualCompletionMachine);
      actor.start();
      actor.send({ type: 'POSTPONE', ritualId: 'r1' });
      expect(actor.getSnapshot().context.postponedIds.has('r1')).toBe(true);
      actor.send({ type: 'UNDO', ritualId: 'r1' });
      expect(actor.getSnapshot().context.postponedIds.has('r1')).toBe(false);
    });

    it('is a no-op when id is not in either set', () => {
      const actor = createActor(ritualCompletionMachine);
      actor.start();
      actor.send({ type: 'UNDO', ritualId: 'unknown' });
      const snapshot = actor.getSnapshot();
      expect(snapshot.context.completedIds.size).toBe(0);
      expect(snapshot.context.postponedIds.size).toBe(0);
    });
  });

  describe('COMPLETE_ALL', () => {
    it('transitions from active to allDone', () => {
      const actor = createActor(ritualCompletionMachine);
      actor.start();
      actor.send({ type: 'COMPLETE_ALL' });
      const snapshot = actor.getSnapshot();
      expect(snapshot.matches('allDone')).toBe(true);
      expect(snapshot.matches('active')).toBe(false);
    });
  });

  describe('RESET', () => {
    it('clears both sets in active state', () => {
      const actor = createActor(ritualCompletionMachine);
      actor.start();
      actor.send({ type: 'TOGGLE', ritualId: 'r1' });
      actor.send({ type: 'POSTPONE', ritualId: 'r2' });
      expect(actor.getSnapshot().context.completedIds.size).toBe(1);
      expect(actor.getSnapshot().context.postponedIds.size).toBe(1);

      actor.send({ type: 'RESET' });
      const snapshot = actor.getSnapshot();
      expect(snapshot.context.completedIds.size).toBe(0);
      expect(snapshot.context.postponedIds.size).toBe(0);
      expect(snapshot.matches('active')).toBe(true);
    });

    it('transitions from allDone back to active', () => {
      const actor = createActor(ritualCompletionMachine);
      actor.start();
      actor.send({ type: 'COMPLETE_ALL' });
      expect(actor.getSnapshot().matches('allDone')).toBe(true);

      actor.send({ type: 'RESET' });
      const snapshot = actor.getSnapshot();
      expect(snapshot.matches('active')).toBe(true);
      expect(snapshot.context.completedIds.size).toBe(0);
    });
  });
});
