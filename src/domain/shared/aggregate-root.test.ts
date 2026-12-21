import { AggregateRoot } from './aggregate-root.js';
import { BaseDomainEvent } from './domain-event.js';
import { Entity } from './entity.js';
import type { ValueObject } from './value-object.js';

class Ping extends BaseDomainEvent {
  readonly type = 'PING';
  constructor(id: string) {
    super(id, new Date('2026-02-03T04:05:06.000Z'));
  }
}

class Sample extends AggregateRoot {
  ping(id: string): void {
    this.record(new Ping(id));
  }
}

class Id implements ValueObject {
  constructor(readonly value: string) {}
  equals(other: unknown): boolean {
    return other instanceof Id && other.value === this.value;
  }
}

class Line extends Entity<Id> {
  constructor(id: Id) {
    super(id);
  }
}

describe('AggregateRoot', () => {
  it('acumula eventos y pullEvents devuelve copia inmutable y limpia', () => {
    const root = new Sample();
    root.ping('a');
    root.ping('b');
    const pulled = root.pullEvents();
    expect(pulled.map((e) => e.aggregateId)).toEqual(['a', 'b']);
    expect(Object.isFrozen(pulled)).toBe(true);
    expect(root.pullEvents()).toHaveLength(0);
  });
});

describe('BaseDomainEvent', () => {
  it('expone eventId unico, occurredAt ISO, type y schemaVersion', () => {
    const a = new Ping('x');
    const b = new Ping('x');
    expect(a.eventId).not.toBe(b.eventId);
    expect(a.occurredAt).toBe('2026-02-03T04:05:06.000Z');
    expect(a.type).toBe('PING');
    expect(a.schemaVersion).toBe('1');
    expect(a.aggregateId).toBe('x');
  });
});

describe('Entity', () => {
  it('es igual por identidad, no por valor ni por tipo', () => {
    expect(new Line(new Id('1')).equals(new Line(new Id('1')))).toBe(true);
    expect(new Line(new Id('1')).equals(new Line(new Id('2')))).toBe(false);
    expect(new Line(new Id('1')).equals('1')).toBe(false);
  });
});
