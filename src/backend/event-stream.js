import { createRuntimeEvent } from '../shared/contracts.js';

export class EventBus {
  #events = [];
  #listeners = new Set();

  emit(type, payload = {}) {
    const event = createRuntimeEvent(type, payload);
    this.#events.push(event);
    for (const listener of this.#listeners) {
      listener(event);
    }
    return event;
  }

  history() {
    return [...this.#events];
  }

  subscribe(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}
